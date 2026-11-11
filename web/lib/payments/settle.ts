import 'server-only';
import { env } from '@/lib/env';
import { receiptMail, sendMail } from '@/lib/email/send';
import { adminClient } from '@/lib/supabase/admin';
import { expireCheckout, getCheckout, refundedTotal, type CheckoutState } from './paymongo';

export type SettleOutcome = { outcome: string; receipt?: string; reason?: string };

interface Attempt {
  id: number;
  purpose: 'dues' | 'facility' | 'equipment';
  target_id: number;
  homeowner_id: number;
  amount_centavos: number;
  method: 'gcash' | 'maya';
  mode: 'test' | 'live';
  checkout_id: string | null;
  status: string;
  created_at: string;
}

const peso = (c: number) => `₱${(c / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthLabel = (yyyymm: number) => new Date(Date.UTC(Math.floor(yyyymm / 100), (yyyymm % 100) - 1, 1)).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Compare provider facts with the attempt; mismatches go to officer review, never to the ledger. */
export function providerMismatch(a: Pick<Attempt, 'id' | 'amount_centavos'>, c: CheckoutState, mode: 'test' | 'live'): string | null {
  const p = c.paid;
  if (!p) return 'unpaid';
  if (p.amount !== a.amount_centavos) return `amount ${p.amount} != ${a.amount_centavos}`;
  if (p.currency !== 'PHP') return `currency ${p.currency}`;
  if (p.livemode !== (mode === 'live') || c.livemode !== p.livemode) return 'mode';
  if (c.metadata?.attempt_id && String(c.metadata.attempt_id) !== String(a.id)) return 'attempt';
  if (!p.method) return 'method';
  return null;
}

/**
 * Re-fetches the checkout from PayMongo and settles the attempt when it is paid.
 * Idempotent: settled attempts return 'already_settled'. Safe for webhook, return page and reconciler.
 */
export async function reconcileAttempt(attemptId: number, opts: { expireAfterMinutes?: number } = {}): Promise<SettleOutcome> {
  const db = adminClient();
  const { data: a } = await db.from('payment_attempts').select('*').eq('id', attemptId).maybeSingle<Attempt>();
  if (!a) return { outcome: 'not_found' };
  if (a.status === 'paid') return { outcome: 'already_settled' };
  if (a.status === 'review') return { outcome: 'review' };
  if (!a.checkout_id) {
    if (opts.expireAfterMinutes && Date.now() - Date.parse(a.created_at) > opts.expireAfterMinutes * 60_000) await db.rpc('mark_attempt', { p_attempt: a.id, p_status: 'expired' });
    return { outcome: 'no_checkout' };
  }
  const c = await getCheckout(a.checkout_id);
  await db.from('payment_attempts').update({ last_checked_at: new Date().toISOString() }).eq('id', a.id);
  if (!c.paid) {
    if (c.expired || (opts.expireAfterMinutes && Date.now() - Date.parse(a.created_at) > opts.expireAfterMinutes * 60_000)) {
      await db.rpc('mark_attempt', { p_attempt: a.id, p_status: 'expired' });
      return { outcome: 'expired' };
    }
    return { outcome: 'pending' };
  }
  const bad = providerMismatch(a, c, env().PAYMONGO_MODE);
  if (bad) {
    await db.rpc('mark_attempt', { p_attempt: a.id, p_status: 'review', p_reason: `mismatch: ${bad}` });
    console.error(`[payments] attempt ${a.id} sent to review: ${bad}`);
    return { outcome: 'review', reason: 'mismatch' };
  }
  const { data, error } = await db.rpc('settle_payment_attempt', {
    p_attempt: a.id,
    p_provider: { checkout_id: c.id, payment_id: c.paid.id, amount: c.paid.amount, method: c.paid.method, paid_at: c.paid.paidAt, livemode: c.paid.livemode },
  });
  if (error) throw new Error(`settle ${a.id}: ${error.message}`);
  const r = data as { outcome: string; receipt?: string };
  if (r.receipt && ['paid', 'approved', 'conflict', 'confirmed', 'payment_review'].includes(r.outcome)) await sendReceipt(a, r.receipt, c.paid.method!, c.paid.paidAt);
  return r;
}

/**
 * Records provider-confirmed refunds of a paid equipment booking. Used by the refund
 * webhooks and by the officer's "Refresh payment". Idempotent: only a larger total is written.
 */
export async function syncRefunds(attemptId: number): Promise<{ outcome: 'not_found' | 'ignored' | 'unchanged' | 'refund_recorded'; ref?: string; refunded?: number }> {
  const db = adminClient();
  const { data: a } = await db.from('payment_attempts').select('purpose, target_id, status, provider_payment_id').eq('id', attemptId).maybeSingle();
  if (!a) return { outcome: 'not_found' };
  if (a.purpose !== 'equipment' || a.status !== 'paid' || !a.provider_payment_id) return { outcome: 'ignored' };
  const { data: b } = await db.from('equipment_bookings').select('ref, refunded_centavos').eq('id', a.target_id).single();
  if (!b) return { outcome: 'not_found' };
  const total = await refundedTotal(a.provider_payment_id);
  if (total <= Number(b.refunded_centavos)) return { outcome: 'unchanged', ref: b.ref, refunded: Number(b.refunded_centavos) };
  const { error } = await db.rpc('record_equipment_refund', { p_id: a.target_id, p_refunded_centavos: total });
  if (error) throw new Error(`refund ${a.target_id}: ${error.message}`);
  return { outcome: 'refund_recorded', ref: b.ref, refunded: total };
}

/**
 * D28 — unpaid bookings are unfinished checkouts. Once one is older than `minutes`, close its PayMongo
 * checkouts so they can no longer be paid; settle it if a payment did arrive, otherwise delete it.
 * A PayMongo error leaves the row for the next run.
 */
export async function removeUnfinishedCheckouts(minutes = 120): Promise<{ removed: number; settled: number; kept: number; errors: number }> {
  const db = adminClient();
  const { data, error } = await db.rpc('unfinished_checkouts', { p_minutes: minutes });
  if (error) throw new Error(`unfinished_checkouts: ${error.message}`);
  const tally = { removed: 0, settled: 0, kept: 0, errors: 0 };
  for (const row of data ?? []) {
    try {
      let paid = false;
      for (const checkoutId of row.checkout_ids) {
        await expireCheckout(checkoutId);
        if (!(await getCheckout(checkoutId)).paid) continue;
        paid = true;
        const { data: a } = await db.from('payment_attempts').select('id').eq('checkout_id', checkoutId).maybeSingle();
        if (a) await reconcileAttempt(a.id);
      }
      if (paid) {
        tally.settled++;
        continue;
      }
      const { data: gone, error: delErr } = await db.rpc('delete_unfinished_checkout', { p_purpose: row.purpose, p_id: row.target_id });
      if (delErr) throw new Error(delErr.message);
      if (gone) tally.removed++;
      else tally.kept++;
    } catch (err) {
      tally.errors++;
      console.error(`[jobs] unfinished ${row.purpose} ${row.target_id}`, err);
    }
  }
  return tally;
}

async function sendReceipt(a: Attempt, receipt: string, method: 'gcash' | 'maya', paidAt: string | null) {
  const db = adminClient();
  const { data: h } = await db.from('homeowners').select('first_name, last_name, email').eq('id', a.homeowner_id).single();
  if (!h?.email) return;
  let description = 'HOA payment';
  let href = `${env().APP_URL.replace(/\/$/, '')}/dues`;
  if (a.purpose === 'dues') description = `Monthly dues — ${monthLabel(a.target_id)}`;
  if (a.purpose === 'facility') {
    const { data: r } = await db.from('reservations').select('ref, facility_id').eq('id', a.target_id).single();
    description = `Facility booking ${r?.ref ?? ''}`.trim();
    href = href.replace(/\/dues$/, '/reserve');
  }
  if (a.purpose === 'equipment') {
    const { data: b } = await db.from('equipment_bookings').select('ref').eq('id', a.target_id).single();
    description = `Equipment booking ${b?.ref ?? ''}`.trim();
    href = href.replace(/\/dues$/, '/equipment');
  }
  await sendMail(
    receiptMail({
      to: h.email,
      name: `${h.first_name} ${h.last_name}`,
      receipt,
      amount: peso(a.amount_centavos),
      description,
      method: method === 'gcash' ? 'GCash' : 'Maya',
      paidAt: new Date(paidAt ?? Date.now()).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' }),
      href,
    }),
  );
}

'use server';

import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { refresh } from 'next/cache';
import { env } from '@/lib/env';
import { paymentCodeMail, sendMail } from '@/lib/email/send';
import { createCheckout, PaymongoError } from '@/lib/payments/paymongo';
import { sessionFor } from '@/lib/session';
import { adminClient } from '@/lib/supabase/admin';
import { dbError, fail, ok, type ActionResult } from './result';

/* C13 — payment step-up: 6-digit email code, 10 min, 5 attempts, 60 s resend, ≤5 sends / 15 min, one checkout. */

const CODE_TTL_MS = 10 * 60_000;
const COOLDOWN_MS = 60_000;
const hashCode = (userId: string, code: string) => createHmac('sha256', env().PAYMENT_OTP_PEPPER).update(`${userId}:${code}`).digest('hex');
const mask = (email: string) => email.replace(/^(.)(.*)(@.*)$/, (_, a: string, mid: string, d: string) => `${a}${'•'.repeat(Math.max(1, Math.min(6, mid.length)))}${d}`);

export async function sendPayCode(): Promise<ActionResult<{ email: string; cooldownUntil: number }>> {
  const s = await sessionFor('resident');
  if (!s) return fail('Only active residents can pay online.', 'forbidden');
  const db = adminClient();
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const { data: recent } = await db.from('payment_challenges').select('id, sends, last_sent_at, verified_at, consumed_at').eq('user_id', s.userId).gte('last_sent_at', since).order('created_at', { ascending: false });
  const last = recent?.[0];
  if (last && Date.now() - Date.parse(last.last_sent_at) < COOLDOWN_MS) return fail('Wait a minute before requesting another code.', 'cooldown');
  const sentRecently = (recent ?? []).reduce((n, r) => n + r.sends, 0);
  if (sentRecently >= 5) return fail('Too many codes requested. Try again in 15 minutes.', 'rate_limited');

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const now = new Date();
  let id: number;
  let sendNo = 1;
  if (last && !last.verified_at && !last.consumed_at) {
    sendNo = last.sends + 1;
    const { error } = await db.from('payment_challenges').update({ code_hash: hashCode(s.userId, code), expires_at: new Date(now.getTime() + CODE_TTL_MS).toISOString(), attempts: 0, sends: sendNo, last_sent_at: now.toISOString() }).eq('id', last.id);
    if (error) return dbError(error);
    id = last.id;
  } else {
    const { data, error } = await db.from('payment_challenges').insert({ user_id: s.userId, code_hash: hashCode(s.userId, code), expires_at: new Date(now.getTime() + CODE_TTL_MS).toISOString() }).select('id').single();
    if (error) return dbError(error);
    id = data.id;
  }
  const sent = await sendMail(paymentCodeMail(s.email, code, id, sendNo));
  if (!sent.ok) return fail("We couldn't send the code. Try again in a minute.", 'email_failed');
  return ok({ email: mask(s.email), cooldownUntil: now.getTime() + COOLDOWN_MS });
}

export async function verifyPayCode(code: string): Promise<ActionResult<{ verified: true }>> {
  const s = await sessionFor('resident');
  if (!s) return fail('Only active residents can pay online.', 'forbidden');
  if (!/^\d{6}$/.test(code)) return fail('Enter all 6 digits.', 'format');
  const db = adminClient();
  const { data: ch } = await db.from('payment_challenges').select('*').eq('user_id', s.userId).is('verified_at', null).is('consumed_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!ch || Date.parse(ch.expires_at) < Date.now()) return fail('This code expired. Request a new one.', 'expired');
  if (ch.attempts >= 5) return fail('Too many attempts. Request a new code.', 'locked');
  const a = Buffer.from(ch.code_hash, 'hex');
  const b = Buffer.from(hashCode(s.userId, code), 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    const left = 4 - ch.attempts;
    await db.from('payment_challenges').update({ attempts: ch.attempts + 1 }).eq('id', ch.id);
    return fail(left > 0 ? `That code doesn't match. ${left} ${left === 1 ? 'attempt' : 'attempts'} left.` : 'Too many attempts. Request a new code.', left > 0 ? 'mismatch' : 'locked');
  }
  await db.from('payment_challenges').update({ verified_at: new Date().toISOString() }).eq('id', ch.id);
  return ok({ verified: true });
}

export type PayIntent = { purpose: 'dues'; period: string; method: 'gcash' | 'maya' } | { purpose: 'facility'; reservationId: number; method: 'gcash' | 'maya' } | { purpose: 'equipment'; bookingId: number; method: 'gcash' | 'maya' };

/**
 * Persists the attempt (amount from the DB, step-up consumed) before calling PayMongo,
 * then returns the hosted checkout URL. A failed provider call leaves the attempt `failed`.
 */
export async function startCheckout(intent: PayIntent): Promise<ActionResult<{ url: string }>> {
  const s = await sessionFor('resident');
  if (!s) return fail('Only active residents can pay online.', 'forbidden');
  if (intent.method !== 'gcash' && intent.method !== 'maya') return fail('Choose GCash or Maya.', 'invalid_method');
  let target: number;
  if (intent.purpose === 'dues') {
    if (!/^\d{4}-\d{2}$/.test(intent.period)) return fail('Choose a billing month.', 'invalid_period');
    target = Number(intent.period.replace('-', ''));
  } else target = intent.purpose === 'facility' ? intent.reservationId : intent.bookingId;
  if (!Number.isSafeInteger(target) || target <= 0) return fail('Choose what to pay for.', 'invalid_target');

  const db = adminClient();
  if (env().PAYMENT_STEP_UP === 'off') {
    // Step-up switched off (test mode only, D25): record a pre-verified challenge so the database
    // rule "one verified code per checkout" still holds and the attempt shows how it was authorised.
    const now = new Date();
    const { error: chErr } = await db.from('payment_challenges').insert({
      user_id: s.userId,
      code_hash: 'step-up-off',
      expires_at: new Date(now.getTime() + CODE_TTL_MS).toISOString(),
      sends: 0,
      last_sent_at: now.toISOString(),
      verified_at: now.toISOString(),
    });
    if (chErr) return dbError(chErr);
  }
  const { data, error } = await db.rpc('create_payment_attempt', { p_user: s.userId, p_purpose: intent.purpose, p_target: target, p_method: intent.method, p_mode: env().PAYMONGO_MODE });
  if (error) {
    if (error.message === 'step_up_required') return fail('Confirm the email code first.', 'step_up_required');
    return dbError(error);
  }
  const attempt = data as { id: number; amount_centavos: number; label: string; email: string | null; name: string };
  try {
    const c = await createCheckout({ attemptId: attempt.id, amountCentavos: attempt.amount_centavos, label: attempt.label, method: intent.method, name: attempt.name, email: attempt.email, purpose: intent.purpose, targetId: target });
    await db.from('payment_attempts').update({ checkout_id: c.id, checkout_url: c.url }).eq('id', attempt.id);
    return ok({ url: c.url });
  } catch (err) {
    await db.rpc('mark_attempt', { p_attempt: attempt.id, p_status: 'failed', p_reason: err instanceof PaymongoError ? `create: ${err.status} ${err.message}` : 'create: error' });
    // Nothing was charged: give the verified code back so the resident can retry without a new one.
    await db.from('payment_challenges').update({ consumed_at: null, attempt_id: null }).eq('attempt_id', attempt.id);
    console.error(`[payments] checkout create failed for attempt ${attempt.id}`, err);
    refresh();
    return fail("PayMongo didn't respond. Nothing was charged — try again in a moment.", 'provider_error');
  }
}

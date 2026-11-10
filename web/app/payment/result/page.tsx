import { notFound } from 'next/navigation';
import { DataProvider } from '@/lib/data/provider';
import { loadResidentDb } from '@/lib/data/snapshot';
import { reconcileAttempt } from '@/lib/payments/settle';
import { requireResident } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { PaymentResultView, type ResultStatus } from './view';

export const dynamic = 'force-dynamic';

/**
 * PayMongo returns here. Display only: it never trusts query params. It re-fetches
 * the attempt from PayMongo (same idempotent settlement as the webhook) and shows
 * the state the database actually holds.
 */
export default async function PaymentResult({ searchParams }: { searchParams: Promise<{ attempt?: string; cancelled?: string }> }) {
  const s = await requireResident();
  const { attempt, cancelled } = await searchParams;
  const attemptId = Number(attempt);
  if (!Number.isSafeInteger(attemptId) || attemptId <= 0) notFound();
  const sb = await createClient();
  const load = () => sb.from('payment_attempts').select('id, purpose, target_id, status, review_reason, homeowner_id').eq('id', attemptId).maybeSingle();
  let { data: a } = await load();
  if (!a || a.homeowner_id !== s.homeownerId) notFound();
  if (a.status === 'created' || a.status === 'expired') {
    await reconcileAttempt(a.id).catch((err) => console.error('[result] reconcile', err));
    ({ data: a } = await load());
    if (!a) notFound();
  }

  let status: ResultStatus;
  let id = a.target_id as number;
  if (a.status === 'paid') {
    status = 'success';
    if (a.purpose === 'dues') {
      const { data: p } = await sb.from('payments').select('id').eq('attempt_id', a.id).maybeSingle();
      id = p?.id ?? 0;
    } else if (a.purpose === 'facility') {
      const { data: r } = await sb.from('reservations').select('review').eq('id', a.target_id).maybeSingle();
      if (r?.review === 'conflict') status = 'conflict';
    } else {
      const { data: b } = await sb.from('equipment_bookings').select('state').eq('id', a.target_id).maybeSingle();
      if (b?.state === 'payment_review') status = 'review';
    }
  } else if (a.status === 'review') status = a.review_reason === 'already_paid' ? 'already' : 'review';
  else if (a.status === 'created') status = cancelled ? 'cancel' : 'pending';
  else status = cancelled ? 'cancel' : 'failed';

  const db = await loadResidentDb(s);
  return (
    <DataProvider db={db} role="resident">
      <PaymentResultView status={status} purpose={a.purpose} id={id} />
    </DataProvider>
  );
}

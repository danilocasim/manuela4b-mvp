import { z } from 'zod';
import { env } from '@/lib/env';
import { verifySignature } from '@/lib/payments/paymongo';
import { reconcileAttempt, syncRefunds } from '@/lib/payments/settle';
import { adminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const Event = z.object({
  data: z.object({
    id: z.string().min(1),
    attributes: z.object({
      type: z.string(),
      livemode: z.boolean(),
      data: z
        .object({
          id: z.string().optional(),
          attributes: z
            .object({ metadata: z.record(z.string(), z.unknown()).nullish(), payment_intent_id: z.string().nullish(), payment_id: z.string().nullish() })
            .passthrough()
            .optional(),
        })
        .passthrough()
        .nullish(),
    }),
  }),
});

const SETTLE_TYPES = new Set(['checkout_session.payment.paid', 'payment.paid', 'payment.failed', 'payment.refunded', 'payment.refund.updated']);
const REFUND_TYPES = new Set(['payment.refunded', 'payment.refund.updated']);

/**
 * PayMongo webhook (payments.md §4): raw body ≤ 1 MB, mode-correct HMAC, 300 s window,
 * inbox dedupe, then re-fetch the truth from PayMongo and settle. 2xx only after processing.
 */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 1_000_000) return Response.json({ error: 'too_large' }, { status: 413 });
  const e = env();
  const check = verifySignature(req.headers.get('paymongo-signature'), raw, e.PAYMONGO_WEBHOOK_SECRET, e.PAYMONGO_MODE);
  if (!check.ok) return Response.json({ error: check.reason }, { status: 401 });

  let evt: z.infer<typeof Event>;
  try {
    evt = Event.parse(JSON.parse(raw));
  } catch {
    return Response.json({ error: 'bad_payload' }, { status: 400 });
  }
  const { id: eventId, attributes } = evt.data;
  if (attributes.livemode !== (e.PAYMONGO_MODE === 'live')) return Response.json({ error: 'wrong_mode' }, { status: 401 });

  const db = adminClient();
  const { data: prior } = await db.from('webhook_events').select('processed_at').eq('provider_event_id', eventId).maybeSingle();
  if (prior?.processed_at) return Response.json({ ok: true, duplicate: true });
  if (!prior) {
    const { error } = await db.from('webhook_events').insert({ provider_event_id: eventId, type: attributes.type, mode: e.PAYMONGO_MODE, payload: JSON.parse(raw) });
    if (error && error.code !== '23505') return Response.json({ error: 'store_failed' }, { status: 500 });
  }

  try {
    let result: unknown = { ignored: attributes.type };
    if (SETTLE_TYPES.has(attributes.type)) {
      const resource = attributes.data;
      const meta = (resource?.attributes?.metadata ?? {}) as Record<string, unknown>;
      let attemptId = Number(meta.attempt_id);
      if (!Number.isSafeInteger(attemptId) || attemptId <= 0) {
        // payment.* events: find the attempt through the checkout or payment id (a refund carries payment_id).
        const ids = [resource?.id, resource?.attributes?.payment_id].filter((x): x is string => !!x);
        const { data: byCheckout } = ids.length ? await db.from('payment_attempts').select('id').or(`checkout_id.in.(${ids.join(',')}),provider_payment_id.in.(${ids.join(',')})`).limit(1).maybeSingle() : { data: null };
        attemptId = byCheckout?.id ?? 0;
      }
      if (attemptId) result = REFUND_TYPES.has(attributes.type) ? await syncRefunds(attemptId) : await reconcileAttempt(attemptId);
      else result = { unmatched: true };
    }
    await db.from('webhook_events').update({ processed_at: new Date().toISOString(), error: null }).eq('provider_event_id', eventId);
    return Response.json({ ok: true, result });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[webhook] ${eventId} failed: ${message}`);
    await db.from('webhook_events').update({ error: message.slice(0, 500) }).eq('provider_event_id', eventId);
    return Response.json({ error: 'processing_failed' }, { status: 500 });
  }
}

export function GET() {
  return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
}

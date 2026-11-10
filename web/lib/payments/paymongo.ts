import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';

/** PayMongo v1 adapter: hosted Checkout Sessions, payment re-fetch, webhook signatures. */

export class PaymongoError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function call(method: 'GET' | 'POST', path: string, body?: Json): Promise<Json> {
  const e = env();
  let res: Response;
  try {
    res = await fetch(`${e.PAYMONGO_API_BASE.replace(/\/$/, '')}${path}`, {
      method,
      headers: {
        Authorization: `Basic ${Buffer.from(`${e.PAYMONGO_SECRET_KEY}:`).toString('base64')}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new PaymongoError(0, err instanceof Error ? err.message : 'network error');
  }
  const json = (await res.json().catch(() => ({}))) as Json;
  if (!res.ok) throw new PaymongoError(res.status, json?.errors?.[0]?.detail ?? `HTTP ${res.status}`);
  return json;
}

export interface ProviderPayment {
  id: string;
  status: string;
  amount: number;
  currency: string;
  method: 'gcash' | 'maya' | null;
  paidAt: string | null;
  livemode: boolean;
  refunded: number;
}

export interface CheckoutState {
  id: string;
  status: string;
  livemode: boolean;
  metadata: Json;
  referenceNumber: string | null;
  paid: ProviderPayment | null;
  expired: boolean;
}

const methodOf = (type: string | undefined): ProviderPayment['method'] => (type === 'gcash' ? 'gcash' : type === 'paymaya' || type === 'maya' ? 'maya' : null);

export function toPayment(p: Json): ProviderPayment {
  const a = p.attributes ?? {};
  const refunds = (a.refunds ?? []) as Json[];
  return {
    id: p.id,
    status: a.status,
    amount: a.amount,
    currency: a.currency,
    method: methodOf(a.source?.type),
    paidAt: a.paid_at ? new Date(a.paid_at * 1000).toISOString() : null,
    livemode: !!a.livemode,
    refunded: refunds.filter((r) => ['succeeded', 'pending'].includes(r.attributes?.status ?? r.status)).reduce((s, r) => s + (r.attributes?.amount ?? r.amount ?? 0), 0),
  };
}

export async function createCheckout(o: {
  attemptId: number;
  amountCentavos: number;
  label: string;
  method: 'gcash' | 'maya';
  name: string;
  email: string | null;
  purpose: string;
  targetId: number;
}): Promise<{ id: string; url: string }> {
  const e = env();
  const base = e.APP_URL.replace(/\/$/, '');
  const json = await call('POST', '/checkout_sessions', {
    data: {
      attributes: {
        line_items: [{ name: o.label, amount: o.amountCentavos, currency: 'PHP', quantity: 1 }],
        payment_method_types: [o.method === 'gcash' ? 'gcash' : 'paymaya'],
        description: 'Manuela 4B Homeowners Association',
        reference_number: `ATT-${o.attemptId}`,
        send_email_receipt: false,
        show_description: true,
        show_line_items: true,
        ...(o.email ? { billing: { name: o.name, email: o.email } } : {}),
        success_url: `${base}/payment/result?attempt=${o.attemptId}`,
        cancel_url: `${base}/payment/result?attempt=${o.attemptId}&cancelled=1`,
        metadata: { attempt_id: String(o.attemptId), purpose: o.purpose, target_id: String(o.targetId), env: e.PAYMONGO_MODE },
      },
    },
  });
  const url: string = json.data?.attributes?.checkout_url;
  if (!url || !/^https:\/\/([a-z0-9-]+\.)*paymongo\.com\//.test(url)) throw new PaymongoError(502, 'Unexpected checkout URL');
  return { id: json.data.id, url };
}

export async function getCheckout(id: string): Promise<CheckoutState> {
  const json = await call('GET', `/checkout_sessions/${encodeURIComponent(id)}`);
  const a = json.data?.attributes ?? {};
  const payments = ((a.payments ?? []) as Json[]).map(toPayment);
  return {
    id: json.data.id,
    status: a.status,
    livemode: !!a.livemode,
    metadata: a.metadata ?? {},
    referenceNumber: a.reference_number ?? null,
    paid: payments.find((p) => p.status === 'paid') ?? null,
    expired: a.status === 'expired',
  };
}

export async function getPayment(id: string): Promise<ProviderPayment> {
  const json = await call('GET', `/payments/${encodeURIComponent(id)}`);
  return toPayment(json.data);
}

/** Total provider-confirmed refunds for a payment (centavos). */
export async function refundedTotal(paymentId: string): Promise<number> {
  const p = await getPayment(paymentId);
  if (p.refunded > 0) return p.refunded;
  try {
    const json = await call('GET', `/refunds?payment_id=${encodeURIComponent(paymentId)}`);
    return ((json.data ?? []) as Json[]).filter((r) => ['succeeded', 'pending'].includes(r.attributes?.status)).reduce((s, r) => s + (r.attributes?.amount ?? 0), 0);
  } catch {
    return 0;
  }
}

export async function expireCheckout(id: string): Promise<void> {
  await call('POST', `/checkout_sessions/${encodeURIComponent(id)}/expire`).catch(() => undefined);
}

export type SignatureCheck = { ok: true } | { ok: false; reason: 'missing' | 'stale' | 'wrong_mode' | 'invalid_signature' };

/** Paymongo-Signature: t=<unix>,te=<test sig>,li=<live sig>; HMAC-SHA256 over `${t}.${rawBody}`. */
export function verifySignature(header: string | null, rawBody: string, secret: string, mode: 'test' | 'live', nowSec = Math.floor(Date.now() / 1000), toleranceSec = 300): SignatureCheck {
  if (!header) return { ok: false, reason: 'missing' };
  const parts = Object.fromEntries(
    header.split(',').map((kv) => {
      const i = kv.indexOf('=');
      return [kv.slice(0, i).trim(), kv.slice(i + 1).trim()];
    }),
  ) as Record<string, string>;
  const t = Number(parts.t);
  if (!Number.isFinite(t)) return { ok: false, reason: 'missing' };
  if (Math.abs(nowSec - t) > toleranceSec) return { ok: false, reason: 'stale' };
  const sig = mode === 'live' ? parts.li : parts.te;
  if (!sig) return { ok: false, reason: 'wrong_mode' };
  const expected = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(sig, 'hex');
  if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, reason: 'invalid_signature' };
  return { ok: true };
}

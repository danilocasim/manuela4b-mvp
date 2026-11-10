import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { verifySignature } from '@/lib/payments/paymongo';

const secret = 'whsk_test_secret_value';
const body = '{"data":{"id":"evt_1","attributes":{"type":"checkout_session.payment.paid","livemode":false}}}';
const sign = (t: number, raw: string) => createHmac('sha256', secret).update(`${t}.${raw}`).digest('hex');

describe('PayMongo webhook signature (payments.md §4)', () => {
  const now = 1_800_000_000;

  it('accepts a test-mode signature inside the 300 s window', () => {
    expect(verifySignature(`t=${now},te=${sign(now, body)},li=`, body, secret, 'test', now + 299)).toEqual({ ok: true });
  });

  it('rejects a stale timestamp', () => {
    expect(verifySignature(`t=${now},te=${sign(now, body)},li=`, body, secret, 'test', now + 301)).toEqual({ ok: false, reason: 'stale' });
  });

  it('rejects a test-signed event when the environment is live', () => {
    expect(verifySignature(`t=${now},te=${sign(now, body)},li=`, body, secret, 'live', now)).toEqual({ ok: false, reason: 'wrong_mode' });
  });

  it('rejects a tampered body', () => {
    const tampered = body.replace('evt_1', 'evt_2');
    expect(verifySignature(`t=${now},te=${sign(now, body)},li=`, tampered, secret, 'test', now)).toEqual({ ok: false, reason: 'invalid_signature' });
  });

  it('rejects a missing header', () => {
    expect(verifySignature(null, body, secret, 'test', now)).toEqual({ ok: false, reason: 'missing' });
  });
});

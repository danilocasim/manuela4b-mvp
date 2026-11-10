import { describe, expect, it } from 'vitest';
import type { CheckoutState } from '@/lib/payments/paymongo';
import { providerMismatch } from '@/lib/payments/settle';

const attempt = { id: 42, amount_centavos: 25000 };
const checkout = (o: Partial<CheckoutState['paid'] & object> = {}, c: Partial<CheckoutState> = {}): CheckoutState => ({
  id: 'cs_1',
  status: 'active',
  livemode: false,
  metadata: { attempt_id: '42' },
  referenceNumber: 'ATT-42',
  expired: false,
  paid: { id: 'pay_1', status: 'paid', amount: 25000, currency: 'PHP', method: 'gcash', paidAt: null, livemode: false, refunded: 0, ...o },
  ...c,
});

describe('provider facts must match the attempt before settling (payments.md §4 step 10)', () => {
  it('accepts a matching test-mode payment', () => {
    expect(providerMismatch(attempt, checkout(), 'test')).toBeNull();
  });

  it('sends an amount mismatch to review', () => {
    expect(providerMismatch(attempt, checkout({ amount: 100 }), 'test')).toMatch(/^amount/);
  });

  it('rejects a test-mode payment in a live environment', () => {
    expect(providerMismatch(attempt, checkout(), 'live')).toBe('mode');
  });

  it('rejects a checkout that belongs to another attempt', () => {
    expect(providerMismatch(attempt, checkout({}, { metadata: { attempt_id: '7' } }), 'test')).toBe('attempt');
  });

  it('rejects a payment method outside GCash and Maya', () => {
    expect(providerMismatch(attempt, checkout({ method: null }), 'test')).toBe('method');
  });
});

import { beforeEach, describe, expect, it, vi } from 'vitest';

/* startCheckout (todo P7.2): the amount comes from the database, and a provider failure
   leaves the attempt `failed` and gives the verified code back, with nothing charged. */

const calls: { rpc: [string, unknown][]; updates: [string, unknown, unknown][] } = { rpc: [], updates: [] };
const createCheckout = vi.fn();

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: () => ({ PAYMONGO_MODE: 'test', PAYMENT_OTP_PEPPER: 'x'.repeat(40) }) }));
vi.mock('@/lib/email/send', () => ({ sendMail: vi.fn(), paymentCodeMail: vi.fn() }));
vi.mock('@/lib/session', () => ({ sessionFor: async () => ({ userId: 'user-1', email: 'maria@example.test', role: 'resident', homeownerId: 41 }) }));
vi.mock('@/lib/payments/paymongo', async (orig) => ({ ...(await orig<object>()), createCheckout: (...a: unknown[]) => createCheckout(...a) }));
vi.mock('@/lib/supabase/admin', () => ({
  adminClient: () => ({
    rpc: async (name: string, args: unknown) => {
      calls.rpc.push([name, args]);
      if (name === 'create_payment_attempt') return { data: { id: 7, amount_centavos: 25000, label: 'Monthly dues — October 2026', email: 'maria@example.test', name: 'Maria Clara Santos' }, error: null };
      return { data: null, error: null };
    },
    from: (table: string) => ({
      update: (values: unknown) => ({
        eq: async (col: string, val: unknown) => {
          calls.updates.push([table, values, [col, val]]);
          return { error: null };
        },
      }),
    }),
  }),
}));

const { startCheckout } = await import('@/lib/actions/pay');

beforeEach(() => {
  calls.rpc = [];
  calls.updates = [];
  createCheckout.mockReset();
});

describe('startCheckout', () => {
  it('charges the amount the database computed, whatever the browser sent', async () => {
    createCheckout.mockResolvedValue({ id: 'cs_1', url: 'https://checkout.paymongo.com/cs_1' });
    const forged = { purpose: 'dues', period: '2026-10', method: 'gcash', amount: 1 } as never;
    const r = await startCheckout(forged);
    expect(r).toEqual({ ok: true, data: { url: 'https://checkout.paymongo.com/cs_1' } });
    expect(createCheckout.mock.calls[0][0]).toMatchObject({ attemptId: 7, amountCentavos: 25000, method: 'gcash' });
    expect(calls.rpc[0]).toEqual(['create_payment_attempt', { p_user: 'user-1', p_purpose: 'dues', p_target: 202610, p_method: 'gcash', p_mode: 'test' }]);
  });

  it('marks the attempt failed and frees the step-up code when PayMongo errors', async () => {
    createCheckout.mockRejectedValue(new Error('timeout'));
    const r = await startCheckout({ purpose: 'dues', period: '2026-10', method: 'maya' });
    expect(r).toMatchObject({ ok: false, code: 'provider_error' });
    expect(calls.rpc.filter(([n]) => n === 'create_payment_attempt')).toHaveLength(1);
    expect(calls.rpc).toContainEqual(['mark_attempt', expect.objectContaining({ p_attempt: 7, p_status: 'failed' })]);
    expect(calls.updates).toContainEqual(['payment_challenges', { consumed_at: null, attempt_id: null }, ['attempt_id', 7]]);
  });
});

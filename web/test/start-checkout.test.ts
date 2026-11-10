import { beforeEach, describe, expect, it, vi } from 'vitest';

/* startCheckout (todo P7.2): the amount comes from the database, and a provider failure
   leaves the attempt `failed` and gives the verified code back, with nothing charged. */

const calls: { rpc: [string, unknown][]; updates: [string, unknown, unknown][]; inserts: [string, Record<string, unknown>][]; order: string[] } = { rpc: [], updates: [], inserts: [], order: [] };
const createCheckout = vi.fn();
const envValues: { PAYMONGO_MODE: string; PAYMENT_OTP_PEPPER: string; PAYMENT_STEP_UP: 'on' | 'off' } = { PAYMONGO_MODE: 'test', PAYMENT_OTP_PEPPER: 'x'.repeat(40), PAYMENT_STEP_UP: 'on' };

vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/env', () => ({ env: () => envValues }));
vi.mock('@/lib/email/send', () => ({ sendMail: vi.fn(), paymentCodeMail: vi.fn() }));
vi.mock('@/lib/session', () => ({ sessionFor: async () => ({ userId: 'user-1', email: 'maria@example.test', role: 'resident', homeownerId: 41 }) }));
vi.mock('@/lib/payments/paymongo', async (orig) => ({ ...(await orig<object>()), createCheckout: (...a: unknown[]) => createCheckout(...a) }));
vi.mock('@/lib/supabase/admin', () => ({
  adminClient: () => ({
    rpc: async (name: string, args: unknown) => {
      calls.rpc.push([name, args]);
      calls.order.push(`rpc:${name}`);
      if (name === 'create_payment_attempt') return { data: { id: 7, amount_centavos: 25000, label: 'Monthly dues — October 2026', email: 'maria@example.test', name: 'Maria Clara Santos' }, error: null };
      return { data: null, error: null };
    },
    from: (table: string) => ({
      insert: async (values: Record<string, unknown>) => {
        calls.inserts.push([table, values]);
        calls.order.push(`insert:${table}`);
        return { error: null };
      },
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
  calls.inserts = [];
  calls.order = [];
  envValues.PAYMENT_STEP_UP = 'on';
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

  it('asks for no new challenge when the payment code is on (the resident must have verified one)', async () => {
    createCheckout.mockResolvedValue({ id: 'cs_1', url: 'https://checkout.paymongo.com/cs_1' });
    await startCheckout({ purpose: 'dues', period: '2026-10', method: 'gcash' });
    expect(calls.inserts).toHaveLength(0);
  });

  it('records a pre-verified challenge before the attempt when the payment code is off', async () => {
    envValues.PAYMENT_STEP_UP = 'off';
    createCheckout.mockResolvedValue({ id: 'cs_1', url: 'https://checkout.paymongo.com/cs_1' });
    const r = await startCheckout({ purpose: 'dues', period: '2026-10', method: 'gcash' });
    expect(r.ok).toBe(true);
    expect(calls.order.slice(0, 2)).toEqual(['insert:payment_challenges', 'rpc:create_payment_attempt']);
    expect(calls.inserts[0][1]).toMatchObject({ user_id: 'user-1', code_hash: 'step-up-off', sends: 0 });
    expect(calls.inserts[0][1].verified_at).toEqual(expect.any(String));
  });
});

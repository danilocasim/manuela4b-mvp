import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { submitFeedback } from '@/lib/actions/resident';

const rpc = vi.fn();
vi.mock('next/cache', () => ({ refresh: vi.fn() }));
vi.mock('@/lib/env', () => ({ serverNow: () => new Date() }));
vi.mock('@/lib/session', () => ({ sessionFor: async () => ({ homeownerId: 41 }) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => ({ rpc }) }));
vi.mock('@/lib/supabase/admin', () => ({ adminClient: vi.fn() }));

function review(period: string) {
  const form = new FormData();
  form.set('duesMonth', period);
  form.set('message', 'Please check my June GCash payment.');
  return form;
}

beforeEach(() => {
  vi.useFakeTimers();
  // Midnight in Manila, still May in UTC.
  vi.setSystemTime(new Date('2026-05-31T16:00:00Z'));
  rpc.mockReset().mockResolvedValue({ data: { id: 42, ref: null }, error: null });
});
afterEach(() => vi.useRealTimers());

describe('dues review feedback', () => {
  it('sends the selected Manila month to the HOA even when the form supplies another subject', async () => {
    const form = review('2026-06');
    form.set('type', 'incident');
    form.set('subject', 'Dues review — May 2026');
    expect(await submitFeedback(form)).toEqual({ ok: true, data: { id: 42, ref: null } });
    expect(rpc).toHaveBeenCalledWith('submit_feedback', expect.objectContaining({
      p_type: 'concern', p_subject: 'Dues review — June 2026', p_message: 'Please check my June GCash payment.',
    }));
  });

  it.each(['2026-07', '2026-00', '2026-13', '2026-6'])('rejects %s without creating an HOA submission', async (period) => {
    expect(await submitFeedback(review(period))).toMatchObject({ ok: false, code: 'invalid_period' });
    expect(rpc).not.toHaveBeenCalled();
  });
});

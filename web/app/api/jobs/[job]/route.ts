import { timingSafeEqual } from 'node:crypto';
import { env } from '@/lib/env';
import { reconcileAttempt, removeUnfinishedCheckouts } from '@/lib/payments/settle';
import { adminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

function authorized(req: Request): boolean {
  const got = Buffer.from((req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(env().CRON_SECRET);
  return got.length === want.length && timingSafeEqual(got, want);
}

/** Coolify scheduled tasks call these with `Authorization: Bearer $CRON_SECRET`. */
export async function POST(req: Request, ctx: { params: Promise<{ job: string }> }) {
  if (!authorized(req)) return Response.json({ error: 'unauthorized' }, { status: 401 });
  const { job } = await ctx.params;
  const db = adminClient();

  if (job === 'reconcile-payments') {
    // Runbook "Replay or recover a missed webhook": re-fetch one attempt, whatever its status.
    const one = new URL(req.url).searchParams.get('attempt');
    if (one !== null) {
      const id = Number(one);
      if (!Number.isSafeInteger(id) || id <= 0) return Response.json({ error: 'invalid_attempt' }, { status: 400 });
      const r = await reconcileAttempt(id);
      console.log(`[jobs] reconcile attempt ${id}`, JSON.stringify(r));
      return Response.json({ attempt: id, ...r });
    }
    // Open attempts older than 5 minutes that were not checked in the last 5 minutes.
    const cutoff = new Date(Date.now() - 5 * 60_000).toISOString();
    const { data } = await db
      .from('payment_attempts')
      .select('id')
      .eq('status', 'created')
      .lt('created_at', cutoff)
      .or(`last_checked_at.is.null,last_checked_at.lt.${cutoff}`)
      .order('created_at')
      .limit(50);
    const tally: Record<string, number> = { checked: 0 };
    for (const a of data ?? []) {
      tally.checked++;
      try {
        const r = await reconcileAttempt(a.id, { expireAfterMinutes: 60 });
        tally[r.outcome] = (tally[r.outcome] ?? 0) + 1;
      } catch (err) {
        tally.errors = (tally.errors ?? 0) + 1;
        console.error(`[jobs] reconcile ${a.id}`, err);
      }
    }
    console.log('[jobs] reconcile-payments', JSON.stringify(tally));
    return Response.json(tally);
  }

  if (job === 'expire-holds') {
    const { data, error } = await db.rpc('expire_stale_attempts', { p_minutes: 60 });
    if (error) return Response.json({ error: error.message }, { status: 500 });
    // Unpaid bookings older than two hours are unfinished checkouts (D28): close them at PayMongo, then delete.
    const unfinished = await removeUnfinishedCheckouts(120);
    const result = { ...(data as Record<string, unknown>), unfinished };
    console.log('[jobs] expire-holds', JSON.stringify(result));
    return Response.json(result);
  }

  return Response.json({ error: 'unknown_job' }, { status: 404 });
}

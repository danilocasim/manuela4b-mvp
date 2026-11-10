'use server';

import { refresh } from 'next/cache';
import { createClient } from '@/lib/supabase/server';
import { dbError, ok, type ActionResult } from './result';

/** A24 / C22 — move the user's read cursor past the newest item they saw (Manila "YYYY-MM-DDTHH:MM"). */
export async function markAllRead(latestSeen: string | null): Promise<ActionResult<true>> {
  const sb = await createClient();
  const until = latestSeen && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(latestSeen) ? `${latestSeen}:00+08:00` : undefined;
  const { error } = await sb.rpc('mark_notifications_read', { p_until: until });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '@/lib/env';
import type { Database } from '@/lib/database.types';

let client: SupabaseClient<Database> | null = null;

/**
 * Service-role client: bypasses RLS. Only server code that has already checked
 * the caller (session guards, webhook signature, CRON_SECRET) may use it.
 */
export function adminClient(): SupabaseClient<Database> {
  if (!client) {
    const e = env();
    client = createClient<Database>(e.NEXT_PUBLIC_SUPABASE_URL, e.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}

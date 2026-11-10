/**
 * Staging/local only: gives the seeded demo logins a password so reviewers can sign in.
 * The password comes from DEMO_PASSWORD (kept in Coolify, never in Git).
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… DEMO_PASSWORD=… bun scripts/demo-accounts.ts
 */
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEMO_PASSWORD;
if (!url || !key || !password || password.length < 12) throw new Error('Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DEMO_PASSWORD (12+ characters)');
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

/** Maria (active resident with open dues), a pending applicant, an inactive household. */
const USERNAMES = ['mcsantos', 'shielacastro', 'kevinbautista'];
const { data: profiles, error } = await db.from('profiles').select('id, username, homeowners(status)').in('username', USERNAMES);
if (error) throw error;
const { data: inactive } = await db.from('homeowners').select('id, profiles!inner(id, username)').eq('status', 'inactive').is('archived_at', null).limit(1);
const targets = [...(profiles ?? []), ...((inactive ?? []).flatMap((h) => h.profiles) as { id: string; username: string }[])];
for (const p of targets) {
  const { error: e } = await db.auth.admin.updateUserById(p.id, { password });
  console.log(`${e ? '!' : '✓'} ${p.username}${e ? ` (${e.message})` : ''}`);
}

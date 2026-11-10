/**
 * Creates (or promotes) an HOA officer account. Never exposed in the UI.
 *
 *   SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… bun scripts/create-admin.ts \
 *     --email officer@example.com --name "Full Name" [--title "HOA Treasurer"] [--invite]
 *   … --revoke --email officer@example.com
 *
 * --invite sends the "Set your password" email (E3) through Supabase Auth (Resend SMTP).
 * Without --invite the account is created confirmed with no usable password; use
 * "Forgot password" or an invite later.
 */
import { createClient } from '@supabase/supabase-js';

const arg = (k: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const has = (k: string) => process.argv.includes(`--${k}`);
const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
const email = arg('email')?.trim().toLowerCase();
if (!email) throw new Error('--email is required');
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function findUser(e: string) {
  for (let page = 1; ; page++) {
    const { data, error } = await db.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x) => x.email?.toLowerCase() === e);
    if (u || data.users.length < 200) return u ?? null;
  }
}

let user = await findUser(email);
if (has('revoke')) {
  if (!user) throw new Error('No such user');
  await db.from('profiles').update({ role: 'resident', homeowner_id: null }).eq('id', user.id);
  await db.auth.admin.updateUserById(user.id, { ban_duration: '876000h' });
  console.log(`Revoked officer access for ${email}`);
  process.exit(0);
}

const name = arg('name');
if (!name) throw new Error('--name is required');
if (!user) {
  if (has('invite')) {
    const { data, error } = await db.auth.admin.inviteUserByEmail(email);
    if (error) throw error;
    user = data.user;
    console.log(`Invited ${email} (E3 "Set your password" sent)`);
  } else {
    const { data, error } = await db.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw error;
    user = data.user;
    console.log(`Created ${email}`);
  }
} else if (has('invite')) {
  const { error } = await db.auth.admin.generateLink({ type: 'invite', email });
  if (error) console.warn(`Existing user; invite link not sent: ${error.message}`);
}
const { error } = await db.from('profiles').upsert({ id: user!.id, role: 'admin', homeowner_id: null, display_name: name, title: arg('title') ?? 'HOA Officer' }, { onConflict: 'id' });
if (error) throw error;
await db.auth.admin.updateUserById(user!.id, { ban_duration: 'none' });
console.log(`${email} is an officer (${name}).`);

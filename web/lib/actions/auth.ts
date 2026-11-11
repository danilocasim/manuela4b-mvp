'use server';

import { createHmac } from 'node:crypto';
import { createClient as createStatelessClient } from '@supabase/supabase-js';
import { headers } from 'next/headers';
import { env } from '@/lib/env';
import { getSession } from '@/lib/session';
import { adminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { STREETS, type Role, type Street } from '@/lib/types';
import { COPY, fail, ok, type ActionResult } from './result';

/** PH mobile → +639XXXXXXXXX, the same rule as public.normalize_ph_mobile(). */
function phE164(v: string): string | null {
  const d = v.replace(/\D/g, '');
  if (/^09\d{9}$/.test(d)) return `+63${d.slice(1)}`;
  if (/^639\d{9}$/.test(d)) return `+${d}`;
  if (/^9\d{9}$/.test(d)) return `+63${d}`;
  return null;
}

const hash = (v: string) => createHmac('sha256', env().AUTH_HASH_PEPPER).update(v.trim().toLowerCase()).digest('hex');

async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || 'unknown';
}

/** 5 failures per identifier and 20 per IP in 15 minutes (prefix separates sign-in and recovery). */
async function throttled(prefix: string, identifier: string, ip: string): Promise<boolean> {
  const db = adminClient();
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const [byId, byIp] = await Promise.all([
    db.from('login_attempts').select('id', { count: 'exact', head: true }).eq('identifier_hash', hash(`${prefix}:${identifier}`)).eq('ok', false).gte('at', since),
    db.from('login_attempts').select('id', { count: 'exact', head: true }).eq('ip_hash', hash(`${prefix}:${ip}`)).eq('ok', false).gte('at', since),
  ]);
  return (byId.count ?? 0) >= 5 || (byIp.count ?? 0) >= 20;
}

const recordAttempt = (prefix: string, identifier: string, ip: string, success: boolean) =>
  adminClient().from('login_attempts').insert({ identifier_hash: hash(`${prefix}:${identifier}`), ip_hash: hash(`${prefix}:${ip}`), ok: success });

type FormMsg = { text: string; link?: { href: string; label: string } };

/** C01 / A01 — identifier resolver, throttle, then portal and eligibility checks. */
export async function signIn(input: { identifier: string; password: string; portal: Role }): Promise<ActionResult<{ redirect: string }> & { message?: FormMsg }> {
  const identifier = input.identifier.trim();
  if (!identifier || !input.password) return fail('Enter your username and password.', 'invalid');
  const ip = await clientIp();
  const locked = { text: 'Too many sign-in attempts from this device. Try again in 15 minutes or reset your password.', link: { href: '/forgot-password', label: 'Reset password' } };
  if (await throttled('signin', identifier, ip)) return { ...fail(locked.text, 'throttled'), message: locked };

  const db = adminClient();
  const { data: email } = await db.rpc('resolve_login_email', { p_identifier: identifier });
  const wrong = { text: 'Wrong username or password. Check both and try again.' };
  if (!email) {
    await recordAttempt('signin', identifier, ip, false);
    return { ...fail(wrong.text, 'wrong'), message: wrong };
  }
  const sb = await createClient();
  const { data, error } = await sb.auth.signInWithPassword({ email: email as string, password: input.password });
  if (error || !data.user) {
    await recordAttempt('signin', identifier, ip, false);
    if (error?.code === 'email_not_confirmed') {
      const m = { text: 'Confirm your email first — open the link we sent when you applied.', link: { href: `/application?resend=${encodeURIComponent(email as string)}`, label: 'Resend the link' } };
      return { ...fail(m.text, 'unconfirmed'), message: m };
    }
    if (error?.code === 'user_banned') {
      const m = { text: 'This account is inactive. Contact an HOA officer to reactivate it.' };
      return { ...fail(m.text, 'inactive'), message: m };
    }
    return { ...fail(wrong.text, 'wrong'), message: wrong };
  }
  await recordAttempt('signin', identifier, ip, true);
  const { data: st } = await db.rpc('account_state', { p_user: data.user.id });
  const state = st as { role: Role; status: string | null; archived: boolean } | null;
  const out = async (m: FormMsg, code: string) => {
    await sb.auth.signOut({ scope: 'local' });
    return { ...fail(m.text, code), message: m };
  };
  if (!state) return out({ text: 'This account is not set up yet. Contact an HOA officer.' }, 'no_profile');
  if (input.portal === 'admin' && state.role !== 'admin') return out({ text: "This account doesn't have admin access.", link: { href: '/login', label: 'Use resident sign-in' } }, 'not_admin');
  if (input.portal === 'resident' && state.role === 'admin') return out({ text: 'Officer accounts sign in through the admin portal.', link: { href: '/admin/login', label: 'Go to admin sign-in' } }, 'officer');
  if (state.role === 'admin') return ok({ redirect: '/admin' });
  if (state.status === 'pending') return ok({ redirect: '/application' });
  if (state.status !== 'active' || state.archived) return out({ text: 'This account is inactive. Contact an HOA officer to reactivate it.' }, 'inactive');
  return ok({ redirect: '/home' });
}

export async function signOutAction(): Promise<ActionResult<{ redirect: string }>> {
  const s = await getSession();
  const sb = await createClient();
  await sb.auth.signOut({ scope: 'local' });
  return ok({ redirect: s?.role === 'admin' ? '/admin/login' : '/login' });
}

/* ---------- C02 / C03 — application ---------- */

const ID_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_ID = 5 * 1024 * 1024;
const extOf = (t: string) => (t === 'image/png' ? 'png' : t === 'image/webp' ? 'webp' : 'jpg');

export async function register(form: FormData): Promise<ActionResult<{ email: string; confirmed: boolean }>> {
  const g = (k: string) => String(form.get(k) ?? '').trim();
  const name = g('name').replace(/\s+/g, ' ');
  const parts = name.split(' ');
  const username = g('username').toLowerCase();
  const email = g('email').toLowerCase();
  const contact = g('contact');
  const street = g('street');
  const house = g('house');
  const password = String(form.get('password') ?? '');
  const front = form.get('front');
  const back = form.get('back');
  if (parts.length < 2) return fail('Enter your first and last name.', 'invalid', 'name');
  if (!/^[a-z0-9._]{4,20}$/.test(username)) return fail('Use 4–20 letters, numbers, dots or underscores.', 'invalid', 'username');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email address.', 'invalid', 'email');
  if (!/^(09|\+639)\d{9}$/.test(contact.replace(/[\s-]/g, ''))) return fail('Enter a PH mobile number, e.g. 0917 123 4567.', 'invalid', 'contact');
  if (!(STREETS as readonly string[]).includes(street)) return fail('Choose your street.', 'invalid', 'street');
  if (!/^\d{1,4}[A-Za-z]?$/.test(house)) return fail('Enter your house number.', 'invalid', 'house');
  if (password.length < 8) return fail('Use at least 8 characters.', 'invalid', 'password');
  if (form.get('terms') !== 'on') return fail('Please agree to the terms to continue.', 'invalid', 'terms');
  for (const [f, label] of [[front, 'front'], [back, 'back']] as const) {
    if (!(f instanceof File) || f.size === 0) return fail(`Upload the ${label} of your ID.`, 'invalid', label);
    if (!ID_TYPES.includes(f.type)) return fail('Use a JPG, PNG or WEBP image.', 'invalid', label);
    if (f.size > MAX_ID) return fail('Each image must be 5 MB or smaller.', 'invalid', label);
  }
  if ((front as File).size + (back as File).size > 8 * 1024 * 1024) return fail('Both images together must be 8 MB or smaller.', 'invalid', 'back');

  const db = adminClient();
  const phone = phE164(contact)!; // the format was validated above
  const first = parts.slice(0, -1).join(' ');
  const last = parts.at(-1)!;
  // Each of these is unique in the database. GoTrue reports a clash inside the signup trigger only as
  // "Database error saving new user", so check them first and point at the field.
  const [{ data: taken }, { data: emailUsed }, { data: phoneUsed }, { data: sameAddress }] = await Promise.all([
    db.from('profiles').select('id').eq('username', username).maybeSingle(),
    db.from('homeowners').select('id').eq('email', email).maybeSingle(),
    db.from('profiles').select('id').eq('phone_e164', phone).maybeSingle(),
    db.from('homeowners').select('first_name, last_name').eq('street', street as Street).eq('house', house),
  ]);
  if (taken) return fail('That username is taken. Try another.', 'taken', 'username');
  if (emailUsed) return fail('An account with this email already exists. Sign in or reset your password.', 'taken', 'email');
  if (phoneUsed) return fail(COPY.phone_taken, 'taken', 'contact');
  if (sameAddress?.some((h) => `${h.first_name} ${h.last_name}`.toLowerCase() === name.toLowerCase()))
    return fail(`${name} at ${house} ${street} St. is already on the homeowner roster. Contact the HOA office to get portal access for that record.`, 'taken', 'name');

  const sb = await createClient();
  const { data, error } = await sb.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${env().APP_URL.replace(/\/$/, '')}/auth/confirm?next=/application`,
      data: { application: true, username, first_name: first, last_name: last, street, house, contact },
    },
  });
  if (error || !data.user) {
    console.error('[register] signUp failed', error?.code, error?.message);
    if (error?.code === 'weak_password') return fail('Choose a stronger password.', 'weak', 'password');
    if (error?.code === 'user_already_exists' || error?.code === 'email_exists' || /already registered/i.test(error?.message ?? ''))
      return fail('An account with this email already exists. Sign in or reset your password.', 'taken', 'email');
    if (error?.code === 'email_address_invalid') return fail("This email address can't be used. Enter a different one.", 'invalid', 'email');
    if (error?.code === 'over_email_send_rate_limit' || error?.status === 429) return fail('Too many sign-up emails right now. Try again in a few minutes.', 'rate_limited');
    // GoTrue rolls the signup back when the confirmation email can't be sent.
    if (/sending confirmation email/i.test(error?.message ?? '')) return fail("We couldn't send the confirmation email to this address, so the account wasn't created. Try again later or contact the HOA office.", 'email_failed');
    // A unique value taken between the checks above and the insert.
    if (/database error saving new user/i.test(error?.message ?? ''))
      return fail('Your username, email or mobile number was just used by another account. Check them on step 1 and try again.', 'signup_conflict');
    return fail("We couldn't create the account right now. Try again in a few minutes; if it keeps failing, contact the HOA office.", 'signup_failed');
  }
  if (!data.user.identities?.length) return fail('An account with this email already exists. Sign in or reset your password.', 'taken', 'email');
  const uid = data.user.id;
  // GoTrue hands back an existing, unconfirmed user instead of creating one (no trigger, no homeowner).
  // That account isn't ours to roll back, so never delete it here.
  const { data: created } = await db.from('profiles').select('homeowner_id').eq('id', uid).maybeSingle();
  if (!created?.homeowner_id) return fail('An account with this email already exists. Sign in or reset your password.', 'taken', 'email');
  const hid = created.homeowner_id;
  try {
    const store = db.storage.from('id-documents');
    const paths = { front: `${uid}/front.${extOf((front as File).type)}`, back: `${uid}/back.${extOf((back as File).type)}` };
    for (const [k, f] of [['front', front], ['back', back]] as const) {
      const { error: up } = await store.upload(paths[k], f as File, { contentType: (f as File).type, upsert: true });
      if (up) throw new Error(up.message);
    }
    const { data: settings } = await db.from('app_settings').select('terms_version').single();
    const { error: appErr } = await db.from('applications').insert({ homeowner_id: hid, user_id: uid, id_front_path: paths.front, id_back_path: paths.back, terms_version: settings?.terms_version ?? 'unversioned', terms_accepted_at: new Date().toISOString() });
    if (appErr) throw new Error(appErr.message);
  } catch (err) {
    console.error('[register] upload or application failed; rolling back', err);
    await db.storage.from('id-documents').remove([`${uid}/front.jpg`, `${uid}/front.png`, `${uid}/front.webp`, `${uid}/back.jpg`, `${uid}/back.png`, `${uid}/back.webp`]);
    await db.auth.admin.deleteUser(uid);
    await db.from('homeowners').delete().eq('id', hid);
    return fail("We couldn't upload your ID. Check the images and try again.", 'upload_failed');
  }
  // With auto-confirm on (staging until a sending domain exists, D24) GoTrue signs the user in right away.
  return ok({ email, confirmed: !!data.session });
}

export async function resendConfirmation(email: string): Promise<ActionResult<null>> {
  const sb = await createClient();
  await sb.auth.resend({ type: 'signup', email: email.trim().toLowerCase(), options: { emailRedirectTo: `${env().APP_URL.replace(/\/$/, '')}/auth/confirm?next=/application` } });
  return ok(null);
}

/* ---------- C04 — password recovery with a 6-digit code ---------- */

export async function requestPasswordReset(email: string): Promise<ActionResult<null>> {
  const e = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return fail('Enter the email on your account.', 'invalid');
  const sb = await createClient();
  const { error } = await sb.auth.resetPasswordForEmail(e);
  if (error && error.status === 429) return fail('Please wait a minute before requesting another code.', 'cooldown');
  // Same response whether or not the account exists.
  return ok(null);
}

export async function verifyResetCode(email: string, code: string): Promise<ActionResult<null>> {
  const e = email.trim().toLowerCase();
  if (!/^\d{6}$/.test(code)) return fail('Enter all 6 digits.', 'format');
  const ip = await clientIp();
  if (await throttled('recovery', e, ip)) return fail('Too many attempts. Request a new code in 15 minutes.', 'throttled');
  const sb = await createClient();
  const { error } = await sb.auth.verifyOtp({ email: e, token: code, type: 'recovery' });
  await recordAttempt('recovery', e, ip, !error);
  if (error) return fail("That code doesn't match or has expired. Check the latest email or request a new code.", 'mismatch');
  return ok(null);
}

export async function setNewPassword(password: string, confirm: string): Promise<ActionResult<null>> {
  if (password.length < 8) return fail('Use at least 8 characters.', 'invalid', 'password');
  if (password !== confirm) return fail("Passwords don't match.", 'invalid', 'confirm');
  const sb = await createClient();
  const { data } = await sb.auth.getUser();
  if (!data.user) return fail('Your reset session expired. Request a new code.', 'expired');
  const { error } = await sb.auth.updateUser({ password });
  if (error) return fail(error.code === 'same_password' ? 'Choose a password different from your old one.' : "We couldn't update the password. Try again.", error.code ?? 'failed', 'password');
  await sb.auth.signOut({ scope: 'global' });
  return ok(null);
}

/* ---------- A23 / C24 — change password while signed in ---------- */

export async function changePassword(current: string, next: string, confirm: string): Promise<ActionResult<null>> {
  const s = await getSession();
  if (!s) return fail('Sign in again to change your password.', 'forbidden');
  if (next.length < 8) return fail('Use at least 8 characters.', 'invalid', 'next');
  if (next !== confirm) return fail("Passwords don't match.", 'invalid', 'confirm');
  if (next === current) return fail('Choose a password different from your current one.', 'invalid', 'next');
  const e = env();
  const probe = createStatelessClient(e.NEXT_PUBLIC_SUPABASE_URL, e.NEXT_PUBLIC_SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: wrong } = await probe.auth.signInWithPassword({ email: s.email, password: current });
  if (wrong) return fail('Your current password is incorrect.', 'wrong', 'current');
  await probe.auth.signOut({ scope: 'local' });
  const sb = await createClient();
  const { error } = await sb.auth.updateUser({ password: next });
  if (error) return fail("We couldn't update the password. Try again.", error.code ?? 'failed', 'next');
  await sb.auth.signOut({ scope: 'others' });
  return ok(null);
}

/** Invited accounts (officers, imported residents) set their first password here. */
export async function setInitialPassword(password: string, confirm: string): Promise<ActionResult<{ redirect: string }>> {
  if (password.length < 8) return fail('Use at least 8 characters.', 'invalid', 'password');
  if (password !== confirm) return fail("Passwords don't match.", 'invalid', 'confirm');
  const s = await getSession();
  if (!s) return fail('This link expired. Ask an officer for a new invite.', 'expired');
  const sb = await createClient();
  const { error } = await sb.auth.updateUser({ password });
  if (error) return fail("We couldn't save the password. Try again.", error.code ?? 'failed', 'password');
  return ok({ redirect: s.role === 'admin' ? '/admin' : '/home' });
}

'use server';

import { refresh } from 'next/cache';
import { historyMonth, manilaParts } from '@/lib/dates';
import { env, serverNow } from '@/lib/env';
import { duesReviewSubject } from '@/lib/format';
import { getSession, sessionFor } from '@/lib/session';
import { adminClient } from '@/lib/supabase/admin';
import { nullable } from '@/lib/supabase/args';
import { createClient } from '@/lib/supabase/server';
import { STREETS, type FacilityId, type FeedbackType, type Ownership, type Street, type Urgency } from '@/lib/types';
import { dbError, fail, ok, type ActionResult } from './result';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const extOf = (t: string) => (t === 'image/png' ? 'png' : t === 'image/webp' ? 'webp' : 'jpg');

/** C07 — own details. Email changes go through Supabase Auth (confirmation link to the new address). */
export async function updateMyProfile(f: { name: string; email: string; contact: string; street: string; house: string }): Promise<ActionResult<{ emailPending: boolean }>> {
  const s = await sessionFor('resident');
  if (!s) return fail('Only active residents can do that.', 'forbidden');
  const name = f.name.trim().replace(/\s+/g, ' ');
  const parts = name.split(' ');
  if (parts.length < 2) return fail('Enter your first and last name.', 'invalid', 'name');
  if (!(STREETS as readonly string[]).includes(f.street)) return fail('Choose your street.', 'invalid', 'street');
  if (!/^\d{1,4}[A-Za-z]?$/.test(f.house.trim())) return fail('Enter your house number.', 'invalid', 'house');
  if (f.contact && !/^(09|\+639)\d{9}$/.test(f.contact.replace(/[\s-]/g, ''))) return fail('Enter a PH mobile number, e.g. 0917 123 4567.', 'invalid', 'contact');
  const sb = await createClient();
  const { error } = await sb.rpc('update_my_profile', { p_first: parts.slice(0, -1).join(' '), p_last: parts.at(-1)!, p_contact: f.contact.trim(), p_street: f.street as Street, p_house: f.house.trim() });
  if (error) return dbError(error);
  let emailPending = false;
  const email = f.email.trim().toLowerCase();
  if (email && email !== s.email.toLowerCase()) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email address.', 'invalid', 'email');
    const { error: e2 } = await sb.auth.updateUser({ email }, { emailRedirectTo: `${env().APP_URL.replace(/\/$/, '')}/auth/confirm?next=/profile` });
    if (e2) return fail(e2.code === 'email_exists' ? 'That email belongs to another account.' : "We couldn't start the email change. Try again.", 'email_change', 'email');
    emailPending = true;
  }
  refresh();
  return ok({ emailPending });
}

/** A08 / C07 — household and emergency contact (admin for any household, residents for their own). */
export async function saveHousehold(homeownerId: number, ownership: Ownership, emergency: { name: string; phone: string; relation: string }, members: { name: string; relation: string }[]): Promise<ActionResult<true>> {
  const s = await getSession();
  if (!s) return fail("You don't have access to do that.", 'forbidden');
  const sb = await createClient();
  const { error } = await sb.rpc('save_household', { p_homeowner: homeownerId, p_ownership: ownership, p_emergency: emergency, p_members: members });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

/** C08 / A23 — profile photo, 2 MB, images only. */
export async function uploadAvatar(form: FormData): Promise<ActionResult<{ url: string }>> {
  const s = await getSession();
  if (!s) return fail('Sign in again to change your photo.', 'forbidden');
  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return fail('Choose an image.', 'invalid');
  if (!IMAGE_TYPES.includes(file.type)) return fail('Use a JPG, PNG or WEBP image.', 'invalid');
  if (file.size > 2 * 1024 * 1024) return fail('Photos must be 2 MB or smaller.', 'invalid');
  const path = `${s.userId}.${extOf(file.type)}`;
  const store = adminClient().storage.from('avatars');
  const old = [`${s.userId}.jpg`, `${s.userId}.png`, `${s.userId}.webp`].filter((p) => p !== path);
  await store.remove(old);
  const { error } = await store.upload(path, file, { contentType: file.type, upsert: true });
  if (error) return fail("We couldn't upload the photo. Try again.", 'upload_failed');
  const sb = await createClient();
  const { error: e2 } = await sb.rpc('set_my_photo', { p_path: path });
  if (e2) return dbError(e2);
  const { data } = await store.createSignedUrl(path, 3600);
  refresh();
  return ok({ url: data?.signedUrl ?? '' });
}

/** C12 — personal receipt archive (visibility only; the ledger is unchanged). */
export async function setMyReceiptArchived(paymentId: number, archived: boolean): Promise<ActionResult<true>> {
  const sb = await createClient();
  const { error } = await sb.rpc('set_my_receipt_archived', { p_id: paymentId, p_archived: archived });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

/** C15 — request a facility slot (unpaid requests never hold the slot). */
export async function createReservation(r: { facility: FacilityId; date: string; start: number; end: number; purpose: string; method: 'gcash' | 'maya' }): Promise<ActionResult<{ id: number; ref: string; total: number }>> {
  const sb = await createClient();
  const { data, error } = await sb.rpc('create_reservation', { p_facility: r.facility, p_date: r.date, p_start: r.start, p_end: r.end, p_purpose: r.purpose, p_method: r.method });
  if (error) return dbError(error);
  refresh();
  const d = data as { id: number; ref: string; total_centavos: number };
  return ok({ id: d.id, ref: d.ref, total: d.total_centavos / 100 });
}

/** C17 — book equipment; stock is re-checked under row locks. */
export async function bookEquipment(items: { id: string; qty: number }[], start: string, end: string): Promise<ActionResult<{ id: number; ref: string; total: number; free: boolean }>> {
  const sb = await createClient();
  const { data, error } = await sb.rpc('book_equipment', { p_items: items.map((i) => ({ id: Number(i.id), qty: i.qty })), p_start: start, p_end: end });
  if (error) return dbError(error);
  refresh();
  const d = data as { id: number; ref: string; total_centavos: number; free: boolean };
  return ok({ id: d.id, ref: d.ref, total: d.total_centavos / 100, free: d.free });
}

/** C19 — cancel before pick-up; paid bookings become a cancellation request. */
export async function cancelMyEquipment(bookingId: number): Promise<ActionResult<{ state: string }>> {
  const sb = await createClient();
  const { data, error } = await sb.rpc('equipment_transition', { p_id: bookingId, p_action: 'resident_cancel' });
  if (error) return dbError(error);
  refresh();
  return ok({ state: (data as { state: string }).state });
}

/** C20 / C21 — feedback and incident reports with up to 5 private photos. */
export async function submitFeedback(form: FormData): Promise<ActionResult<{ id: number; ref: string | null }>> {
  const s = await sessionFor('resident');
  if (!s) return fail('Only active residents can send feedback.', 'forbidden');
  const g = (k: string) => String(form.get(k) ?? '').trim();
  const requestedMonth = form.get('duesMonth');
  const period = typeof requestedMonth === 'string'
    ? historyMonth(requestedMonth, manilaParts(serverNow().toISOString()).date.slice(0, 7))
    : undefined;
  if (requestedMonth !== null && !period) return fail('Choose a month from your dues history.', 'invalid_period');
  const type = period ? 'concern' : (g('type') as FeedbackType);
  if (!['suggestion', 'concern', 'incident'].includes(type)) return fail('Choose a type.', 'invalid', 'type');
  const subject = period ? duesReviewSubject(period) : g('subject');
  const message = g('message');
  if (subject.length < 4) return fail('Add a short subject (4+ characters).', 'invalid', 'subject');
  if (message.length < 10) return fail('Tell us a bit more (10+ characters).', 'invalid', 'message');
  if (message.length > 2000) return fail('Keep it under 2,000 characters.', 'invalid', 'message');
  const photos = form.getAll('photos').filter((p): p is File => p instanceof File && p.size > 0);
  const captions = form.getAll('captions').map(String);
  if (type === 'incident') {
    if (photos.length > 5) return fail('Attach up to 5 photos.', 'invalid', 'photos');
    for (const p of photos) {
      if (!IMAGE_TYPES.includes(p.type)) return fail('Photos must be JPG, PNG or WEBP.', 'invalid', 'photos');
      if (p.size > 5 * 1024 * 1024) return fail('Each photo must be 5 MB or smaller.', 'invalid', 'photos');
    }
  }
  const sb = await createClient();
  const { data, error } = await sb.rpc('submit_feedback', {
    p_type: type,
    p_subject: subject,
    p_message: message,
    p_category: nullable(type === 'incident' ? g('category') : null),
    p_location: nullable(type === 'incident' ? g('location') : null),
    p_incident_date: nullable(type === 'incident' ? g('incidentDate') || null : null),
    p_urgency: nullable(type === 'incident' ? (g('urgency') as Urgency) || null : null),
  });
  if (error) return dbError(error);
  const d = data as { id: number; ref: string | null };
  if (type === 'incident' && photos.length) {
    const db = adminClient();
    for (const [i, p] of photos.entries()) {
      const path = `${s.homeownerId}/${d.id}/${i + 1}.${extOf(p.type)}`;
      const { error: up } = await db.storage.from('incident-photos').upload(path, p, { contentType: p.type, upsert: true });
      if (!up) await db.from('feedback_photos').insert({ feedback_id: d.id, path, caption: (captions[i] || p.name || `Photo ${i + 1}`).slice(0, 120) });
      else console.error('[feedback] photo upload failed', up.message);
    }
  }
  refresh();
  return ok(d);
}

export async function setMyFeedbackArchived(id: number, archived: boolean): Promise<ActionResult<true>> {
  const sb = await createClient();
  const { error } = await sb.rpc('set_my_feedback_archived', { p_id: id, p_archived: archived });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

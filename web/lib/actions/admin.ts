'use server';

import { randomInt } from 'node:crypto';
import { refresh } from 'next/cache';
import { approvedMail, refundMail, reminderMail, replyMail, sendMail } from '@/lib/email/send';
import { getPayment, refundedTotal } from '@/lib/payments/paymongo';
import { reconcileAttempt } from '@/lib/payments/settle';
import { sessionFor } from '@/lib/session';
import { adminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { STREETS, type FeedbackStatus, type HomeownerStatus } from '@/lib/types';
import { dbError, fail, ok, type ActionResult } from './result';

const FORBIDDEN = fail("You don't have access to do that.", 'forbidden');

/* Mutations without a payload resolve to `true`, so `useAction().run` can tell success (true) from failure (null). */

async function admin() {
  const s = await sessionFor('admin');
  return s ? { s, sb: await createClient() } : null;
}

/** "250", "1,250.50" → centavos; null when not a valid peso amount. */
function centavos(v: string): number | null {
  const t = v.replace(/[,₱\s]/g, '');
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(t)) return null;
  const [w, f = ''] = t.split('.');
  return Number(w) * 100 + Number(f.padEnd(2, '0'));
}

const pesoText = (c: number) => '₱' + (c % 100 === 0 ? (c / 100).toLocaleString('en-PH') : (c / 100).toLocaleString('en-PH', { minimumFractionDigits: 2 }));
const monthText = (d: string) => new Date(`${d.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/* ---------- Households (A04–A10) ---------- */

export async function saveHomeowner(id: number | null, f: { name: string; street: string; house: string; contact: string; email: string; due: string; status: 'active' | 'inactive' }): Promise<ActionResult<{ id: number }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const name = f.name.trim().replace(/\s+/g, ' ');
  const parts = name.split(' ');
  if (parts.length < 2) return fail('Enter first and last name.', 'invalid', 'name');
  if (!(STREETS as readonly string[]).includes(f.street)) return fail('Choose a street.', 'invalid', 'street');
  if (!/^\d{1,4}[A-Za-z]?$/.test(f.house.trim())) return fail('Enter the house number.', 'invalid', 'house');
  if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return fail('Enter a valid email or leave it blank.', 'invalid', 'email');
  const due = centavos(f.due);
  if (due === null) return fail('Enter ₱0 or more.', 'invalid', 'due');
  const { data, error } = await a.sb.rpc('admin_save_homeowner', {
    p_id: id,
    p: { first_name: parts.slice(0, -1).join(' '), last_name: parts.at(-1), street: f.street, house: f.house.trim(), contact: f.contact.trim(), email: f.email.trim().toLowerCase(), monthly_due_centavos: due, status: f.status },
  });
  if (error) return dbError(error);
  if (id) await syncBan(id);
  refresh();
  return ok({ id: Number(data) });
}

/** Inactive or archived households lose portal access (Auth ban); active ones get it back. */
async function syncBan(homeownerId: number) {
  const db = adminClient();
  const { data: h } = await db.from('homeowners').select('status, archived_at').eq('id', homeownerId).single();
  const { data: p } = await db.from('profiles').select('id').eq('homeowner_id', homeownerId).maybeSingle();
  if (!p || !h) return;
  const blocked = h.status === 'inactive' || !!h.archived_at;
  await db.auth.admin.updateUserById(p.id, { ban_duration: blocked ? '876000h' : 'none' });
}

export async function setHomeownerStatus(id: number, status: Exclude<HomeownerStatus, 'pending'>): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { error } = await a.sb.rpc('set_homeowner_status', { p_id: id, p_status: status });
  if (error) return dbError(error);
  await syncBan(id);
  refresh();
  return ok(true);
}

export async function archiveHomeowner(id: number, archive: boolean): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { error } = await a.sb.rpc('archive_homeowner', { p_id: id, p_archive: archive });
  if (error) return dbError(error);
  await syncBan(id);
  refresh();
  return ok(true);
}

/** A09 — one-time temporary password, shown once, never stored. */
export async function resetTempPassword(homeownerId: number): Promise<ActionResult<{ password: string }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const db = adminClient();
  const { data: p } = await db.from('profiles').select('id').eq('homeowner_id', homeownerId).maybeSingle();
  if (!p) return fail('This household has no portal account yet.', 'no_account');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const part = () => Array.from({ length: 4 }, () => chars[randomInt(chars.length)]).join('');
  const password = `M4B-${part()}-${part()}`;
  const { error } = await db.auth.admin.updateUserById(p.id, { password });
  if (error) return fail("We couldn't reset the password. Try again.", 'failed');
  await a.sb.rpc('log_password_reset', { p_homeowner: homeownerId });
  refresh();
  return ok({ password });
}

/** A06 — verify an application, then send "Application verified". */
export async function approveApplication(homeownerId: number): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { data, error } = await a.sb.rpc('approve_application', { p_homeowner: homeownerId });
  if (error) return dbError(error);
  const d = data as { email: string | null; first_name: string; dues_start: string };
  if (d.email) await sendMail(approvedMail({ to: d.email, name: d.first_name, homeownerId, firstMonth: monthText(d.dues_start) }));
  refresh();
  return ok(true);
}

/** A06 — short-lived signed URLs for the ID images; each view is logged. */
export async function getIdDocuments(homeownerId: number): Promise<ActionResult<{ front: string | null; back: string | null }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const db = adminClient();
  const { data: app } = await db.from('applications').select('id_front_path, id_back_path').eq('homeowner_id', homeownerId).maybeSingle();
  if (!app) return ok({ front: null, back: null });
  const sign = async (p: string | null) => (p ? (await db.storage.from('id-documents').createSignedUrl(p, 300)).data?.signedUrl ?? null : null);
  const [front, back] = await Promise.all([sign(app.id_front_path), sign(app.id_back_path)]);
  await a.sb.rpc('log_id_view', { p_homeowner: homeownerId });
  return ok({ front, back });
}

/* ---------- Payments (A12–A17) ---------- */

export async function recordPayment(f: { homeownerId: number; period: string; paidOn: string; method: 'gcash' | 'maya'; reference: string; notes: string }): Promise<ActionResult<{ id: number; receipt: string }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { data, error } = await a.sb.rpc('record_admin_payment', { p_homeowner: f.homeownerId, p_period: `${f.period}-01`, p_paid_on: f.paidOn, p_method: f.method, p_reference: f.reference, p_notes: f.notes });
  if (error) return dbError(error);
  refresh();
  const d = data as { id: number; receipt: string };
  return ok({ id: d.id, receipt: d.receipt });
}

export async function editPayment(f: { id: number; period: string; paidOn: string; amount: string; method: 'gcash' | 'maya' | 'cash' | 'other'; reference: string; notes: string }): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const amount = centavos(f.amount);
  if (amount === null || amount < 1) return fail('Enter an amount from ₱0.01 to ₱100,000.', 'invalid', 'amount');
  const { error } = await a.sb.rpc('edit_payment', { p_id: f.id, p_period: `${f.period}-01`, p_paid_on: f.paidOn, p_amount_centavos: amount, p_method: f.method, p_reference: f.reference, p_notes: f.notes });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

export async function setPaymentArchived(id: number, archived: boolean): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { error } = await a.sb.rpc('set_payment_archived', { p_id: id, p_archived: archived });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

export async function setMonthlyDues(changes: { id: number; due: string }[]): Promise<ActionResult<{ changed: number }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const rows: { id: number; centavos: number }[] = [];
  for (const c of changes) {
    const v = centavos(c.due);
    if (v === null) return fail('Enter ₱0 or more.', 'invalid');
    rows.push({ id: c.id, centavos: v });
  }
  const { data, error } = await a.sb.rpc('set_monthly_dues', { p_changes: rows });
  if (error) return dbError(error);
  refresh();
  return ok({ changed: Number(data) });
}

/** A16 — manual reminder: open months from the DB, sent through Resend, logged. */
export async function sendReminder(homeownerId: number): Promise<ActionResult<{ to: string }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const db = adminClient();
  const { data: h } = await db.from('homeowners').select('id, first_name, last_name, email').eq('id', homeownerId).single();
  if (!h?.email) return fail('This household has no email on file.', 'no_email');
  const { data: bills, error } = await a.sb.rpc('open_bills', { p_homeowner: homeownerId });
  if (error) return dbError(error);
  const open = (bills ?? []) as { period: string; remaining_centavos: number }[];
  const total = open.reduce((s, b) => s + Number(b.remaining_centavos), 0);
  const day = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);
  const sent = await sendMail(reminderMail({ to: h.email, name: `${h.first_name} ${h.last_name}`, homeownerId, months: open.map((b) => [monthText(b.period), pesoText(Number(b.remaining_centavos))]), total: pesoText(total), day }));
  if (!sent.ok) return fail(`The email could not be sent (${sent.error ?? 'provider error'}).`, 'email_failed');
  await a.sb.rpc('log_reminder', { p_homeowner: homeownerId, p_text: open.length ? `Email reminder sent for ${open.length} unpaid ${open.length === 1 ? 'month' : 'months'} (${pesoText(total)})` : 'Email reminder sent for unconfirmed payment' });
  refresh();
  return ok({ to: h.email });
}

/* ---------- Facilities and equipment (A18–A20) ---------- */

export async function setReservationStatus(id: number, action: 'approve' | 'reject'): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { error } = await a.sb.rpc(action === 'approve' ? 'approve_reservation' : 'reject_reservation', { p_id: id });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

export async function setReservationArchived(id: number, archived: boolean): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { error } = await a.sb.rpc('set_reservation_archived', { p_id: id, p_archived: archived });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

export async function equipmentAction(id: number, action: 'pickup' | 'return' | 'cancel'): Promise<ActionResult<{ state: string; finance: string }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { data, error } = await a.sb.rpc('equipment_transition', { p_id: id, p_action: action });
  if (error) return dbError(error);
  const d = data as { state: string; finance: string };
  if (action === 'cancel' && d.finance === 'refund_due') await notifyRefund(id);
  refresh();
  return ok(d);
}

async function notifyRefund(bookingId: number) {
  const db = adminClient();
  const { data: b } = await db.from('equipment_bookings').select('ref, total_centavos, homeowners(first_name, last_name, email)').eq('id', bookingId).single();
  const h = (Array.isArray(b?.homeowners) ? b.homeowners[0] : b?.homeowners) as { first_name: string; last_name: string; email: string | null } | undefined;
  if (b && h?.email) await sendMail(refundMail({ to: h.email, name: `${h.first_name} ${h.last_name}`, bookingId, ref: b.ref, amount: pesoText(b.total_centavos) }));
}

/**
 * A20 — "Refresh payment": re-fetch the checkout (settles late payments), resolve a
 * payment review against current stock, and record provider-confirmed refunds.
 */
export async function refreshEquipmentPayment(id: number): Promise<ActionResult<{ message: string; tone: 'ok' | 'warn' }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const db = adminClient();
  const { data: attempts } = await db.from('payment_attempts').select('id, status, provider_payment_id').eq('purpose', 'equipment').eq('target_id', id).order('created_at', { ascending: false });
  const open = (attempts ?? []).find((x) => x.status === 'created' || x.status === 'expired');
  if (open) await reconcileAttempt(open.id).catch((e) => console.error('[refresh] reconcile', e));
  const { data: b } = await db.from('equipment_bookings').select('ref, state, finance, total_centavos, refunded_centavos').eq('id', id).single();
  if (!b) return fail("That booking doesn't exist anymore.", 'not_found');
  if (b.state === 'payment_review') {
    const { data, error } = await a.sb.rpc('equipment_transition', { p_id: id, p_action: 'review' });
    if (error) return dbError(error);
    const d = data as { state: string };
    if (d.state !== 'confirmed') await notifyRefund(id);
    refresh();
    return ok(d.state === 'confirmed' ? { message: `${b.ref}: payment verified and stock still free — confirmed`, tone: 'ok' } : { message: `${b.ref}: stock no longer available — marked refund due`, tone: 'warn' });
  }
  const paid = (attempts ?? []).find((x) => x.status === 'paid' && x.provider_payment_id);
  if (paid && ['paid', 'refund_due', 'partially_refunded'].includes(b.finance)) {
    const total = await refundedTotal(paid.provider_payment_id!).catch(() => 0);
    if (total > Number(b.refunded_centavos)) {
      await db.rpc('record_equipment_refund', { p_id: id, p_refunded_centavos: total });
      refresh();
      return ok({ message: `${b.ref}: PayMongo confirms ${pesoText(total)} refunded — recorded`, tone: 'ok' });
    }
    if (b.finance === 'refund_due') return ok({ message: `${b.ref}: no refund in PayMongo yet. Issue it in the dashboard, then refresh again.`, tone: 'warn' });
  }
  refresh();
  if (b.state === 'pending_payment') return ok({ message: `${b.ref}: PayMongo still shows the checkout as open`, tone: 'warn' });
  return ok({ message: `${b.ref}: payment is up to date`, tone: 'ok' });
}

export async function saveEquipment(id: string | null, f: { name: string; category: string; stock: string; rate: string; notes: string; enabled?: boolean }): Promise<ActionResult<{ id: string }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const stock = Number(f.stock);
  if (!Number.isInteger(stock) || stock < 0) return fail('Whole number, 0 or more.', 'invalid', 'stock');
  const rate = f.rate.trim() === '' ? null : centavos(f.rate);
  if (f.rate.trim() !== '' && rate === null) return fail('Enter ₱0 or more, or leave blank.', 'invalid', 'rate');
  let enabled = f.enabled;
  if (enabled === undefined && id) {
    const { data } = await a.sb.from('equipment').select('enabled').eq('id', Number(id)).single();
    enabled = !!data?.enabled && rate !== null && stock > 0;
  }
  const { data, error } = await a.sb.rpc('set_equipment', { p_id: id ? Number(id) : null, p_name: f.name, p_category: f.category, p_stock: stock, p_rate_centavos: rate, p_notes: f.notes, p_enabled: !!enabled });
  if (error) return dbError(error);
  refresh();
  return ok({ id: String(data) });
}

export async function toggleEquipment(id: string): Promise<ActionResult<{ enabled: boolean }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { data: e } = await a.sb.from('equipment').select('*').eq('id', Number(id)).single();
  if (!e) return fail("That item doesn't exist anymore.", 'not_found');
  const { error } = await a.sb.rpc('set_equipment', { p_id: e.id, p_name: e.name, p_category: e.category, p_stock: e.stock, p_rate_centavos: e.rate_centavos, p_notes: e.notes, p_enabled: !e.enabled });
  if (error) return dbError(error);
  refresh();
  return ok({ enabled: !e.enabled });
}

/** Confirms a payment-review booking's PayMongo payment is really paid before resolving it. */
export async function providerPaymentStatus(paymentId: string): Promise<ActionResult<{ status: string }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const p = await getPayment(paymentId);
  return ok({ status: p.status });
}

/* ---------- Community (A21–A22) ---------- */

export async function postAnnouncement(title: string, body: string): Promise<ActionResult<{ id: number }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { data, error } = await a.sb.rpc('post_announcement', { p_title: title, p_body: body });
  if (error) return dbError(error);
  refresh();
  return ok({ id: Number(data) });
}

export async function setAnnouncementArchived(id: number, archived: boolean): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { error } = await a.sb.rpc('set_announcement_archived', { p_id: id, p_archived: archived });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

export async function updateFeedback(id: number, status: FeedbackStatus, reply: string): Promise<ActionResult<{ emailed: boolean }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { data, error } = await a.sb.rpc('admin_update_feedback', { p_id: id, p_status: status, p_reply: reply });
  if (error) return dbError(error);
  const d = data as { reply_changed: boolean; homeowner_id: number; subject: string };
  let emailed = false;
  if (d.reply_changed) {
    const db = adminClient();
    const [{ data: h }, { data: f }] = await Promise.all([
      db.from('homeowners').select('first_name, email').eq('id', d.homeowner_id).single(),
      db.from('feedback').select('replied_at').eq('id', id).single(),
    ]);
    if (h?.email && f?.replied_at) emailed = (await sendMail(replyMail({ to: h.email, name: h.first_name, feedbackId: id, subject: d.subject, reply: reply.trim(), repliedAt: f.replied_at }))).ok;
  }
  refresh();
  return ok({ emailed });
}

export async function setFeedbackArchived(id: number, archived: boolean): Promise<ActionResult<true>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const { error } = await a.sb.rpc('set_feedback_archived', { p_id: id, p_archived: archived });
  if (error) return dbError(error);
  refresh();
  return ok(true);
}

/* ---------- ⌘K live search (officers only) ---------- */

export interface SearchHit {
  kind: 'homeowner' | 'payment' | 'incident';
  id: number;
  title: string;
  sub: string;
  href: string;
}

export async function searchPalette(query: string): Promise<ActionResult<{ hits: SearchHit[]; more: number }>> {
  const a = await admin();
  if (!a) return FORBIDDEN;
  const q = query.trim();
  if (q.length < 2) return ok({ hits: [], more: 0 });
  const like = `%${q.replace(/[%_,()]/g, ' ')}%`;
  const [hs, ps, fs] = await Promise.all([
    a.sb.from('homeowners').select('id, first_name, last_name, street, house, email', { count: 'exact' }).or(`first_name.ilike.${like},last_name.ilike.${like},email.ilike.${like},house.ilike.${like}`).limit(6),
    a.sb.from('payments').select('id, receipt_no, homeowner_id, amount_centavos', { count: 'exact' }).ilike('receipt_no', like).limit(3),
    a.sb.from('feedback').select('id, ref, subject', { count: 'exact' }).ilike('ref', like).limit(3),
  ]);
  const hits: SearchHit[] = [
    ...(hs.data ?? []).map((h) => ({ kind: 'homeowner' as const, id: h.id, title: `${h.first_name} ${h.last_name}`, sub: `${h.house} ${h.street} St.`, href: `/admin/homeowners/${h.id}` })),
    ...(ps.data ?? []).map((p) => ({ kind: 'payment' as const, id: p.id, title: p.receipt_no ?? '', sub: pesoText(p.amount_centavos), href: `/admin/payments?q=${encodeURIComponent(p.receipt_no ?? '')}` })),
    ...(fs.data ?? []).map((f) => ({ kind: 'incident' as const, id: f.id, title: f.ref ?? '', sub: f.subject, href: `/admin/feedback?id=${f.id}` })),
  ];
  const total = (hs.count ?? 0) + (ps.count ?? 0) + (fs.count ?? 0);
  return ok({ hits: hits.slice(0, 6), more: Math.max(0, total - 6) });
}

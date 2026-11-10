import 'server-only';
import { createHmac } from 'node:crypto';
import { Resend } from 'resend';
import { env } from '@/lib/env';
import { adminClient } from '@/lib/supabase/admin';
import { codeBlock, emailHtml, esc, table } from './layout';

let resend: Resend | null = null;
const client = () => (resend ??= new Resend(env().RESEND_API_KEY));

export const hashAddress = (email: string) => createHmac('sha256', env().AUTH_HASH_PEPPER).update(email.trim().toLowerCase()).digest('hex');

interface Mail {
  kind: string;
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Same key → Resend sends once (24 h window) and email_log keeps one row. */
  idempotencyKey: string;
}

/** Sends through the Resend API and records the outcome. Never throws: email is best-effort. */
export async function sendMail(m: Mail): Promise<{ ok: boolean; error?: string }> {
  const db = adminClient();
  const { data: existing } = await db.from('email_log').select('status').eq('idempotency_key', m.idempotencyKey).maybeSingle();
  if (existing?.status === 'sent') return { ok: true };
  const e = env();
  try {
    const { data, error } = await client().emails.send(
      { from: e.MAIL_FROM, to: [m.to], subject: m.subject, html: m.html, text: m.text, ...(e.MAIL_REPLY_TO ? { replyTo: e.MAIL_REPLY_TO } : {}) },
      // Resend keys are account-wide: environments sharing one account must not collide.
      { idempotencyKey: `${new URL(e.APP_URL).host}/${m.idempotencyKey}` },
    );
    const status = error ? 'failed' : 'sent';
    await db.from('email_log').upsert(
      { kind: m.kind, to_hash: hashAddress(m.to), resend_id: data?.id ?? null, idempotency_key: m.idempotencyKey, status, error: error?.message ?? null },
      { onConflict: 'idempotency_key' },
    );
    if (error) console.error(`[email] ${m.kind} failed: ${error.message}`);
    return error ? { ok: false, error: error.message } : { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[email] ${m.kind} failed: ${message}`);
    await db.from('email_log').upsert({ kind: m.kind, to_hash: hashAddress(m.to), idempotency_key: m.idempotencyKey, status: 'failed', error: message }, { onConflict: 'idempotency_key' });
    return { ok: false, error: message };
  }
}

const app = () => env().APP_URL.replace(/\/$/, '');

/* ---------- E5–E10 (app emails) ---------- */

export const paymentCodeMail = (to: string, code: string, challengeId: number, sendNo: number): Mail => ({
  kind: 'payment_code',
  to,
  subject: 'Your Manuela 4B payment code',
  idempotencyKey: `challenge/${challengeId}/${sendNo}`,
  html: emailHtml({
    preheader: 'Your one-time payment code. It expires in 10 minutes.',
    heading: 'Confirm your payment',
    body: `<p style="margin:0">Use this code to continue to checkout. It expires in <strong>10 minutes</strong> and works for one checkout.</p>${codeBlock(code)}<p style="margin:0">The HOA will never ask for this code by phone or chat.</p>`,
    footnote: "Didn't try to pay? Ignore this email and consider changing your password.",
  }),
  text: `Your Manuela 4B payment code is ${code}. It expires in 10 minutes and works for one checkout. The HOA will never ask for this code by phone or chat.`,
});

export function receiptMail(o: { to: string; name: string; receipt: string; amount: string; description: string; method: string; paidAt: string; href: string }): Mail {
  return {
    kind: 'receipt',
    to: o.to,
    subject: `Receipt ${o.receipt} — ${o.amount}`,
    idempotencyKey: `receipt/${o.receipt}`,
    html: emailHtml({
      preheader: `We received ${o.amount}. Receipt ${o.receipt}.`,
      heading: 'Payment received',
      body: `<p style="margin:0">Thank you, ${esc(o.name)}. Here is your official receipt.</p>${table([
        ['Receipt', esc(o.receipt)],
        ['For', esc(o.description)],
        ['Amount', esc(o.amount)],
        ['Method', esc(o.method)],
        ['Paid on', esc(o.paidAt)],
      ])}`,
      button: { label: 'View in the portal', href: o.href },
    }),
    text: `Payment received. Receipt ${o.receipt}: ${o.amount} for ${o.description} via ${o.method} on ${o.paidAt}. ${o.href}`,
  };
}

export function reminderMail(o: { to: string; name: string; homeownerId: number; months: [string, string][]; total: string; day: string }): Mail {
  return {
    kind: 'reminder',
    to: o.to,
    subject: `Manuela 4B dues reminder — ${o.months.length} unpaid ${o.months.length === 1 ? 'month' : 'months'}`,
    idempotencyKey: `reminder/${o.homeownerId}/${o.day}`,
    html: emailHtml({
      preheader: `You have ${o.total} in open dues.`,
      heading: 'Friendly dues reminder',
      body: `<p style="margin:0">Hi ${esc(o.name)}, our records show these months are still open:</p>${table([...o.months, ['Total', o.total]])}<p style="margin:0">You can pay online with GCash or Maya in the portal. If you already paid, please ignore this message.</p>`,
      button: { label: 'Pay dues', href: `${app()}/dues` },
    }),
    text: `Hi ${o.name}, these months are still open: ${o.months.map(([m, a]) => `${m} ${a}`).join(', ')}. Total ${o.total}. Pay at ${app()}/dues`,
  };
}

export function approvedMail(o: { to: string; name: string; homeownerId: number; firstMonth: string }): Mail {
  return {
    kind: 'approved',
    to: o.to,
    subject: 'Your Manuela 4B account is active',
    idempotencyKey: `approved/${o.homeownerId}`,
    html: emailHtml({
      preheader: 'An officer verified your application.',
      heading: 'Welcome to the portal',
      body: `<p style="margin:0">Hi ${esc(o.name)}, an HOA officer verified your application. Your account is now active.</p><p>Monthly dues start with <strong>${esc(o.firstMonth)}</strong>. You can pay online, reserve the Court or Clubhouse, borrow equipment and send concerns to the HOA.</p>`,
      button: { label: 'Sign in', href: `${app()}/login` },
    }),
    text: `Hi ${o.name}, your Manuela 4B account is active. Dues start with ${o.firstMonth}. Sign in at ${app()}/login`,
  };
}

export function replyMail(o: { to: string; name: string; feedbackId: number; subject: string; reply: string; repliedAt: string }): Mail {
  return {
    kind: 'reply',
    to: o.to,
    subject: `The HOA replied: ${o.subject}`,
    idempotencyKey: `reply/${o.feedbackId}/${o.repliedAt}`,
    html: emailHtml({
      preheader: o.reply.slice(0, 90),
      heading: 'The HOA replied',
      body: `<p style="margin:0">Hi ${esc(o.name)}, an officer replied to <strong>${esc(o.subject)}</strong>:</p><blockquote style="margin:14px 0;padding:10px 14px;border-left:3px solid #0f6b5a;background:#faf9f6;white-space:pre-wrap">${esc(o.reply.slice(0, 1200))}</blockquote>`,
      button: { label: 'Open in the portal', href: `${app()}/feedback?id=${o.feedbackId}` },
    }),
    text: `The HOA replied to "${o.subject}": ${o.reply.slice(0, 1200)} — ${app()}/feedback?id=${o.feedbackId}`,
  };
}

export function refundMail(o: { to: string; name: string; bookingId: number; ref: string; amount: string }): Mail {
  return {
    kind: 'refund_due',
    to: o.to,
    subject: `Refund in progress for ${o.ref}`,
    idempotencyKey: `refund/${o.bookingId}`,
    html: emailHtml({
      preheader: `${o.amount} will be refunded for ${o.ref}.`,
      heading: 'Refund in progress',
      body: `<p style="margin:0">Hi ${esc(o.name)}, booking <strong>${esc(o.ref)}</strong> was cancelled. A refund of <strong>${esc(o.amount)}</strong> will be issued by the treasurer through PayMongo.</p>`,
      button: { label: 'View booking', href: `${app()}/equipment` },
    }),
    text: `Booking ${o.ref} was cancelled. A refund of ${o.amount} will be issued by the treasurer through PayMongo.`,
  };
}

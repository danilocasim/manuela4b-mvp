/**
 * Resend smoke test (todo P2.5): sends one test email twice with the same idempotency key.
 * Resend must accept both calls but deliver once (both calls return the same email id).
 *
 *   RESEND_API_KEY=… [MAIL_FROM="Manuela 4B HOA <…>"] [MAIL_TO=delivered@resend.dev] bun scripts/mail-smoke.ts
 */
import { randomUUID } from 'node:crypto';
import { Resend } from 'resend';

const key = process.env.RESEND_API_KEY;
if (!key) throw new Error('Set RESEND_API_KEY');
const resend = new Resend(key);
const from = process.env.MAIL_FROM ?? 'Manuela 4B HOA <onboarding@resend.dev>';
const to = process.env.MAIL_TO ?? 'delivered@resend.dev';
const idempotencyKey = `mail-smoke/${randomUUID()}`;
const email = { from, to: [to], subject: 'Manuela 4B mail smoke test', text: `Idempotency check ${idempotencyKey}` };

const first = await resend.emails.send(email, { idempotencyKey });
const second = await resend.emails.send(email, { idempotencyKey });
if (first.error || second.error) throw new Error(`Resend error: ${first.error?.message ?? second.error?.message}`);
console.log(`first:  ${first.data?.id}`);
console.log(`second: ${second.data?.id}`);
if (first.data?.id !== second.data?.id) throw new Error('Idempotency failed: two different emails were created');
console.log('OK: one email for two sends');

# Resend setup and email catalogue

These steps cover todo Phase 2, and the templates are used in Phases 5, 7 and 9. Resend sends **two kinds** of mail:

| Path | Sent by | Used for |
| --- | --- | --- |
| **SMTP** `smtp.resend.com` | Supabase Auth (GoTrue) | Signup confirmation, password reset code, invite, email change |
| **HTTP API** (`resend` SDK) | `web` server code | Payment code, receipts, reminders, application approved, feedback reply |

---

## 1. Onboarding (owner)

1. Go to <https://resend.com/onboarding> and sign up with the **HOA mailbox** (for example `admin@<domain>`), not a personal account.
2. Turn on 2FA for the account.
3. **Settings → Team:** invite the developer as a member.
4. Skip the onboarding test send to `delivered@resend.dev` if you like; production sending needs a verified domain anyway (§2).

## 2. Sending domain (developer + whoever controls DNS)

1. **Domains → Add Domain** → `mail.<domain>`. Choose the region closest to the Philippines that Resend offers.
2. Resend shows the records to publish. Add them **exactly** as shown (names relative to the zone):

   | Purpose | Type | Name (as Resend shows it) |
   | --- | --- | --- |
   | DKIM | TXT | `resend._domainkey.mail` |
   | Bounce / SPF | MX | `send.mail` |
   | SPF | TXT | `send.mail` |

3. Add DMARC on the root domain if it doesn't exist: `_dmarc` TXT `v=DMARC1; p=none; rua=mailto:<owner-mailbox>`.
4. Click **Verify DNS Records**. Propagation can take minutes to hours.
5. Check:

   ```sh
   dig +short TXT resend._domainkey.mail.<domain>
   dig +short MX  send.mail.<domain>
   dig +short TXT send.mail.<domain>
   dig +short TXT _dmarc.<domain>
   ```

   **Done when** the Resend domain status is **Verified**.
6. Optional hardening: turn off click tracking and open tracking for this domain. Transactional mail doesn't need them, and rewritten links look suspicious to residents.

## 3. API keys

Create four keys under **API Keys → Create**, each with *Sending access* and domain `mail.<domain>`:

| Key name | Pasted into |
| --- | --- |
| `supabase-auth-smtp-staging` | Coolify → Supabase (staging) → `SMTP_PASS` |
| `web-app-staging` | Coolify → web (staging) → `RESEND_API_KEY` |
| `supabase-auth-smtp-production` | Coolify → Supabase (production) → `SMTP_PASS` |
| `web-app-production` | Coolify → web (production) → `RESEND_API_KEY` |

- A key is shown **once**. Paste it straight into Coolify; don't save it in notes, files or chat.
- Separate keys mean one leak can be revoked without breaking the other path.

## 4. Supabase Auth over SMTP

On each Supabase service, set the variables in [environments.md §4](./environments.md#4-supabase-service-coolify-service-supabase-template):

```
SMTP_HOST=smtp.resend.com
SMTP_PORT=587   # STARTTLS; outbound 465 is blocked on the Coolify host
SMTP_USER=resend
SMTP_PASS=<supabase-auth-smtp-<env> key>
SMTP_ADMIN_EMAIL=no-reply@mail.<domain>
SMTP_SENDER_NAME=Manuela 4B HOA
GOTRUE_SMTP_MAX_FREQUENCY=60s
```

Redeploy the service, then test:

```sh
curl -s -X POST "https://api-staging.<domain>/auth/v1/recover" \
  -H "apikey: $ANON" -H "Content-Type: application/json" \
  -d '{"email":"<test-inbox>"}'
```

**Done when:**
- the email arrives from `Manuela 4B HOA <no-reply@mail.<domain>>`;
- Resend → **Logs** shows *Delivered*;
- the raw headers show `spf=pass`, `dkim=pass` and `dmarc=pass`.

If nothing arrives, check the Auth container logs (`GOTRUE_SMTP_LOGGING_ENABLED=true` temporarily) and Resend → Logs.

## 5. App sending from `web`

- **Client:** a single module, `web/lib/mail/resend.ts` (`import 'server-only'`), creates `new Resend(env.RESEND_API_KEY)`.
- **Sending:** always through `sendEmail({ kind, to, subject, react, idempotencyKey })`, which:
  1. passes `idempotencyKey` to `resend.emails.send(…, { idempotencyKey })`;
  2. writes an `email_log` row with `kind`, the hashed recipient, the Resend id, the status and the key;
  3. never throws into the business transaction. On failure it logs `email.failed` and returns `{ ok: false }` so the UI can offer "Retry".
- **Templates:** live in `web/emails/*.tsx` (React Email) and reuse the prototype palette: brand `#0F6B5A`, ink `#12201B`, canvas `#F4F3EE`. Body text is at least 16 px, and every email has a plain-text alternative.
- **Test addresses** for staging automation, which never reach real inboxes: `delivered@resend.dev`, `bounced@resend.dev`, `complained@resend.dev`.

## 6. Email catalogue

| # | Email | Path | Trigger | Subject | Must contain | Idempotency key |
| --- | --- | --- | --- | --- | --- | --- |
| E1 | Confirm email | SMTP (GoTrue `confirmation`) | Resident applies (C02) | Confirm your Manuela 4B email | Button → `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`; expires in 10 min; "didn't apply? ignore" | — (GoTrue) |
| E2 | Reset code | SMTP (GoTrue `recovery`) | Forgot password (C04) | Your Manuela 4B reset code | `{{ .Token }}` in large tabular digits; 10 min expiry; never share | — |
| E3 | Invite / set password | SMTP (GoTrue `invite`) | Legacy import (P11.5) | Set your Manuela 4B password | Button → `/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/settings/set-password` | — |
| E4 | Email change | SMTP (GoTrue `email_change`) | Profile email edit (C07) | Confirm your new email | Confirm link; warning if not requested | — |
| E5 | Payment code | API | Step-up before checkout (C13) | Your payment code: ●●●●●● | 6-digit code, 10 min, single checkout; "HOA never asks for this code" | `challenge/<challenge_id>/<send_no>` |
| E6 | Official receipt | API | Settlement (dues or facility) | Receipt PM-XXXXXXXX — ₱250.00 | Receipt fields as in the prototype dialog; link to `/dues` | `receipt/<receipt_no>` |
| E7 | Dues reminder | API | Officer sends (A16) | Manuela 4B dues reminder — 2 unpaid months | Open months with amounts, total, link to `/dues` | `reminder/<homeowner_id>/<yyyy-mm-dd>` |
| E8 | Application verified | API | Officer approves (A06) | Your Manuela 4B account is active | First dues month, sign-in link | `approved/<homeowner_id>` |
| E9 | HOA replied | API | Officer saves a reply (A22) | The HOA replied: <subject> | Reply excerpt, link to `/feedback?id=` | `reply/<feedback_id>/<replied_at>` |
| E10 | Equipment refund due | API (optional) | Paid booking cancelled (A20) | Refund in progress for EQ-YYYY-NNNN | Amount, "issued by the treasurer" | `refund/<booking_id>` |

The GoTrue HTML templates (E1–E4) are served by `web` at `/email-templates/<name>.html` (D12). They are plain HTML with Go template variables, have **no** external images, and keep their CSS inline.

## 7. Operations

- **Limits:** check the current Resend plan's daily and monthly sending limits before the legacy invites (P11.5). Send invites in batches of at most 50 per hour, and raise `GOTRUE_RATE_LIMIT_EMAIL_SENT` only for that window.
- **Bounces and complaints:** review Resend → Logs weekly during hypercare. A Resend webhook (`email.bounced`, `email.complained` → `/api/webhooks/resend`) is post-MVP.
- **Rotation:** see [runbooks.md § Rotate keys](./runbooks.md#rotate-keys).

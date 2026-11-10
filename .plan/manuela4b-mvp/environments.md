# Environments, DNS and configuration

This is the single list of every hostname, DNS record and environment variable. **It holds names only, never values.** Values live in Coolify (per environment) and in the provider dashboards.

## 1. Environments

| | Local | Staging | Production |
| --- | --- | --- | --- |
| Purpose | Development | Integration, demos, rehearsals | Residents and officers |
| Where | Developer machine: `supabase start` + `pnpm dev` | Coolify project `Manuela 4B` → env `staging` | Coolify project `Manuela 4B` → env `production` |
| App URL | `http://localhost:3000` | `https://staging.<domain>` | `https://app.<domain>` |
| Supabase URL | `http://127.0.0.1:54321` | `https://api-staging.<domain>` | `https://api.<domain>` |
| Email | Mailpit (local Supabase inbox) | Resend, keys `*-staging` | Resend, keys `*-production` |
| PayMongo | Test keys | Test keys only | Live keys |
| Data | `supabase/seed.sql` | Seed, then the legacy import rehearsals | Legacy import at cutover |
| Deploys | — | Auto from `main` | Manual, from a release tag |

## 2. Hostnames and DNS

| Record | Type | Value | Owner | Notes |
| --- | --- | --- | --- | --- |
| `app.<domain>` | A (+AAAA) | Coolify server IP | Owner/Dev | TLS by the Coolify proxy (Let's Encrypt). |
| `api.<domain>` | A (+AAAA) | Coolify server IP | Owner/Dev | Supabase Kong + Studio (basic auth). |
| `staging.<domain>` | A | Coolify server IP | Dev | |
| `api-staging.<domain>` | A | Coolify server IP | Dev | |
| `resend._domainkey.mail.<domain>` | TXT | DKIM value from Resend | Dev | Copy exactly from the Resend dashboard. |
| `send.mail.<domain>` | MX | Value from Resend (priority as shown) | Dev | Return path / bounces. |
| `send.mail.<domain>` | TXT | SPF value from Resend | Dev | |
| `_dmarc.<domain>` | TXT | `v=DMARC1; p=none; rua=mailto:<owner-mailbox>` | Owner | Raise to `p=quarantine` after 30 clean days. |

If the domain already has SPF or DMARC records for another mail provider, **merge** instead of adding a second record. A domain must have only one SPF TXT and one DMARC TXT per name.

## 3. `web` application (Coolify Application)

`lib/env.ts` validates everything at boot. "Build" means available during `docker build`; "Runtime" means available in the running container.

| Variable | Build | Runtime | Secret | Source | Example / format |
| --- | :---: | :---: | :---: | --- | --- |
| `NEXT_PUBLIC_APP_URL` | ✓ | ✓ | | — | `https://app.<domain>` |
| `NEXT_PUBLIC_SUPABASE_URL` | ✓ | ✓ | | Supabase Kong domain | `https://api.<domain>` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✓ | ✓ | | Supabase service → `SERVICE_SUPABASEANON_KEY` | JWT (role `anon`) |
| `SUPABASE_SERVICE_ROLE_KEY` | | ✓ | ✓ | Supabase service → `SERVICE_SUPABASESERVICE_KEY` | JWT (role `service_role`) |
| `RESEND_API_KEY` | | ✓ | ✓ | Resend key `web-app-<env>` | `re_…` |
| `MAIL_FROM` | | ✓ | | — | `Manuela 4B HOA <no-reply@mail.<domain>>` |
| `MAIL_REPLY_TO` | | ✓ | | — | HOA office mailbox |
| `PAYMONGO_SECRET_KEY` | | ✓ | ✓ | PayMongo dashboard | `sk_test_…` / `sk_live_…` |
| `PAYMONGO_WEBHOOK_SECRET` | | ✓ | ✓ | PayMongo webhook endpoint | `whsk_…` |
| `PAYMONGO_API_BASE` | | ✓ | | Decision O7 | `https://api.paymongo.com/v1` or `/v2` |
| `PAYMONGO_MODE` | | ✓ | | — | `test` / `live` (must match the key prefix; boot fails otherwise) |
| `PAYMENT_OTP_PEPPER` | | ✓ | ✓ | Generated (`openssl rand -base64 48`) | HMAC key for step-up codes |
| `CRON_SECRET` | | ✓ | ✓ | Generated (`openssl rand -hex 32`) | Bearer for `/api/jobs/*` |
| `LOG_HASH_SALT` | | ✓ | ✓ | Generated | Salt for hashing emails and phones in logs |
| `APP_TIMEZONE` | | ✓ | | — | `Asia/Manila` |
| `APP_FIXED_NOW` | | (tests only) | | — | Must be **unset** in staging and production; boot fails if it is set there. |

Rules:
- Only `NEXT_PUBLIC_*` may be available at build time. Secrets are **runtime only** (Coolify "Not available during build").
- Mark secrets as "shown once" or locked in Coolify where the option exists.
- Rotate them per [runbooks.md § Rotate keys](./runbooks.md#rotate-keys).

## 4. Supabase service (Coolify Service, `supabase` template)

The names below are what the plan relies on. After creating the service, **check them against the service's Environment Variables tab**. If a `GOTRUE_*` key isn't present, add it under the `supabase-auth` component with **Edit Compose File**, then redeploy.

| Variable | Value | Why |
| --- | --- | --- |
| `SERVICE_URL_SUPABASEKONG` / Kong domain | `https://api[-staging].<domain>` | Public API base. |
| `SERVICE_PASSWORD_JWT` | generated (keep it) | Signs the anon and service keys. Rotating it invalidates both keys and every session. |
| `SERVICE_SUPABASEANON_KEY` / `SERVICE_SUPABASESERVICE_KEY` | generated | Copied into the `web` variables (§3). |
| Studio basic-auth user/password (`SERVICE_USER_*` / `SERVICE_PASSWORD_*` used by the dashboard) | generated, at least 32 characters | Protects Studio. |
| `SITE_URL` (`GOTRUE_SITE_URL`) | `https://app[-staging].<domain>` | Email links and `{{ .SiteURL }}`. |
| `ADDITIONAL_REDIRECT_URLS` (`GOTRUE_URI_ALLOW_LIST`) | `https://app.<domain>/**`, `https://staging.<domain>/**`, `http://localhost:3000/**` (local only) | Redirect allow list. |
| `DISABLE_SIGNUP` | `false` | Residents apply themselves. |
| `ENABLE_EMAIL_SIGNUP` | `true` | |
| `ENABLE_EMAIL_AUTOCONFIRM` (`GOTRUE_MAILER_AUTOCONFIRM`) | `false` | Email ownership must be proven. |
| `ENABLE_PHONE_SIGNUP` | `false` | No SMS. |
| `JWT_EXPIRY` | `3600` | One-hour access tokens. |
| `SMTP_HOST` | `smtp.resend.com` | |
| `SMTP_PORT` | `587` | STARTTLS. Outbound 465 is blocked on the Coolify host. |
| `SMTP_USER` | `resend` | |
| `SMTP_PASS` | Resend key `supabase-auth-smtp-<env>` | Secret. |
| `SMTP_ADMIN_EMAIL` | `no-reply@mail.<domain>` | From address. |
| `SMTP_SENDER_NAME` | `Manuela 4B HOA` | From name. |
| `GOTRUE_SMTP_MAX_FREQUENCY` | `60s` | At most one email per address per minute. |
| `GOTRUE_MAILER_OTP_LENGTH` | `6` | 6-digit recovery code. |
| `GOTRUE_MAILER_OTP_EXP` | `600` | 10 minutes (it also limits signup links; `/application` offers resend). |
| `GOTRUE_MAILER_TEMPLATES_CONFIRMATION` | `https://app[-staging].<domain>/email-templates/confirmation.html` | Branded template (D12). |
| `GOTRUE_MAILER_TEMPLATES_RECOVERY` | `…/email-templates/recovery.html` | |
| `GOTRUE_MAILER_TEMPLATES_INVITE` | `…/email-templates/invite.html` | Legacy account invites (D13). |
| `GOTRUE_MAILER_TEMPLATES_EMAIL_CHANGE` | `…/email-templates/email_change.html` | |
| `GOTRUE_MAILER_SUBJECTS_CONFIRMATION` | `Confirm your Manuela 4B email` | |
| `GOTRUE_MAILER_SUBJECTS_RECOVERY` | `Your Manuela 4B reset code` | |
| `GOTRUE_MAILER_SUBJECTS_INVITE` | `Set your Manuela 4B password` | |
| `GOTRUE_MAILER_SUBJECTS_EMAIL_CHANGE` | `Confirm your new email` | |
| `GOTRUE_RATE_LIMIT_EMAIL_SENT` | `30` (per hour, instance-wide) | Abuse ceiling; raise temporarily during legacy invites. |
| `GOTRUE_PASSWORD_MIN_LENGTH` | `8` | Same as the prototype rule. |

Postgres stays private (no public port). Reach it only via [coolify-setup.md § DB tunnel](./coolify-setup.md#db-tunnel).

## 5. Supabase CLI (developer machine / CI)

| Variable | Use |
| --- | --- |
| `SUPABASE_DB_URL_STAGING` | `postgresql://postgres:<pw>@localhost:54322/postgres` through the SSH tunnel, for `supabase db push` and `supabase migration list` |
| `SUPABASE_DB_URL_PRODUCTION` | Same, for production (release step only) |

These live in the developer's password manager or a CI secret, never in the repo.

## 6. Coolify scheduled tasks (on `web`)

| Name | Cron (server timezone) | Command | Timeout |
| --- | --- | --- | --- |
| `reconcile-payments` | `*/10 * * * *` | `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/jobs/reconcile-payments` | 120 s |
| `expire-holds` | `*/15 * * * *` | `… /api/jobs/expire-holds` | 120 s |
| `backup-freshness` | `0 7 * * *` | `… /api/jobs/backup-freshness` | 60 s |

The `web` image must include `curl` (or use `wget -qO-`). Set the server timezone to `Asia/Manila`, or convert the crons.

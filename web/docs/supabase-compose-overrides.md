# Supabase service: compose and environment overrides

The Coolify Supabase template (service `manuela4b-supabase-staging`) was changed in two places. Re-check both after any template update, then run the checks at the end (risk R7).

## 1. Lines added to the `supabase-auth` environment (Edit Compose File)

The template doesn't pass these GoTrue settings through, so they were added to the `supabase-auth` service's `environment:` list. Each one reads a Coolify variable of the same short name:

| GoTrue key | Coolify variable | Staging value |
| --- | --- | --- |
| `GOTRUE_MAILER_OTP_LENGTH` | `MAILER_OTP_LENGTH` | `6` |
| `GOTRUE_MAILER_OTP_EXP` | `MAILER_OTP_EXP` | `600` (seconds) |
| `GOTRUE_SMTP_MAX_FREQUENCY` | `SMTP_MAX_FREQUENCY` | `60s` |
| `GOTRUE_RATE_LIMIT_EMAIL_SENT` | `RATE_LIMIT_EMAIL_SENT` | `30` (emails per hour, project-wide) |
| `GOTRUE_PASSWORD_MIN_LENGTH` | `PASSWORD_MIN_LENGTH` | `8` |

## 2. Environment variables set on the service

| Variable | Value |
| --- | --- |
| `GOTRUE_SITE_URL` | the `web` URL, e.g. `https://manuela4b.46.225.143.160.sslip.io` |
| `ADDITIONAL_REDIRECT_URLS` | `<web URL>/**` |
| `ENABLE_EMAIL_AUTOCONFIRM` | `false` in production. **Staging: `true`** until a sending domain is verified (D24); set it back to `false` and restart the service afterwards. |
| `ENABLE_PHONE_SIGNUP`, `ENABLE_PHONE_AUTOCONFIRM` | `false` |
| `DISABLE_SIGNUP` | `false` (residents apply themselves) |
| `JWT_EXPIRY` | template default (`3600`) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` | `smtp.resend.com` / `587` / `resend`. Outbound port 465 is blocked on the host. |
| `SMTP_PASS` | the Resend `supabase-auth-smtp-<env>` key (Coolify only) |
| `SMTP_ADMIN_EMAIL`, `SMTP_SENDER_NAME` | the sender address (`onboarding@resend.dev` until the domain is verified); `Manuela 4B HOA` |
| `MAILER_TEMPLATES_{CONFIRMATION,RECOVERY,EMAIL_CHANGE,INVITE,MAGIC_LINK}` | `<web URL>/email-templates/<name>.html` (served by `app/email-templates/[file]`) |
| `MAILER_SUBJECTS_*` | the subjects in `lib/email/auth-templates.ts` |

Regenerate the template files with `pnpm email:templates` after editing `lib/email/auth-templates.ts`; `web` serves them, so a deploy publishes them.

## Checks after a template update or redeploy

1. `curl -s -H "apikey: $ANON" <Kong URL>/auth/v1/settings` shows `"mailer_autoconfirm":false` and `"phone":false`.
2. Request a password reset for a `delivered+…@resend.dev` address: Resend → Emails shows the branded subject, the branded layout and a 6-digit code.
3. A second request within 60 s returns 429.

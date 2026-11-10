# Runbooks

Operating procedures for the Coolify stack. They match the staging build; production uses the same steps with production values (P12.1). Each runbook lists **when** to use it, the **steps**, and **how you know it worked**. Never paste secret values into tickets or chat while following them.

Commands that need the service role read two variables from your shell, copied from Coolify for that environment: `SUPABASE_URL` (the Kong URL, e.g. `https://api-manuela4b.46.225.143.160.sslip.io` on staging) and `SUPABASE_SERVICE_ROLE_KEY` (Supabase service → environment `SERVICE_SUPABASESERVICE_KEY`). They run from a laptop over HTTPS; no SSH or database port is needed.

---

## Deploy `web`

**When:** releasing a new version.

1. **Staging:** merge to `main`. Coolify auto-deploys. Wait for the deployment to go green and the health check to pass.
2. Run the staging smoke test by hand: sign in as an officer and as a resident, open the dashboard and dues.
3. **Production:** tag the release (`vYYYY.MM.DD-N`) → Coolify → `web` (production) → **Deploy** → choose the tag.
4. If the release has migrations: apply them to production **before** deploying (see [Apply migrations](#apply-migrations)). Migrations must be backward compatible with the running version.
5. A scheduled task that fires during the container swap can fail with "More than one container exists". Both jobs are catch-up jobs, so the next run (10 or 15 minutes later) covers it; check that it succeeded.

**Worked when:** the deployment is green, `/api/health` returns 200, and the smoke tests pass on production.

## Roll back a `web` deploy

**When:** a release breaks production and the migrations were backward compatible.

1. Coolify → `web` (production) → **Deployments** / **Rollback** → choose the last good image → **Rollback**.
2. Leave the database alone (fix forward). If a migration has to be undone, write a new forward migration.

**Worked when:** the health check is green, and the regression is gone in the smoke test.

## Apply migrations

1. `SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm --dir web db:apply --dry` lists every migration: `=` applied, `~` pending. Confirm only the expected ones are pending.
2. Production only: run **Backup now** on the Supabase DB in Coolify and wait for success.
3. Run it again without `--dry`. Each pending file runs through postgres-meta and is recorded in `supabase_migrations.schema_migrations`.
4. Regenerate the types locally (`pnpm db:types`) if the migration is new, and commit them with the code.

**Worked when:** a second `--dry` run lists every file with `=`, and the app pages that use the change load.

## Restore the database from backup

**When:** data loss or corruption. Also every quarter as a drill, into **staging only**.

1. Decide the target: the **staging** Supabase (drill or inspection), or production (incident; owner approval required).
2. Get the backup file: Coolify → Supabase service → `supabase-db` → Backups (or the S3 bucket once O8 is set up).
3. Stop `web` for that environment (Coolify → Stop), so nothing writes during the restore.
4. Coolify → Supabase service → `supabase-db` → **Import backup**, and choose the file. The dump includes the `auth` and `storage` schemas.
5. Restore the Storage files volume from its volume backup when files were affected.
6. Start `web`. Run the reconciliation SQL ([legacy-migration.md §5](./legacy-migration.md#5-reconciliation-p113-and-the-cutover)) for money totals.
7. Production only: re-fetch every PayMongo payment since the backup time (run `reconcile-payments` with a wider window) so no paid money is lost.

**Worked when:** sign-in works, the totals match the pre-incident report or the PayMongo export, and the restore time is recorded in this runbook.

<a id="rotate-keys"></a>

## Rotate keys

Rotate one secret at a time; each has its own blast radius.

| Secret | Steps | Effect |
| --- | --- | --- |
| Resend `web-app-<env>` | Create the new key in Resend → update `RESEND_API_KEY` in Coolify → redeploy `web` → revoke the old key | App emails pause only during the redeploy |
| Resend `supabase-auth-smtp-<env>` | Create the new key → update `SMTP_PASS` on the Supabase service → redeploy the Auth component → revoke the old key | Auth emails pause briefly |
| PayMongo secret key | Generate a new key in PayMongo → update `PAYMONGO_SECRET_KEY` → redeploy → revoke the old key | Checkouts fail during the swap; schedule it off-peak |
| PayMongo webhook secret | Create a new webhook endpoint (new secret) → update `PAYMONGO_WEBHOOK_SECRET` → redeploy → disable the old endpoint after 24 h | Events signed with the old secret are rejected; the reconciler covers the gap |
| `PAYMENT_OTP_PEPPER` | Update → redeploy | Codes that are still open become invalid; users request a new code |
| `CRON_SECRET` | Update → redeploy (the scheduled task commands read the env var) | None |
| Supabase `SERVICE_PASSWORD_JWT` | **Last resort.** Change it → Coolify regenerates the anon and service keys → update both in `web` → redeploy both | Every user is signed out; plan a window |
| Studio basic-auth password | Update in Coolify → redeploy Kong | Studio only |

**Worked when:** a probe with the old secret fails, and the matching function (sending email, checkout, a job run) works with the new one.

## Replay or recover a missed webhook

**When:** PayMongo shows a paid payment with no receipt in the app.

1. Look in `webhook_events` for the event id. If it has an `error`, fix the cause first.
2. Find the attempt (`payment_attempts.checkout_id` = the PayMongo checkout session id), then re-fetch it from PayMongo and settle it. This is idempotent and works for `created`, `expired` and `failed` attempts:
   `curl -X POST -H "Authorization: Bearer $CRON_SECRET" "https://<web host>/api/jobs/reconcile-payments?attempt=<id>"`
   It returns the outcome: `paid` (dues), `approved` / `conflict` / `rejected_paid` (facility), `confirmed` / `payment_review` (equipment), `review`, `already_settled`, `pending` or `expired`.
3. For equipment bookings an officer can also press **Refresh payment** in Facilities & equipment. Legacy checkout sessions with no attempt are handled by the P11 import scripts.

**Worked when:** the receipt exists, the resident's balance is updated, and exactly one E6 email was sent.

## Equipment refund

1. The officer refunds in the PayMongo dashboard (full or partial).
2. App → Facilities & equipment → booking → **Refresh payment**.
3. Check that `finance` reads `refunded` or `partially_refunded` and the amount matches.
4. If the items were never returned, the stock stays held until **Record return**.

## Add an officer

1. `SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… bun scripts/create-admin.ts --email <hoa-officer@…> --name "<Full Name>" --title "<Title>" --invite` (from `web/`).
2. The officer receives E3, "Set your password".
3. They sign in at `/admin/login`.

**Worked when:** they reach `/admin`, and `profiles.role = 'admin'`.

## Revoke access

| Who | Steps |
| --- | --- |
| A resident who moved out | Admin UI → profile → Set inactive (bans the Auth user) → archive if the household is gone |
| An officer leaving the HOA | `scripts/create-admin.ts --revoke --email …` (sets the role to resident with no homeowner and bans the user). Rotate any shared credentials they knew (Studio basic auth, Coolify access) |
| A compromised account | Ban the user (admin API) → reset the password → review `activity_log` for the account → rotate secrets if it was an officer |

## A backup failed or is missing

1. Coolify's missing-backup notification arrives (set on the backup schedule, P1.7), or the newest backup in Coolify is older than 36 h.
2. Coolify → Supabase DB → Backups → **Backup now**, then read the execution log.
3. Common causes: S3 credentials expired, bucket policy changed, disk full on the server. Fix the cause, then run the backup again.

**Worked when:** a new object is in S3, and `pg_restore --list` works on it.

## Email isn't arriving

1. Resend → Logs: is the message there?
   - **No** → app side. For the Auth path, check the GoTrue logs (`GOTRUE_SMTP_LOGGING_ENABLED=true` temporarily); for the app path, check `email_log` and the `web` logs (`email.failed`).
   - **Yes, Bounced or Complained** → check the recipient address; for complaints, stop sending to that address.
   - **Yes, Delivered** → the recipient's spam folder. Check SPF, DKIM and DMARC pass in the headers.
2. Check the domain is still **Verified** in Resend (DNS changes can break it).

## Supabase is down

1. Coolify → Supabase service: which component is unhealthy? Read its logs.
2. Restart that component, not the whole stack, unless several are failing.
3. While it's down, `web` shows its error states. Payments made meanwhile settle afterwards through webhook retries and the reconciler.
4. If Postgres won't start, use [Restore the database from backup](#restore-the-database-from-backup).

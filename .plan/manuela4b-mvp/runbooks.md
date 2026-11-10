# Runbooks

These are draft operating procedures, to be finished and rehearsed in P12.6–P12.7. Each runbook lists **when** to use it, the **steps**, and **how you know it worked**. Never paste secret values into tickets or chat while following them.

---

## Deploy `web`

**When:** releasing a new version.

1. **Staging:** merge to `main`. Coolify auto-deploys. Wait for the deployment to go green and the health check to pass.
2. Run the staging smoke tests (Playwright smoke suite, or by hand: sign in as an officer and as a resident, open the dashboard and dues).
3. **Production:** tag the release (`vYYYY.MM.DD-N`) → Coolify → `web` (production) → **Deploy** → choose the tag.
4. If the release has migrations: apply them to production **before** deploying (see [Apply migrations](#apply-migrations)). Migrations must be backward compatible with the running version.

**Worked when:** the deployment is green, `/api/health` returns 200, and the smoke tests pass on production.

## Roll back a `web` deploy

**When:** a release breaks production and the migrations were backward compatible.

1. Coolify → `web` (production) → **Deployments** / **Rollback** → choose the last good image → **Rollback**.
2. Leave the database alone (fix forward). If a migration has to be undone, write a new forward migration.

**Worked when:** the health check is green, and the regression is gone in the smoke test.

## Apply migrations

1. Open the DB tunnel ([coolify-setup.md](./coolify-setup.md#db-tunnel)).
2. `supabase migration list --db-url "$SUPABASE_DB_URL_<ENV>"` and confirm only the expected pending ones are listed.
3. Production only: run **Backup now** on the Supabase DB in Coolify and wait for success.
4. `supabase db push --db-url "$SUPABASE_DB_URL_<ENV>"`.
5. Close the tunnel.

**Worked when:** `migration list` shows everything applied, and the pgTAP read-only checks pass against the environment.

## Restore the database from backup

**When:** data loss or corruption. Also every quarter as a drill, into **staging only**.

1. Decide the target: the **staging** Supabase (drill or inspection), or production (incident; owner approval required).
2. Download the chosen backup from S3 (Coolify → Supabase DB → Backups, or straight from the bucket).
3. Stop `web` for that environment (Coolify → Stop), so nothing writes during the restore.
4. Through the tunnel: `pg_restore --clean --if-exists --no-owner -d "$DB_URL" <file>` (or `psql` for plain dumps). Include the `auth` and `storage` schemas.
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
2. Run **Run now** on the `reconcile-payments` scheduled task. It re-fetches every open attempt.
3. If the attempt was already `expired`: in the admin UI, open the payment's attempt → **Refresh payment** (it re-fetches from PayMongo and settles idempotently). If there is no attempt (a legacy session), import it with `scripts/import-legacy/delta-payments.ts`.

**Worked when:** the receipt exists, the resident's balance is updated, and exactly one E6 email was sent.

## Equipment refund

1. The officer refunds in the PayMongo dashboard (full or partial).
2. App → Facilities & equipment → booking → **Refresh payment**.
3. Check that `finance` reads `refunded` or `partially_refunded` and the amount matches.
4. If the items were never returned, the stock stays held until **Record return**.

## Add an officer

1. `pnpm tsx scripts/create-admin.ts --email <hoa-officer@…> --name "<Full Name>" --env <env>`. It runs with the service role, through the tunnel or inside the `web` container via Coolify **Terminal**.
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

1. The Coolify alert arrives, or `backup-freshness` reports more than 36 h.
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

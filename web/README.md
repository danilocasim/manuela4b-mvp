# Manuela 4B — web

The HOA portal: Next.js 16 (App Router) on self-hosted Supabase, PayMongo (GCash / Maya) and Resend.
The look and behaviour come from [`../prototype`](../prototype) (frozen reference, feature map in its README).
The delivery plan, data model and runbooks live in [`../.plan/manuela4b-mvp`](../.plan/manuela4b-mvp).

## How it fits together

```mermaid
flowchart LR
  B[Browser] -->|pages, Server Actions| W[web · Next.js<br/>Coolify app]
  W -->|user JWT, RLS| K[Kong → PostgREST / GoTrue / Storage<br/>Supabase · Coolify service]
  W -->|service role, after checks| K
  W -->|checkout, re-fetch| P[PayMongo]
  P -->|signed webhook| W
  W -->|app emails| R[Resend API]
  K -->|auth emails, SMTP| R
  C[Coolify scheduled tasks] -->|CRON_SECRET| W
```

- **Reads:** the admin and resident layouts load a role-scoped snapshot (`lib/data/snapshot.ts`) with the
  user's session; RLS decides which rows reach the browser. Pages are the prototype's client components and
  read it with `useData()`.
- **Writes:** Server Actions in `lib/actions/*` call `security definer` Postgres functions
  (`supabase/migrations/*_functions.sql`) that check the caller and lock rows, then `refresh()`.
- **Money:** integer centavos in the database; the browser only displays pesos. Checkout amounts always come from the DB.
- **Clock:** Asia/Manila. `TODAY`/`NOW`/`CUR` (`lib/dates.ts`) follow the server's request time.

## Local development

Requirements: Node 22+, pnpm 9, Docker, Supabase CLI, Bun (for scripts).

```sh
pnpm install
supabase start -x vector,logflare,edge-runtime,realtime,supavisor,imgproxy,studio   # ports 564xx (see supabase/config.toml)
supabase db reset          # fresh local stack only: migrations + demo fixtures
pnpm dev -p 3100           # with the variables below in your shell or an untracked .env.local
```

Mail from the local Auth server lands in Mailpit (`http://127.0.0.1:56424`). Regenerate the Auth templates
after editing `lib/email/auth-templates.ts` with `pnpm email:templates`.

### Environment variables (`lib/env.ts` validates them at boot)

| Variable | Build | Notes |
| --- | :-: | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | ✓ | Kong URL and anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | | server only |
| `APP_URL` | | public URL of this app (PayMongo return URLs, email links) |
| `RESEND_API_KEY`, `MAIL_FROM`, `MAIL_REPLY_TO`? | | `MAIL_FROM` = `Manuela 4B HOA <…>` |
| `PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET`, `PAYMONGO_MODE`, `PAYMONGO_API_BASE` | | mode must match the key prefix |
| `PAYMENT_OTP_PEPPER`, `AUTH_HASH_PEPPER`, `CRON_SECRET` | | 32+ random characters each |
| `PAYMENT_STEP_UP` | | optional; `on` (default) asks for the emailed payment code. `off` skips it (test mode only; staging uses `off` until a sending domain exists, D25) |
| `WEB_CONCURRENCY` | | optional; server processes started by `cluster.cjs` (default 1). Staging runs 4. |

Never commit values. In Coolify they live on the app (and shared variables of the `staging` environment).

## Scripts

| Command | What it does |
| --- | --- |
| `pnpm typecheck`, `pnpm test` | TypeScript and Vitest (webhook signatures, settlement checks, checkout failure handling, Manila clock, pricing, env schema) |
| `pnpm db:test` | pgTAP (`supabase/tests`): RLS matrix, every RPC (allowed / refused / invalid input), occupancy constraint, last-unit equipment, ledger uniqueness, paid-slot conflicts |
| `bash scripts/concurrency-check.sh` | Two-session races on the local database: the last equipment unit, overlapping paid court/tennis settlements, two officers recording one month, and an officer racing a PayMongo settlement |
| `supabase/checks/report_checks.sql` | Read-only SQL for the officer dashboard KPIs; compare with `/admin` (local `psql` or staging `/pg/query`) |
| `pnpm db:types` | Regenerates `lib/database.types.ts` from the local database. Run it after every migration; CI fails if the file is stale. RPC arguments that may be NULL go through `nullable()` (`lib/supabase/args.ts`). |
| `pnpm db:seed:gen` | Regenerates `supabase/seed.sql` from `../prototype/lib/seed.ts` (local/staging only) |
| `SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… pnpm db:apply [--seed]` | Applies pending migrations to a self-hosted Supabase over HTTPS (Kong → postgres-meta). No SSH or public DB port needed. |
| `bun scripts/create-admin.ts --email … --name … [--title …] [--invite]` | Creates or promotes an officer; `--invite` emails "Set your password". `--revoke` removes access. |
| `DEMO_PASSWORD=… bun scripts/demo-accounts.ts` | Staging only: passwords for the seeded demo logins |
| `RESEND_API_KEY=… bun scripts/mail-smoke.ts` | Sends one test email twice with the same idempotency key; passes when Resend returns the same email id |

## Resident monthly history

Select a month from the **Home** ledger or open **Dues & receipts → Monthly history** for older years. Each month shows your dues balance, payments and printable receipts (including archived receipts), bookings, equipment and activity.

If a payment is missing or the balance looks wrong, select **Ask the HOA to review dues**. The billing month goes with your message to the HOA feedback inbox. Include the payment date, amount, method and transaction reference if available. Check **Feedback & reports → My submissions** for the HOA's reply. Sending a review does not change the ledger.

## Officer homeowner history

Open **Homeowners** → a homeowner profile → **Dues ledger** and select a past or current month. The drawer shows dues and receipts by covered month, facility reservations and equipment by scheduled date, and other activity by the date it was recorded. A month can have bookings or activity even when no dues were billed.

On the self-hosted staging app, open **Kevin Bautista → September 2026** to preview dues, receipts, reservations, equipment and activity. The preview does not add charges, bookings or ledger records. Use **Show recorded history** to see actual records. Preview receipts are not proof of payment.

## Dues demo

Use `mcsantos` on staging with the privately shared demo password. In **Dues & receipts**:

1. Check the total left to pay and select **Pay dues** to see the open months. On a fresh seed, ₱100 was paid toward October 2026 and ₱150 is left. If all original months were already paid, the staging seed adds two older sample months instead of replacing payments. Select **Show older months** to see them in the monthly list.
2. Select **Show older receipts** to reach January–December 2025. Open **View receipt** to see the print / PDF option. `DEMO-DUES-PARTIAL` is marked sample-only on screen and in print.
3. Archive and restore a receipt. It moves between lists without changing the balance. Late dues do not incur penalties; the portal has no late-fee policy.

The local seed includes the sample automatically. On an already seeded staging database, run `node scripts/seed-demo-dues.mjs` **inside the staging web container** after deploying this code. It targets only the seeded resident, never overwrites payment history, and refuses to run outside the known staging backend in PayMongo test mode. Do not rerun the full seed on an existing database or seed production.

## Deployment (Coolify)

- **Supabase:** service `manuela4b-supabase-staging` (template `supabase`, Kong on `https://api-manuela4b.46.225.143.160.sslip.io`).
  The compose adds `GOTRUE_MAILER_OTP_LENGTH/EXP`, `GOTRUE_SMTP_MAX_FREQUENCY`, `GOTRUE_RATE_LIMIT_EMAIL_SENT`
  and `GOTRUE_PASSWORD_MIN_LENGTH`; SMTP is Resend (`smtp.resend.com:587` STARTTLS — the host blocks outbound 465).
- **web:** application `manuela4b-web-staging`, GitHub App source `danilocasim/manuela4b-mvp`, base directory `/web`,
  Dockerfile build, auto-deploy on push to `main`, health check `/api/health`.
  Domains: `https://manuela4b.46.225.143.160.sslip.io` and `https://4b29…336f.dyn.addr.tools` (full name in
  `.plan/manuela4b-mvp/decisions.md` D19). The PayMongo webhook uses the second one, because PayMongo rejects `sslip.io` URLs.
  The `keep-webhook-dns` task refreshes that DNS record every month (`DYN_ADDR_SECRET`).
- **Scheduled tasks** (on the web app): `reconcile-payments` every 10 min, `expire-holds` every 15 min, `keep-webhook-dns` monthly.
- **Migrations:** run `pnpm db:apply` against the environment before deploying code that needs them.

## Payments

1. Pay → email step-up code (`payment_challenges`, 10 min, 5 attempts) → `create_payment_attempt` (amount from the DB)
   → PayMongo Checkout Session (GCash or Maya) → redirect.
2. Settlement is idempotent (`settle_payment_attempt`) and runs from three places: the signed webhook
   (`/api/webhooks/paymongo`), the return page (`/payment/result` re-fetches), and the 10-minute reconciler.
3. Refunds are issued in the PayMongo dashboard; **Refresh payment** on an equipment booking records them.

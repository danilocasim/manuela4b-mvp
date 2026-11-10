# Manuela 4B MVP — Architecture

**Status:** Proposed · **Date:** 2026-11-10
**Sources of truth:** [`prototype/`](../../prototype) for look, flows and features (its README lists every screen) and [`docs/HANDOFF.md`](../../docs/HANDOFF.md) for business rules, legacy behaviour and risks.
**Hosting:** everything runs on Coolify (v4.7.3 today, one server named `localhost`). Supabase is self-hosted from Coolify's one-click `supabase` template. Auth is Supabase Auth. Email goes through Resend.
**Related:**
- Index: [README](./README.md)
- Decisions: [decisions.md](./decisions.md)
- Details: [data-model.md](./data-model.md), [auth.md](./auth.md), [payments.md](./payments.md)
- Setup: [environments.md](./environments.md), [coolify-setup.md](./coolify-setup.md), [resend-setup.md](./resend-setup.md)
- Delivery: [todo.md](./todo.md), [feature-parity.md](./feature-parity.md), [testing.md](./testing.md)
- Migration and operations: [legacy-migration.md](./legacy-migration.md), [runbooks.md](./runbooks.md), [risks.md](./risks.md)

---

## 1. Scope

**In scope (MVP = prototype parity, backed by real data):**

- Every admin feature A01–A32 and resident feature C01–C25 listed in `prototype/README.md`. The exception is C05 (linked Google account), which was removed during prototype review.
- These prototype-review decisions are binding:
  - Password sign-in only (no Google or OAuth).
  - Facility bookings are paid in full; there is no 50% downpayment.
  - ⌘K / Ctrl+K command palette in the top bar.
  - The hamburger menu appears only when the sidebar is a drawer (≤900 px).
  - The mobile bottom bar has 4 items and no "More".
  - Month tiles use three-letter labels.
  - Print/PDF output includes chart colours and the expanded "Exact figures" tables.
- Corrections listed in the prototype README under "Deliberate changes": the archive action only hides records, there is one rule for when a venue is taken, receipts appear on the profile, filtering happens before paging, and the summary uses each household's actual rate.
- Real payments through PayMongo hosted checkout (GCash, Maya), real email through Resend, private file storage, and an audited ledger.
- A one-time import of legacy MySQL data, and a cutover.

**Out of scope (not features today and not added):** SMS, OAuth/Google, automatic recurring charges, automatic refunds, multi-month dues checkout, threaded chat, OCR/ID automation, a general ledger, and automatic dues reminders. Reminders stay a manual officer action until the HOA decides otherwise (see §13).

---

## 2. Deployment topology

```mermaid
flowchart LR
  B[Resident / officer browser] -->|HTTPS| P[Coolify proxy<br/>Traefik + Let's Encrypt]
  P --> W[web<br/>Next.js 16 standalone<br/>Dockerfile app]
  P --> K[Kong :8000<br/>Supabase API gateway]
  subgraph S[Supabase service — Coolify template]
    K --> AU[GoTrue<br/>Supabase Auth]
    K --> RE[PostgREST]
    K --> ST[Storage API + imgproxy]
    K --> SD[Studio — basic auth]
    AU --> DB[(Postgres)]
    RE --> DB
    ST --> DB
    ME[pg-meta] --> DB
  end
  W -->|server-side supabase-js<br/>user session or service role| K
  B -->|signed upload URLs only| K
  AU -->|SMTP 465| RS[Resend]
  W -->|HTTPS API| RS
  W -->|Hosted checkout API| PM[PayMongo]
  PM -->|signed webhooks| P
  CT[Coolify scheduled tasks] -->|curl + CRON_SECRET| W
  BK[Coolify backups] --> S3[(S3-compatible bucket)]
  DB -.-> BK
```

| Hostname (placeholder) | Points to | Notes |
| --- | --- | --- |
| `app.<domain>` | `web` (port 3000) | Production app. `SITE_URL` for Auth. |
| `api.<domain>` | Supabase Kong (8000) | `NEXT_PUBLIC_SUPABASE_URL` and Auth `API_EXTERNAL_URL`. Studio is served here behind basic auth. |
| `staging.<domain>` / `api-staging.<domain>` | Staging copies | Separate Coolify environment and a separate Supabase service. |
| `mail.<domain>` | Resend sending domain | Only DNS records; no host. |

**Environments.** Coolify project `Manuela 4B` with two environments, `staging` and `production`. Each environment has its own `web` app, its own Supabase service, its own Resend API keys and its own PayMongo mode (staging always uses test keys). Nothing is shared between environments except the Git repository.

**Capacity.** The Supabase stack needs roughly 2–4 GB RAM on top of what already runs on this server (7 apps, 2 services, 1 database). Sentinel metrics are currently off on `localhost`, so turn them on and check free RAM, CPU and disk before deploying (todo P1.1). If there is not enough headroom, production Supabase goes on a second Coolify server.

---

## 3. Components

| Component | Technology | Responsibility |
| --- | --- | --- |
| `web` | Next.js 16 App Router, React 19, TypeScript strict, `output: 'standalone'` | Every page from the prototype. Server Components for reads, Server Actions for writes, Route Handlers for webhooks, jobs, health, CSV and email templates. |
| Design system | `prototype/app/globals.css` + `prototype/components/*` | Reused as is: tokens, ledger tiles, charts, dialogs, shell, palette, print styles. |
| Domain rules | `lib/domain.ts`, `lib/analytics.ts` (from prototype) | Pure functions for billing standing, pricing, occupancy display, the settlement and late definitions, and the forecast. They take rows from Postgres instead of the mock store. |
| Atomic rules | Postgres functions (`security definer`, permissions checked inside) | Multi-row money and stock changes in one transaction with row locks (§5.3). |
| Auth | Supabase Auth (GoTrue) + `@supabase/ssr` cookie sessions | Email + password, email confirmation, 6-digit recovery codes. Account eligibility comes from `public.profiles`, never from JWT metadata. |
| Data | Supabase Postgres + PostgREST, RLS on every table | Source of truth. Money is stored as integer centavos. |
| Files | Supabase Storage, private buckets | ID documents, incident photos and avatars. Short-lived signed URLs. |
| Email | Resend: SMTP for Auth emails, HTTP API for app emails | Confirm signup and recovery codes go via SMTP. Payment codes, receipts, reminders, approvals and feedback replies go via the API. |
| Payments | PayMongo hosted checkout (test → live) | Dues, facility bookings and paid equipment. Settled by signed webhook plus a reconciliation job. |
| Jobs | Coolify scheduled tasks on the `web` app | Reconcile payments, expire stale checkouts and holds, check backups. |
| Backups | Coolify scheduled DB backups → S3 + Storage volume backups | Daily backups, a restore drill before go-live. |

---

## 4. Application architecture

### 4.1 Repository layout

```text
/
├─ prototype/            # frozen design reference until parity is signed off
├─ web/                  # MVP app, seeded from prototype/
│  ├─ app/               # same route tree as the prototype
│  │  ├─ (resident)/ admin/(console)/ admin/login/ login/ register/ …
│  │  ├─ auth/confirm/route.ts       # email-link exchange (signup confirm)
│  │  ├─ api/health/route.ts         # Coolify health check
│  │  ├─ api/webhooks/paymongo/route.ts
│  │  ├─ api/jobs/[job]/route.ts     # called by Coolify scheduled tasks
│  │  └─ email-templates/[name]/route.ts  # HTML served to GoTrue (§7.3)
│  ├─ components/        # prototype components, unchanged where possible
│  ├─ emails/            # React Email templates for app-sent mail
│  ├─ lib/
│  │  ├─ domain.ts analytics.ts format.ts dates.ts   # from prototype
│  │  ├─ supabase/{server,browser,admin}.ts          # client factories
│  │  ├─ auth/guards.ts   # requireRole / requireActive
│  │  ├─ payments/paymongo.ts  payments/challenge.ts
│  │  ├─ mail/resend.ts
│  │  └─ env.ts           # zod-validated env, fails closed
│  ├─ proxy.ts           # Next 16 proxy: session refresh + route gating
│  ├─ Dockerfile
│  └─ package.json
├─ supabase/
│  ├─ config.toml        # local dev only
│  ├─ migrations/        # versioned SQL, the only way schema changes
│  ├─ seed.sql           # dev/staging seed (ported from prototype/lib/seed.ts)
│  └─ tests/             # pgTAP: RLS and function tests
├─ scripts/
│  ├─ create-admin.ts    # provision officer accounts (service role)
│  └─ import-legacy/     # MySQL → Postgres import (Phase 11)
└─ .plan/manuela4b-mvp/  # this plan
```

### 4.2 Prototype reuse map

| Prototype piece | In the MVP |
| --- | --- |
| `app/globals.css`, `components/icons.tsx`, `charts.tsx`, `tiles.tsx`, `dialog.tsx`, `toast.tsx`, `ui.tsx`, `shell.tsx`, `command-palette.tsx`, `print-prep.tsx`, `receipt.tsx`, `id-doc.tsx` | **Kept.** Markup and CSS stay the same; data props are wired to the DB. |
| Page files under `app/` | **Kept as the UI.** Each page splits into a Server Component that loads data and the existing client UI, which receives props. Mutations call Server Actions instead of `useStore().update`. |
| `lib/domain.ts`, `lib/analytics.ts`, `lib/format.ts`, `lib/dates.ts` | **Kept.** "Today" comes from `Asia/Manila` time instead of the pinned `TODAY`. Money is converted from centavos at the edges. |
| `lib/types.ts` | **Replaced** by generated `database.types.ts` plus thin view-model types. |
| `lib/seed.ts` | **Ported** to `supabase/seed.sql` (or a TS seeder) for local and staging only. |
| `lib/store.tsx`, `components/proto.tsx`, `app/checkout` (mock PayMongo) | **Removed.** Real data, no prototype switcher in production, real hosted checkout. |
| `components/pay-flow.tsx` | **Kept UI**, now backed by the app-owned payment challenge (§6.5). |

### 4.3 Request flow

1. `proxy.ts` creates a server Supabase client and calls `auth.getClaims()` first so token refresh can set cookies. It then redirects signed-out users away from `/admin/*` and the resident routes.
2. Layout guards (`requireRole('admin')`, `requireActiveResident()`) load `profiles` and `homeowners` with the user's session. Inactive or archived accounts are signed out. Pending applicants can only reach `/application`.
3. Server Components read through the **user-scoped** client, so RLS applies to every read.
4. Server Actions validate input with Zod, then either:
   - call a Postgres function (any multi-row money or stock change), or
   - make a single-table write through the user client, with RLS enforcing ownership.
5. The **service-role** client exists only in `lib/supabase/admin.ts`, which is marked `server-only`. Only these use it:
   - the login identifier resolver
   - the PayMongo webhook
   - scheduled jobs
   - `create-admin.ts`
   - the legacy import
6. Large uploads (ID images up to 5 MB each, photos) go browser → Storage through `createSignedUploadUrl` issued by a Server Action. The action records metadata only after the upload succeeds.

Authenticated responses are never cached (`Cache-Control: private, no-store`). The Supabase SSR client already sets this on refresh.

### 4.4 Runtime "today"

The business timezone is `Asia/Manila`. The current billing month, the 10th-of-month due date, "past hour" in the reservation grid and report presets all come from one `now()` helper in `lib/dates.ts`. That helper is the only place that reads the clock.

---

## 5. Data model

All money is stored as `bigint` centavos (`*_centavos`); there is no floating-point money. Every timestamp is `timestamptz`. Every table has RLS enabled with **no** blanket policies.

### 5.1 Tables

| Table | Key columns | Notes |
| --- | --- | --- |
| `profiles` | `id uuid PK = auth.users.id`, `role ('resident','admin')`, `homeowner_id`, `username citext unique`, `phone_e164 unique`, `photo_path` | Created by trigger on signup with role `resident`. Role changes only through a service-role script. |
| `homeowners` | `id`, `first_name`, `last_name`, `street (enum 7)`, `house`, `email`, `contact`, `monthly_due_centavos ≥ 0`, `status ('pending','active','inactive')`, `archived_at`, `prev_status`, `dues_start (date, first of month)`, `ownership`, `emergency_*` | Unique `(lower(name), street, house)` and unique `lower(email)` where present. `monthly_due_centavos = 0` means exempt. |
| `household_members` | `homeowner_id`, `name`, `relation` | |
| `applications` | `homeowner_id`, `submitted_at`, `id_front_path`, `id_back_path (nullable for legacy)`, `reviewed_by`, `reviewed_at` | One per pending homeowner. |
| `payments` | `id`, `homeowner_id`, `period (date)`, `amount_centavos > 0`, `method ('gcash','maya','cash','other')`, `paid_at`, `source ('paymongo','admin')`, `receipt_no unique`, `reference`, `collector_id`, `notes`, `status ('paid','pending')`, `archived_at`, `resident_archived_at`, `attempt_id unique` | An immutable ledger: corrections are logged in `activity_log` with a diff, and `cash`/`other` exist for legacy rows only. Archiving never changes balances. |
| `facilities` | `id ('court','tennis','clubhouse')`, `name`, `venue ('court','clubhouse')`, `active` | Tennis shares the `court` venue. |
| `facility_rates` | `from_hour`, `rate_centavos` | ₱200 before 16:00, ₱300 from 16:00 (config, not hard-coded). |
| `reservations` | `id`, `ref unique`, `homeowner_id`, `resident_name_snapshot`, `facility_id`, `venue`, `slot tstzrange`, `total_centavos`, `paid_centavos`, `paid_at`, `method`, `receipt_no`, `status ('pending','approved','rejected')`, `review ('conflict' nullable)`, `purpose`, `archived_at` | Full payment only. **Partial exclusion constraint** (§5.3). |
| `equipment` | `id`, `name`, `category`, `stock ≥ 0`, `rate_centavos (nullable = not bookable)`, `enabled`, `notes` | |
| `equipment_bookings` | `id`, `ref unique`, `homeowner_id`, `start_date`, `end_date`, `days`, `total_centavos`, `refunded_centavos`, `state (7 states)`, `finance (6 states)`, `mode ('test','live')`, `picked_up_at`, `returned_at`, `paid_at` | States are exactly HANDOFF §4.1. |
| `equipment_booking_items` | `booking_id`, `equipment_id`, `name_snapshot`, `qty > 0`, `rate_centavos_snapshot` | |
| `announcements` | `title`, `body`, `posted_by`, `posted_at`, `archived_at` | Residents read only. |
| `feedback` | `homeowner_id`, `type`, `subject`, `message`, `status`, `reply`, `replied_at`, `replied_by`, `ref (IR-YYYY-NNNN)`, `category`, `location`, `incident_date`, `urgency`, `archived_at`, `resident_archived_at` | One saved reply, not chat. |
| `feedback_photos` | `feedback_id`, `path`, `caption` | Private bucket. |
| `activity_log` | `homeowner_id`, `type`, `text`, `diff jsonb`, `actor_id`, `at` | Append-only (no UPDATE or DELETE grants). |
| `notification_reads` | `user_id PK`, `read_until` | One read cursor per user, as in the prototype. |
| `payment_attempts` | `id`, `purpose ('dues','facility','equipment')`, `target_id`, `homeowner_id`, `amount_centavos`, `currency 'PHP'`, `method`, `mode`, `checkout_id unique`, `status ('created','paid','expired','failed','review')`, `created_by` | Persisted **before** PayMongo is called. |
| `webhook_events` | `provider_event_id unique`, `type`, `mode`, `received_at`, `processed_at`, `error`, `payload jsonb` | Inbox for deduplication. |
| `payment_challenges` | `user_id`, `code_hash`, `expires_at`, `attempts`, `last_sent_at`, `consumed_at`, `attempt_id` | App-owned step-up (§6.5). |
| `login_attempts` | `identifier_hash`, `ip_hash`, `at`, `ok` | App-level throttle for the identifier resolver. |
| `email_log` | `kind`, `to_hash`, `resend_id`, `idempotency_key unique`, `status`, `at` | Audit trail without storing addresses in clear text. |
| `app_settings` | `default_due_centavos (25000)`, `due_day (10)` | |

**Dues standing** is derived, not stored. The months from `dues_start` to the current month, minus paid sums per period, give the balance, exactly as `standing()` does in the prototype. A SQL view `v_period_paid(homeowner_id, period, paid_centavos)` keeps queries small. Data volume is roughly 100 households and a few thousand payments, so server-side TypeScript reuse is cheap and keeps one definition for UI, reports and CSV.

### 5.2 RLS summary

| Table | Resident (active, own rows) | Pending applicant | Admin |
| --- | --- | --- | --- |
| `homeowners`, `household_members` | read/update own contact and household | read own | all |
| `applications` + `id-documents` | — | read own | read/review |
| `payments` | read own; update `resident_archived_at` only | — | read; insert/update **via functions only** |
| `reservations`, `equipment_bookings(+items)` | read own; create via function | — | all via functions |
| `facilities`, `facility_rates`, `equipment` | read | — | manage |
| `announcements` | read non-archived | — | manage |
| `feedback(+photos)` | insert own; read own; update `resident_archived_at` | — | read; reply, status, archive |
| `activity_log` | — | — | read (inserts come only from functions) |
| `payment_attempts`, `webhook_events`, `payment_challenges`, `login_attempts`, `email_log` | — | — | — (service role only) |

The helper functions `auth_role()`, `auth_homeowner_id()` and `is_active_resident()` are `stable security definer` and read `profiles`/`homeowners`. They are used inside policies, so policies never trust `user_metadata`.

### 5.3 Atomic operations (Postgres functions)

| Function | Guarantees |
| --- | --- |
| `approve_application(homeowner_id)` | Admin only. Sets the homeowner to active with `dues_start` = first of the current month, stamps the review, writes the log. |
| `record_admin_payment(homeowner_id, period, paid_on, method, reference, notes)` | Admin only. Locks the homeowner row and recomputes what is still open for that period. Inserts an `ADM-YYYY-NNNN` receipt (per-year sequence), with amount = remaining. |
| `edit_payment(id, …)` | Admin only. Refuses `PM-` and archived rows. Records the diff in `activity_log`. |
| `create_reservation(facility, slot, purpose)` | Active resident only. Prices the slot from `facility_rates`. Creates a `pending` unpaid row, which **does not** hold the slot. |
| `settle_payment_attempt(attempt_id, provider_payment)` | Service role only. Idempotent on `attempt_id`. For dues: inserts a `PM-` receipt (amount ≤ remaining). For facilities: sets paid and then approves; if the exclusion constraint fails, it keeps the row `pending` with `review = 'conflict'`. For equipment: sets paid, then `confirmed`, or `payment_review` if stock is gone. |
| `approve_reservation(id)` / `reject_reservation(id)` | Admin only. Approval relies on the same exclusion constraint. |
| `book_equipment(items, start, end)` | Active resident only. Locks `equipment` rows, computes the **peak daily** commitment across the range (overdue pickups count indefinitely), then inserts the booking and items. Free bookings → `confirmed`/`free`; otherwise `pending_payment`/`unpaid`. |
| `equipment_transition(id, action)` | Admin pickup (only within the dates) and return. Resident cancel or request cancellation. Encodes the state machine of HANDOFF §4.1. |
| `set_equipment(…)` | Rejects stock below the peak already committed, and rejects enabling without stock or a rate. |

**Venue rule (one rule for booking and approval).** A stored generated column `holds_slot` (not rejected, not parked for conflict review, and paid or approved) feeds a partial exclusion constraint using `btree_gist`: `EXCLUDE USING gist (venue WITH =, slot WITH &&) WHERE (holds_slot)`. The database itself rejects two occupying bookings for the same venue and overlapping time, which fixes HANDOFF §7 "approval checks approved rows only". When a paid booking loses the race, it is stored with `review = 'conflict'`, so the money is recorded without taking the slot ([data-model.md §2.3](./data-model.md#23-facilities)).

---

## 6. Authentication and accounts

### 6.1 Sign-in (C01/A01)

- The form accepts a username, email or PH mobile number plus a password, just like the prototype.
- A Server Action resolves the identifier:
  - it hashes the identifier and IP and checks `login_attempts`, with the same limits as legacy;
  - it uses the service role to map username or phone to an email;
  - it calls `signInWithPassword`;
  - every failure returns the same generic error.
- After sign-in the role must match the portal (`/login` for residents, `/admin/login` for officers), the account must be `active`, and it must not be archived. Otherwise the action signs the session out and shows the prototype's message.

### 6.2 Applications (C02/C03)

- `signUp({ email, password, options: { emailRedirectTo: <app>/auth/confirm, data: { username } } })`. A trigger then creates `profiles` and a `pending` `homeowners` + `applications` row.
- The ID front and back are uploaded through signed URLs to `id-documents/<user_id>/…` (JPG/PNG/WEBP, ≤5 MB each, ≤8 MB total). Validation runs on the server again.
- The email must be confirmed before an officer can verify the application. Payments and bookings need **both** a confirmed email and `active` status (HANDOFF §9.2).
- Consent is recorded as `terms_version` + `accepted_at` on the application.

### 6.3 Email confirmation

`GOTRUE_MAILER_AUTOCONFIRM=false`. The confirmation email links to `<app>/auth/confirm?token_hash=…&type=signup`. The route handler calls `verifyOtp({ type, token_hash })` and redirects to `/application`.

### 6.4 Recovery (C04) — 6-digit code, as in the prototype

1. `resetPasswordForEmail(email)` is called, and the UI always shows the same generic message.
2. The recovery template shows `{{ .Token }}`, a 6-digit code.
3. `verifyOtp({ email, token, type: 'recovery' })` is called, then `updateUser({ password })`, then other sessions are signed out.
4. `GOTRUE_MAILER_OTP_LENGTH=6` and `GOTRUE_MAILER_OTP_EXP=600`, matching the 10-minute window in the handoff. That expiry also applies to signup links, so `/application` offers "Resend confirmation".

### 6.5 Payment step-up code (C13) — app-owned, never Supabase OTP sign-in

- A Server Action creates a `payment_challenges` row:
  - the code is 6 random digits, HMAC-hashed with `PAYMENT_OTP_PEPPER`;
  - it expires in 10 minutes;
  - it allows 5 attempts;
  - it has a 60 s resend cooldown;
  - users get at most 5 sends per 15 minutes.
- The code is emailed through the Resend API.
- A verified challenge is bound to the user and consumed by the **one** `payment_attempts` row it authorizes.
- Free equipment bookings skip it.

### 6.6 Officers and deactivation

- Officer accounts are created only by `scripts/create-admin.ts` (service role); no UI signup produces an admin.
- **Deactivate or archive:** status changes and `auth.admin.updateUserById(id, { ban_duration })` is set, so refresh tokens stop working. The per-request eligibility guard rejects access tokens that are still valid.
- **Reactivate:** clears the ban.
- **Officer password reset (A09):** generates a one-time temporary password through the admin API, shown once.

---

## 7. Email — Resend

### 7.1 Account and domain

1. Onboard at <https://resend.com/onboarding> with the HOA-owned mailbox (not a personal address).
2. Add the sending domain `mail.<domain>`. A subdomain keeps sending reputation away from the root domain.
3. Add the DNS records Resend shows:
   - **DKIM:** TXT at `resend._domainkey.mail.<domain>`.
   - **SPF:** MX + TXT at `send.mail.<domain>`.
   - **DMARC:** TXT `_dmarc.<domain>`, starting at `v=DMARC1; p=none; rua=mailto:<owner>`.
4. Wait for **Verified** in Resend.
5. Create one API key **per environment and per use**, all *Sending access* and restricted to the domain:

   | Key | Used by |
   | --- | --- |
   | `supabase-auth-smtp-<env>` | GoTrue SMTP password |
   | `web-app-<env>` | `RESEND_API_KEY` in `web` |

   Keys are shown once. Paste them straight into Coolify as secret environment variables, never into files or chat.

### 7.2 Supabase Auth → Resend SMTP

Set these on the Coolify Supabase service (Environment Variables). Check the exact names in the template's list. If a `GOTRUE_*` key is missing, add it to the `supabase-auth` service with **Edit Compose File**.

| Variable | Value |
| --- | --- |
| `SMTP_HOST` | `smtp.resend.com` |
| `SMTP_PORT` | `587` (STARTTLS). The Coolify host blocks outbound `465`. |
| `SMTP_USER` | `resend` |
| `SMTP_PASS` | `supabase-auth-smtp-<env>` key |
| `SMTP_ADMIN_EMAIL` | `no-reply@mail.<domain>` |
| `SMTP_SENDER_NAME` | `Manuela 4B HOA` |
| `ENABLE_EMAIL_AUTOCONFIRM` / `GOTRUE_MAILER_AUTOCONFIRM` | `false` |
| `SITE_URL` / `GOTRUE_SITE_URL` | `https://app.<domain>`. It must be the web app, not the Kong URL; check the template's default after creating the service |
| `ADDITIONAL_REDIRECT_URLS` / `GOTRUE_URI_ALLOW_LIST` | `https://app.<domain>/auth/confirm` (+ staging, + `http://localhost:3000/auth/confirm` for dev) |
| `GOTRUE_MAILER_OTP_LENGTH` / `GOTRUE_MAILER_OTP_EXP` | `6` / `600` |
| `GOTRUE_SMTP_MAX_FREQUENCY` | `60s` |
| `JWT_EXPIRY` | `3600` |

### 7.3 Auth email templates (same look as the prototype)

GoTrue fetches templates by URL (`GOTRUE_MAILER_TEMPLATES_<FLOW>` + `GOTRUE_MAILER_SUBJECTS_<FLOW>`). If a fetch fails, it falls back to its built-in template.

`web` serves branded HTML at `https://app.<domain>/email-templates/{confirmation,recovery,invite,email_change}.html`:
- **confirmation:** "Confirm your email" → `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=signup`.
- **recovery:** "Your Manuela 4B reset code" → shows `{{ .Token }}`.
- **invite:** "Set your Manuela 4B password", used for imported legacy accounts (D13) → `/auth/confirm?…&type=invite`.
- **email_change:** confirm the new address.

Set `GOTRUE_MAILER_TEMPLATES_CONFIRMATION`, `_RECOVERY`, `_INVITE`, `_EMAIL_CHANGE` and the matching `_SUBJECTS_*` in the Supabase compose. The full email catalogue is in [resend-setup.md §6](./resend-setup.md#6-email-catalogue).

### 7.4 App-sent email (Resend HTTP API)

The `resend` SDK, with React Email templates in `web/emails/`, sends from `Manuela 4B HOA <no-reply@mail.<domain>>`:

| Email | Trigger | Idempotency key |
| --- | --- | --- |
| Payment verification code | C13 challenge send | `challenge/<id>/<send#>` |
| Official receipt (dues, facility) | settlement | `receipt/<receipt_no>` |
| Dues reminder (manual) | A16 | `reminder/<homeowner>/<yyyy-mm-dd>` |
| Application verified | A06 approve | `approved/<homeowner>` |
| HOA replied to your feedback | A22 reply saved | `reply/<feedback>/<replied_at>` |

Each send writes to `email_log`. Failures never roll back the business transaction; the officer UI shows "email not sent — retry".

---

## 8. Payments — PayMongo

This follows HANDOFF §5 and §9.3 and is the same for dues, facility and equipment:

1. **Prepare.** Authenticate, confirm the user is an active resident who owns the record, and confirm the challenge is verified. Compute the amount from the saved bill or booking; the client never sends the amount.
2. **Persist first.** Insert a `payment_attempts` row, then create the hosted checkout through the server-only adapter. Send:
   - the amount in centavos, currency `PHP`;
   - `payment_method_types: ['gcash','paymaya']`;
   - `metadata { attempt_id, purpose, target_id }`;
   - success and cancel URLs pointing at `/payment/result`.

   Save `checkout_id` and `mode`. Redirect only to the PayMongo HTTPS checkout URL.
3. **Webhook.** `POST /api/webhooks/paymongo`:
   - read the raw body (≤1 MB);
   - verify the HMAC-SHA256 signature for the correct mode (`te` or `li`) with a 300 s timestamp window;
   - insert into `webhook_events` (unique event id → duplicates become no-ops);
   - **re-fetch** the checkout or payment from PayMongo and check amount, currency, method, mode and metadata;
   - call `settle_payment_attempt`.

   It returns 2xx only after the event is stored and processed; otherwise it returns 5xx so PayMongo retries.
4. **Browser return** (`/payment/result`) only displays status. It may trigger a re-fetch, but settlement never depends on it.
5. **Reconciliation job** (every 10 min): re-fetch `created` attempts older than 5 minutes and settle or expire them. Release equipment holds whose checkout expired.
6. **Refunds** stay manual: an officer issues them in PayMongo, then "Refresh payment" records the confirmed refund ID and amount. Stock stays held until the items are returned.
7. **Test vs live.** Staging uses test keys only. Test-mode money stays out of real report totals, as in the prototype's "Test-mode money".

Open decisions are carried in §13: whether to use the v1 or v2 `checkout_sessions` API, which channels the merchant has enabled, and the refund event names.

---

## 9. Storage

| Bucket | Path | Read | Write |
| --- | --- | --- | --- |
| `id-documents` (private) | `<user_id>/<application_id>/{front,back}.<ext>` | owner (pending), admin | owner via signed upload URL |
| `incident-photos` (private) | `<homeowner_id>/<feedback_id>/<n>.<ext>` | owner, admin | owner via signed upload URL |
| `avatars` (private) | `<user_id>.<ext>` | owner, admin, and residents viewing their own shell | owner |

- Bucket limits: `file_size_limit` 5 MB (avatars 2 MB) and `allowed_mime_types` image/jpeg, png and webp.
- The UI uses signed URLs with a 60 s TTL. Viewing an ID document writes a `activity_log` entry ("viewing is logged", as in the prototype).

---

## 10. Hosting on Coolify

### 10.1 `web` application

- **Source:** the GitHub repo through the Coolify GitHub App. Build pack **Dockerfile**, base directory `/web`.
- **Branches:** staging auto-deploys from `main`; production deploys a release tag manually.
- **Dockerfile:** multi-stage on `node:22-alpine`:
  - install with the chosen package manager (the prototype has both `pnpm-lock.yaml` and `package-lock.json`, so pick one);
  - `next build` with `output: 'standalone'`;
  - the runtime stage copies `.next/standalone`, `.next/static` and `public`, runs as a non-root user, and starts with `node server.js` on port 3000;
  - health check: `HEALTHCHECK CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1`.
- **Environment variables:**

  | Variable | Scope |
  | --- | --- |
  | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_APP_URL` | Build and runtime (inlined at build) |
  | `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `MAIL_FROM`, `PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET`, `PAYMONGO_API_BASE`, `PAYMENT_OTP_PEPPER`, `CRON_SECRET`, `APP_TIMEZONE=Asia/Manila` | Runtime only, marked secret, not available during build |

  `lib/env.ts` validates them at boot and fails closed.
- **Scheduled tasks** run inside the `web` container, each as `curl -fsS -H "Authorization: Bearer $CRON_SECRET" http://127.0.0.1:3000/api/jobs/<job>`:

  | Job | Schedule |
  | --- | --- |
  | `reconcile-payments` | `*/10 * * * *` |
  | `expire-holds` | `*/15 * * * *` |
  | `backup-freshness` | `0 7 * * *` |

  Check **Recent executions** after each change.

### 10.2 Supabase service

- Create it with **+ New → Service → Supabase** in the target environment.
- Assign `https://api.<domain>` to the Kong component.
- Keep the Studio basic-auth credentials Coolify generates (`SERVICE_USER_ADMIN` / `SERVICE_PASSWORD_ADMIN`-style variables), stored only in Coolify.
- Keys:
  - **anon:** `SERVICE_SUPABASEANON_KEY` → `web` `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
  - **service role:** `SERVICE_SUPABASESERVICE_KEY` → `web` `SUPABASE_SERVICE_ROLE_KEY`.
  - Both are JWTs signed with `SERVICE_PASSWORD_JWT`; never rotate that value without re-issuing both keys.
- Auth/SMTP settings as in §7.2.
- Postgres is **not** published to the internet. Migrations and the legacy import run over an SSH tunnel to the Coolify host (`ssh -L 54322:<db-container>:5432`) with `supabase db push --db-url postgresql://postgres:…@localhost:54322/postgres`.
- **Backups:**
  - add an S3 destination (Coolify → S3 Storages);
  - schedule the service's Postgres backup daily at 02:00 Asia/Manila, keeping 14 copies in S3 and 3 locally;
  - set a missing-backup alert at 2 days;
  - schedule a volume backup for the Storage files volume.

### 10.3 Platform

- Enable **Sentinel** metrics on the server (currently disabled) and Coolify notifications (email or Discord) for failed deployments, failed backups and the server being unreachable.
- Coolify's proxy issues TLS certificates automatically once DNS A/AAAA records point at the server.

---

## 11. Security baseline

- **Secrets:**
  - They live only in Coolify environment variables, per environment.
  - Nothing goes in Git, `.env` files committed, Markdown or client bundles; only `NEXT_PUBLIC_*` reaches the browser.
  - Rotate the legacy PayMongo and Gmail credentials exposed in HANDOFF §7 before go-live, and never reuse them.
- **RLS and functions:** RLS is on for every table. pgTAP tests prove that resident A cannot read or write resident B's rows or files, and that pending, inactive and archived users are denied.
- **Service role:** imported only from `lib/supabase/admin.ts` (`import 'server-only'`). A lint rule forbids importing it anywhere else.
- **Mutations:**
  - Server Actions have built-in origin checks.
  - Route Handlers that mutate (jobs, webhooks) authenticate with a bearer secret or a signature.
  - The notification "mark read" action is user-scoped (this fixes the missing CSRF check in HANDOFF §7).
- **Rate limits:**
  - GoTrue limits (`GOTRUE_RATE_LIMIT_EMAIL_SENT`, `…_TOKEN_REFRESH`, `…_VERIFY`) are set conservatively.
  - App limits cover the identifier resolver, payment challenges and uploads.
- **Errors:** production errors stay private. The UI gets generic messages; details go to structured server logs without PII (emails and phones hashed).
- **Uploads:** MIME type and size are checked on the server and by bucket config. Files are never served from a public path.

---

## 12. Observability and operations

- **Logs:** Coolify container logs for `web` and Supabase. JSON logs from `web` include `request_id`, `actor` (hashed) and `event` (`payment.settled`, `webhook.rejected`, `email.failed`, …).
- **Health:** `/api/health` checks that the process is up, that Supabase answers (`/auth/v1/health` with the anon key), and that the newest backup is less than 36 h old (the backup check is reported, not blocking).
- **Runbooks** (written in Phase 12): restore from backup, rotate keys, replay a failed webhook, refund an equipment booking, add an officer.
- **Restore drill:** restore the latest production backup into staging once before go-live and once per quarter.

---

## 13. Decisions

Accepted decisions (D1–D15) and the open owner decisions (O1–O11) live in [decisions.md](./decisions.md). Record new ones there, not here.

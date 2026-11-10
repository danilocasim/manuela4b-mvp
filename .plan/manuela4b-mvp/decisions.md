# Decisions

Lightweight ADR log for the Manuela 4B MVP. Add a row when a decision is made; never edit an accepted row. To change a decision, add a new row that supersedes it.

## Accepted

| # | Date | Decision | Why | Alternatives rejected |
| --- | --- | --- | --- | --- |
| D1 | 2026-11-10 | Build a full-stack Next.js 16 app in `web/`, seeded from `prototype/`. | It keeps the approved UI, components and calculations, and Coolify deploys it as one unit. | A separate API server (more moving parts); a rewrite in another UI kit (loses the approved look). |
| D2 | 2026-11-10 | Self-host Supabase from Coolify's one-click `supabase` template, one instance per environment. | This was the request. Staging and production stay isolated. | Supabase Cloud (not self-hosted); a shared instance for both environments (risk of test data leaking into production). |
| D3 | 2026-11-10 | Supabase Auth with email and password only. No OAuth. | Google sign-in was removed during prototype review, and it means fewer provider secrets. | Google OAuth (removed by the owner). |
| D4 | 2026-11-10 | Resend over SMTP for Auth emails, and the Resend HTTP API for app emails. | GoTrue only speaks SMTP. The API gives idempotency keys and message IDs for receipts and codes. | One SMTP path for everything (no idempotency); a personal Gmail (credential exposure, HANDOFF §7). |
| D5 | 2026-11-10 | Compute dues standing in TypeScript (`lib/domain.ts`) from DB rows; put atomic writes in Postgres functions. | It reuses the prototype's logic, the data is small (~100 households), and the locks live in the DB. | Stored per-month bill rows (more state to keep in sync); all logic in SQL (rewrites working code). |
| D6 | 2026-11-10 | Store money as integer centavos (`bigint`). | HANDOFF §8.3 forbids floating-point money, and PayMongo works in centavos. | `numeric(12,2)` (fine, but conversions everywhere at the PayMongo boundary). |
| D7 | 2026-11-10 | Enforce venue occupancy with a partial exclusion constraint (`btree_gist`). | One rule covers booking and approval, and Postgres settles races. | An application-level check (the race the legacy system had). |
| D8 | 2026-11-10 | Apply migrations with the Supabase CLI over an SSH tunnel, never at request time. | There's no public DB port, the SQL can be reviewed, and HANDOFF §7 forbids request-time schema changes. | Exposing Postgres publicly; migrating on app boot. |
| D9 | 2026-11-10 | Password recovery uses a 6-digit email code (GoTrue `{{ .Token }}` + `verifyOtp` type `recovery`). | It matches the prototype flow. | A magic link only (different from the approved UX). |
| D10 | 2026-11-10 | Facility bookings are paid in full; there is no 50% downpayment. | Decided in prototype review. It removes the remaining-balance problem. | A downpayment with balance collection. |
| D11 | 2026-11-10 | Use one package manager: pnpm. | `pnpm-lock.yaml` already exists, and two lockfiles drift. | npm. |
| D12 | 2026-11-10 | `web` serves the GoTrue email templates (`/email-templates/*.html`). | One branded source, versioned with the app, and GoTrue falls back to its defaults if the fetch fails. | An extra templates container inside the Supabase compose. |
| D13 | 2026-11-10 | Legacy users are created without passwords and invited to set one (GoTrue invite flow). | PHP hash compatibility is unverified (HANDOFF §10.1), and resetting is safer. | Importing PHP bcrypt hashes. |
| D14 | 2026-11-10 | The app-owned payment step-up code is separate from Supabase OTP. | Supabase OTP can create or sign in to accounts, and the step-up must be tied to a specific purpose (HANDOFF §9.2.7). | Reusing `signInWithOtp`. |
| D15 | 2026-11-10 | Large files go browser → Storage through signed upload URLs issued by Server Actions. | It avoids Server Action body limits (default 1 MB) for ID images up to 5 MB. | Uploading through Server Actions with a raised body limit. |
| D16 | 2026-11-10 | Supersedes D8: apply migrations with `web/scripts/db-apply.ts` over HTTPS (Kong → postgres-meta `/pg/query`, service-role key), tracked in `supabase_migrations.schema_migrations`. | The Coolify server has no SSH access for the team, and Postgres stays without a public port. Each file runs as one implicit transaction. | Opening Postgres publicly; migrating on app boot. |
| D17 | 2026-11-10 | Supersedes D15: uploads (ID images, incident photos, avatars) are posted to Server Actions (`bodySizeLimit` / `proxyClientMaxBodySize` 27 MB) and written to private buckets with the service role after validation. | Applicants have no session before email confirmation, so signed upload URLs would need a second proof token; the app is self-hosted, so the body limit is ours to set. | Signed upload URLs plus a finalize token. |
| D18 | 2026-11-10 | Pages keep the prototype's client components and read a role-scoped snapshot loaded by the layout (`lib/data/snapshot.ts` → `DataProvider`); every write is a Server Action calling a `security definer` Postgres function, followed by `refresh()`. Residents receive only their own rows plus anonymous occupancy (`get_occupancy`, `get_equipment_commitments`). | Keeps the approved UI and `lib/domain.ts` / `lib/analytics.ts` unchanged while RLS decides what reaches the browser. ~100 households keep the admin snapshot small. | Rewriting every page as server-rendered queries. |
| D19 | 2026-11-10 | Staging only, in PayMongo test mode, on `https://manuela4b.46.225.143.160.sslip.io` (web) and `https://api-manuela4b.46.225.143.160.sslip.io` (Supabase). The PayMongo webhook goes to a second domain on the same app, `https://4b29daf3dc61494e8c3f0d40d39083345986be7b66cb8ccb4b61336f.dyn.addr.tools`. A monthly Coolify task keeps that DNS record alive; its secret is `DYN_ADDR_SECRET`. | Chosen by the owner (no custom domain yet). PayMongo's firewall rejects `sslip.io` and `nip.io` webhook URLs and requires HTTPS. `traefik.me` passes the firewall but can't get a Let's Encrypt certificate. `dyn.addr.tools` is on the Public Suffix List, so its certificate was issued. | Production now (needs a domain and live keys); plain HTTP (refused by PayMongo). |
| D20 | 2026-11-10 | Until a sending domain is verified, mail goes from `onboarding@resend.dev`; Resend delivers only to the account owner (`ibayajustin@gmail.com`) and its test addresses (`delivered+…@resend.dev`). Seeded demo emails use `example.com`, except Maria (`delivered+maria@resend.dev`). | No domain is available yet (O1). Seed data must never reach real people. | Sending from an unverified domain (rejected by Resend). |
| D21 | 2026-11-10 | Balances count every recorded payment; `payments.mode` / `equipment_bookings.mode` keep test vs live for reports. Webhooks with the wrong mode are rejected, so a live database never receives test settlements. | In a test-mode environment, test payments must reduce balances or staging can't be verified. | Excluding test-mode payments from balances. |
| D22 | 2026-11-10 | The ⌘K palette searches the officer's loaded snapshot on the client (it only exists in admin sessions); residents never receive other households' rows. | Instant results with no extra endpoint; RLS already scoped the data. | A search Server Action per keystroke. |
| D23 | 2026-11-10 | `web` starts through `cluster.cjs`, which runs `WEB_CONCURRENCY` copies of the standalone server on one port (staging: 4). Per-homeowner balances are cached once per snapshot. | Officer pages render the whole snapshot (D18), so one Node thread saturated at about 10 requests per second on staging. The host has 16 vCPU. Locally, 4 workers raised throughput from 24 to 37 requests per second, and the dashboard median under stress fell from about 1 s to 0.28 s. | A second container behind the proxy (needs Swarm in Coolify); paginating every officer page on the server (a large rewrite of the prototype's screens). |

## Open decisions

The owner must answer these in Phase 0 (todo P0.2). Record the answer and date here, then update the affected docs.

| # | Question | Default if unanswered | Blocks | Answer | Date |
| --- | --- | --- | --- | --- | --- |
| O1 | Production domain and who controls DNS? | — (blocks everything public) | P1.3, P2.2 | | |
| O2 | Keep **Tennis Court** bookable, or only Court + Clubhouse? | Keep it, sharing the Court venue (as in the prototype). | P8.1 | | |
| O3 | Facility cancellation, rescheduling and refund policy? | No resident self-cancel; an officer rejects and refunds manually in PayMongo. | P8.2–P8.3 | | |
| O4 | ₱250 default, per-household overrides, ₱0 exemption rules? | Keep the per-household rate; ₱0 = exempt. | P6.7 | | |
| O5 | Who may view ID images, and how long are they kept? | Officers only; keep them while the account is active, delete 12 months after archive. | P4.7, P6.4 | | |
| O6 | Automatic dues reminders in scope? | No: manual reminders only (A16). | P7.8 | | |
| O7 | PayMongo: merchant owner, live eligibility, enabled channels (GCash, Maya), v1 vs v2 `checkout_sessions`? | Test mode on the API version confirmed in a sandbox. | P7.2, P12.2 | | |
| O8 | S3 provider for backups (and who pays)? | — | P1.7 | | |
| O9 | Legacy accounts: mark emails as confirmed on import? | Confirmed only where the legacy email was used successfully for recovery or receipts. | P11.5 | | |
| O10 | ID review: add "Reject / request new ID"? | Out of the MVP; contact the applicant directly (as in the prototype). | P6.4 | | |
| O11 | Terms & privacy text: final legal wording and version? | Prototype text, labelled `2026-11-draft`. | P5.2 | | |

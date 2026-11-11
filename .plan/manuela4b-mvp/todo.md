# Manuela 4B MVP — Delivery plan

Companion to [`architecture.md`](./architecture.md). The look and features come from [`prototype/`](../../prototype) (feature map in its README); the rules come from [`docs/HANDOFF.md`](../../docs/HANDOFF.md).

**Detailed references by phase:**
- Decisions: [decisions.md](./decisions.md), Phase 0
- Infrastructure and email: [environments.md](./environments.md) and [coolify-setup.md](./coolify-setup.md), Phases 1, 3 and 12; [resend-setup.md](./resend-setup.md), Phase 2
- Data, auth and payments: [data-model.md](./data-model.md), Phase 4; [auth.md](./auth.md), Phase 5; [payments.md](./payments.md), Phases 7–8
- Feature checks and tests: [feature-parity.md](./feature-parity.md), Phases 6–10; [testing.md](./testing.md), every phase
- Migration and operations: [legacy-migration.md](./legacy-migration.md), Phase 11; [runbooks.md](./runbooks.md), Phase 12
- Risks: [risks.md](./risks.md), reviewed at each exit check

## Status — 2026-11-10 (staging build)

Staging runs on Coolify in project **Manuela 4B → staging**, in PayMongo **test mode**:
- web: <https://manuela4b.46.225.143.160.sslip.io>
- Supabase (Kong): <https://api-manuela4b.46.225.143.160.sslip.io>
- Repository: `danilocasim/manuela4b-mvp` (private), auto-deploy on push to `main`

Hostnames use sslip.io because there is no domain yet (O1, D19). This table is the source of truth for progress. In the phases below, a box is ticked once its **Verify** passed on staging; a substitute for a `<domain>` step is noted after the arrow (→).
Legend: **Done** = verified on staging (or locally where noted). **Partial** = built, with gaps listed. **Blocked** = waiting on the owner or an input.

| Task | State | Evidence or blocker |
| --- | --- | --- |
| P0.1 Domain and DNS | Blocked (Owner) | No domain yet. sslip.io is used for staging (D19). |
| P0.2 Open decisions | Blocked (Owner) | The defaults in decisions.md are implemented. O7: v1 Checkout Sessions with GCash and Maya, test mode. |
| P0.3 HOA-owned accounts | Blocked (Owner) | Resend (`ibayajustin@gmail.com`), PayMongo test account, GitHub `danilocasim`. |
| P0.4 Rotate legacy secrets | Blocked (Owner) | Staging uses the PayMongo test keys provided by the owner; rotate them before production. |
| P0.5 One package manager | Done | `prototype/package-lock.json` removed; `web` pins `pnpm@9.15.9`. |
| P1.1 Server capacity | Partial | Snapshot from inside the `web` container (2026-11-10 14:00 UTC): 16 vCPU (AMD EPYC-Rome), 30.6 GB RAM with 15.1 GB free, load average 4–5, root disk 300 GB with 250 GB free. That clears the 4 GB / 20 GB floor, but the 24 h peak needs Sentinel metrics, which the API can't enable: turn them on in Coolify → Server → Sentinel. |
| P1.2 Project and environments | Done | Project `Manuela 4B` has `staging` (in use) and `production` (empty). |
| P1.3 Staging DNS | Done (alternative) | sslip.io resolves to 46.225.143.160. The PayMongo webhook uses a dyn.addr.tools name, because PayMongo's firewall rejects sslip.io (D19). |
| P1.4 Supabase service | Done | `/auth/v1/health` → 200, `/rest/v1/` → 200, all components healthy. |
| P1.5 Lock down Studio | Done | Kong root → 401 with no or wrong basic auth. Ports 5432 and 6543 are not reachable from outside. |
| P1.6 Auth base settings | Done | `/auth/v1/settings`: `disable_signup:false`, `phone:false`. OTP 6 digits / 600 s and SMTP limits are added in the compose. Since 2026-11-11 staging runs with `mailer_autoconfirm:true` (D24) until a sending domain exists; production keeps it off. |
| P1.7 Backups | Blocked (O8) | No S3 provider chosen. |
| P1.8 Alerts | Blocked (Owner) | No Coolify notification channel is enabled for the team. |
| P1.9 DB access | Done (D16) | `pnpm db:apply` runs migrations over HTTPS through postgres-meta. There is no SSH access. |
| P2.1 Onboard Resend | Done | API keys created through the dashboard and stored only in Coolify. |
| P2.2 Sending domain | Blocked (O1) | Mail comes from `onboarding@resend.dev`, which delivers only to the owner and `…@resend.dev` test addresses (D20). |
| P2.3 API keys | Partial | `supabase-auth-smtp-staging` and `web-app-staging` exist (sending access). A domain restriction and the production keys need the domain. |
| P2.4 Auth over Resend SMTP | Done | `smtp.resend.com:587`. Port 465 is blocked outbound on the host. A recovery email was delivered with the branded subject. |
| P2.5 App sender idempotency | Done | `scripts/mail-smoke.ts` sent twice with one idempotency key → the same Resend email id. App keys are namespaced per host; `email_log` dedupes per key. |
| P2.6 Deliverability | Blocked (O1) | Needs a verified domain. |
| P3.1–P3.4 | Done | `web/` seeded from the prototype. Side-by-side screenshots at 1440 px of `/admin`, `/admin/homeowners`, a homeowner profile, `/admin/bookings`, `/admin/reports`, `/home` and `/feedback` (prototype vs staging) show the same layout; only the data differs. Env schema (Zod) is validated at boot. Signed-out `GET /admin` → 307 `/admin/login`. |
| P3.5 Real clock | Done | Unit tests cover Manila midnight, the month rollover ("due" → "unpaid") and the running hour counting as past. |
| P3.6 Centavos | Done | Money is `*_centavos` in the database; pricing test: 15:00–18:00 = ₱800. The UI displays pesos converted from centavos. |
| P3.7 Container | Done | Standalone Dockerfile, non-root user (uid 1001); local `docker run` is healthy and the image is 84 MB; starts through `cluster.cjs` (D23). Coolify's health check is healthy. |
| P3.8 Coolify web | Done | Valid TLS on sslip.io; a push to `main` auto-deploys (GitHub App webhook). |
| P3.9 CI | Partial | `.github/workflows/web-ci.yml` (typecheck, tests, build, db lint, pgTAP, generated-types diff) is written but not pushed: the gh token lacks the `workflow` scope. Run `gh auth refresh -s workflow`, then commit it. |
| P3.10 Local development | Done | `web/README.md`; local stack on ports 564xx with Mailpit. |
| P4.1–P4.7 | Done | 9 migrations (`20261111000100/0200`: rate history, D26; `0300`: unfinished checkouts, D28). pgTAP 134/134 across two files (RLS matrix, every RPC: allowed / refused / invalid input, rate history, unfinished-checkout cleanup); `scripts/concurrency-check.sh` passes 4 two-session races; `db lint` is clean. Storage limits checked on staging. |
| P4.8 Types | Done (CI pending) | `lib/database.types.ts` from `pnpm db:types`; the server and service clients are typed with it. The CI step regenerates and diffs it once the workflow is pushed. |
| P4.9 Seed | Done | Staging: 75 active, 4 pending, Maria 50000 centavos (before the test payments). |
| P4.10 Apply to staging | Done | `supabase_migrations.schema_migrations` lists all 9 versions (`pnpm db:apply`). |
| P5.1 Sign-in | Done | Username, email and phone all work. A resident at `/admin/login` is refused. The 6th wrong password is throttled. 2026-11-11: a pending applicant no longer lands silently on `/application`; the sign-in form says the account is waiting for HOA admin approval and links to the status page (as in the prototype), and an archived application says it was not approved and ends the session. Checked on staging with a throwaway applicant (username, email and mobile number), which was then deleted. |
| P5.2 Application | Done | Apply → confirmation email → `/auth/confirm` → `/application` timeline (verified with a test inbox). ID files are under `id-documents/<uid>/`; anonymous fetch → 400. Since D24 (2026-11-11), staging skips the confirmation email: an applicant at any address is signed in and lands on `/application`, and approval works even though the approval email to a non-test address fails (logged, not blocking). 2026-11-11: a mobile number already used by another account made sign-up fail with a generic error (GoTrue only says "Database error saving new user" for `profiles_phone_e164_key`). The form now names the field: a taken mobile number, or a name already on the roster at that address, sends the applicant back to step 1 with the reason (checked on staging; no auth user created). |
| P5.3 Auth templates | Done | Branded HTML and subjects are served from `/email-templates/*`. Fallback: with `web` stopped (template URL → 503), GoTrue logged `templatemailer_template_body_http_error` and still delivered the recovery email, using its cached copy of the branded template (Resend: Delivered). |
| P5.4 Forgot password | Done | Code works once; a reused code → `otp_expired`; a code after 10.4 minutes → `otp_expired`; an unknown email gets the same screen; other sessions are revoked after the reset. |
| P5.5 Settings | Done | Password change (old password → 400); a 3 MB photo shows "Photo must be 2 MB or smaller."; sign out clears the session cookie. |
| P5.6 Officers and deactivation | Done | `create-admin.ts --invite`. Deactivation bans the account and bounces an open tab to `/login?e=inactive`; reactivation lets the user sign in again. |
| P5.7 Remove prototype code | Done | No `useStore`, `ProtoSwitcher`, `buildDb` or mock checkout in `web/`. |
| P6.1–P6.9 | Done | Dashboard KPIs equal `supabase/checks/report_checks.sql`; the directory order and its CSV equal SQL; dues-and-rates, receipt archive and the activity history were checked on staging. Fixed: restoring an archived household reset `dues_start` and erased its arrears (migration 0600, pgTAP regression test). |
| P7.1 Step-up code | Done (off on staging) | Built and verified: Resend email; HMAC-hashed code; 10 min; 5 attempts; 60 s cooldown; one checkout; a free booking asks for no code. Since 2026-11-11 staging runs with `PAYMENT_STEP_UP=off` (D25) until a sending domain exists. Set it to `on` to turn the code back on; the app refuses `off` in live mode. |
| P7.2 Checkout | Done | The attempt is persisted before PayMongo is called; the amount comes from the DB (unit test: a forged amount is ignored); a PayMongo error marks the attempt `failed` and frees the code (unit test); redirect to `checkout.paymongo.com`. |
| P7.3 Webhook | Done | GCash and Maya settled by webhook; replay → duplicate; bad signature, stale, wrong mode, tampered → 401; an amount mismatch → `review` with no receipt (end to end); out-of-order events settle once; refund events record PayMongo refunds. |
| P7.4 Reconciliation | Done | With the webhook disabled and the browser closed, the 15:00 run settled `EQ-2026-0047` (`confirmed: 1`) and sent its receipt; a call without the secret → 401. |
| P7.5 Result page | Done | Shows the DB state (re-fetches on load). An unpaid attempt opened with `?status=success` shows "Waiting for PayMongo" (staging). |
| P7.6–P7.8 | Done | Officer record and edit (`PM-` locked; a second record of the same month → `already_settled`, pgTAP), receipt emails (E6), reminders (E7) through Resend. Amount, mode and attempt mismatches go to review (unit tests). |
| P7.9 PayMongo webhook | Done | `hook_DckF3v9n1EXDiYeYo14ZmMZv` (test) → `https://4b29…f.dyn.addr.tools/api/webhooks/paymongo`; deliveries 2xx. |
| P8.1–P8.7 | Done | Shared court/tennis venue in the hour tiles; conflict dialog and refund notice; a PayMongo refund recorded through "Refresh payment" (added for refund-due rows) and through the refund webhook; `expire-holds` released a stale hold; all races pass. 2026-11-11 (D28): unpaid checkouts are no longer listed as pending. On staging the `expire-holds` run removed 26 (21 unpaid requests, 5 expired equipment holds; paid counts unchanged: 118 reservations, 24 equipment), and the `RSV-1153` amount-mismatch test was refunded in PayMongo test mode and removed. Court & Clubhouse now shows 0 pending, and the equipment list has no "Awaiting payment". |
| P9.1–P9.4 | Done | Archived posts hide; a resident can't insert one; a 6th photo is refused; the reply shows to the resident with one email; unread counts and per-user cursors behave. |
| P10.1–P10.3, P10.5 | Done | Collections table = SQL = CSV; start-after-end error; a forced build failure shows Retry; the summary's outstanding total = SQL at actual rates; page 2 of every printed view has content. |
| P10.4 ⌘K palette | Done (D22) | Searches the officer's loaded snapshot; residents only ever load their own rows. |
| P11.1–P11.6 | Blocked (Owner) | Needs the legacy MySQL dump and uploads. |
| P12.1–P12.2 | Blocked (O1, live keys) | Production needs a domain, a verified Resend domain and PayMongo live keys. |
| P12.3 Security review | Done (staging) | `pnpm audit --prod`: no known vulnerabilities. gitleaks over the whole Git history: no leaks. No server secret in `.next/static`. |
| P12.4 Accessibility and responsiveness | Done (staging) | Lighthouse 95–100 on 12 pages; no sideways scroll at 360 px on 24 pages; keyboard and accessibility-tree checks pass. A VoiceOver pass is left for the owner walkthrough. |
| P12.5 Load check | Done (staging) | From inside the datacenter, 50 users arriving over 30 s give a dashboard p95 of 0.41 s with 0 errors. Details, the other runs and the script are in [load-test.md](./load-test.md). |
| P12.6, P12.8, P12.9 | Blocked (production) | The restore drill needs backups (O8). Cutover and hypercare follow the production stack. |
| P12.7 Runbooks | Partial | `runbooks.md` matches the build: `db:apply`, `create-admin.ts`, Import backup, and `reconcile-payments?attempt=<id>` (verified on staging: paid attempt → `already_settled`, bad id → 400, no secret → 401). The owner walkthrough is still to do. |

**P12.5 note (load check, 2026-11-10).** Summaries, the k6 script and how to rerun it are in [load-test.md](./load-test.md). From inside the datacenter, with users arriving over 30 s, the dashboard p95 is 0.41 s with 0 errors, so the target is met. If all 25 officers open the dashboard in the same second, the first wave takes about 3 s. From the Philippines, the round trip to the European server adds about 0.7 s per page (dashboard p95 3.8 s in a same-second start). Hosting production close to the Philippines is an owner decision, together with P1.1.

**Staging audit, resident ↔ officer (2026-11-11).** Every resident action was done in the browser as Maria, then checked as officer `admin` (and the reverse), on staging with PayMongo test GCash. Passed: profile and household edits both ways; officer record → edit → archive of an `ADM-` receipt (balance ₱3,250 → ₱3,000, unchanged by archive); court request paid online and auto-approved; unpaid requests approved and rejected; free wheelchair booked → picked up → returned; paid chairs → resident cancel request → officer cancel (refund due) → PayMongo refund → Refunded by webhook; concern → officer In review + reply → resident sees it (bell and page) → Resolved; announcement publish and archive on the resident home and bell; reminder failure shown to the officer and not logged (Resend testing mode), paid-up households can't be reminded. Fixed during the audit: the household activity now lists equipment bookings and feedback with exact times; officer notifications show who booked and open the booking (`?tab=equipment&q=REF`); the equipment list puts new and needs-action bookings first; the current bill's pill shows the real due date (it said "Due Nov 10" in every month); approved-but-unpaid reservations can be paid (D27); rate changes start next month (D26). Test data was cleaned up: `RSV-1156/1157` rejected, refunded in PayMongo (test) and archived with `RSV-1158`; Maria's contact, household and rate are back to the seed values.

**How to use this file**

- Work top to bottom. A phase is done only when **every task's Verify passes** and the **phase exit check** passes on **staging**.
- Each task is one vertical slice that can ship on its own: migration, then server code, then UI, then tests, then deploy to staging.
- `Owner` = HOA/business owner action (accounts, money, legal). `Dev` = engineering. `<domain>` and `<env>` are placeholders until P0.1.
- Never paste keys into this file, Git, chat or tickets. Secrets go straight into Coolify environment variables.

**Definition of done (every Dev task)**

- Typecheck, unit tests and build are green in CI.
- New SQL has pgTAP coverage for RLS and the functions it adds.
- The UI matches the prototype at 360 px and 1440 px.
- The change is deployed to staging, and the Verify step was run there.

| Phase | Theme | Feature IDs |
| --- | --- | --- |
| 0 | Decisions, accounts, access | — |
| 1 | Coolify + self-hosted Supabase (staging) | — |
| 2 | Resend email | C02, C04, C13 (delivery) |
| 3 | `web/` foundation from the prototype | C25 |
| 4 | Schema, RLS, storage | all (data) |
| 5 | Auth and accounts | A01, A09, A23, C01–C04, C08, C24 |
| 6 | Households and dues | A02–A11, A17, C06–C10, C12 |
| 7 | Payments, receipts, reminders | A12–A16, C11, C13, C23 |
| 8 | Facilities and equipment | A18–A20, C14–C19 |
| 9 | Community and notifications | A21, A22, A24, C09, C20–C22 |
| 10 | Reports, ⌘K palette, print | A25–A32, C25 |
| 11 | Legacy data import and rehearsal | — |
| 12 | Production and go-live | — |

---

## Phase 0 — Decisions, accounts and access

- [ ] **P0.1 Production domain and DNS access** (Owner)
  - Pick the final hostnames:
    - `app.<domain>` and `api.<domain>`
    - `staging.<domain>` and `api-staging.<domain>`
    - `mail.<domain>`
  - Give Dev a way to add A and TXT records.
  - **Verify:** a temporary TXT record `_probe.<domain>` resolves with `dig +short TXT _probe.<domain>`; then delete it.
- [ ] **P0.2 Close the open product decisions** (Owner) — [decisions.md § Open](./decisions.md#open-decisions) O2–O11:
  - O2 Tennis Court
  - O3 Cancellation and refund policy
  - O4 ₱250 default, overrides and exemptions
  - O5 ID reviewers and retention
  - O6 Automatic reminders
  - O7 PayMongo merchant, channels and API version
  - O8 S3 provider
  - O9 Legacy email confirmation
  - O10 Reject or request a new ID
  - O11 Terms wording and version
  - **Verify:** every open decision in decisions.md has an answer and date, and each "No" or "Later" is reflected in the scope.
- [ ] **P0.3 HOA-owned accounts** (Owner) — the HOA mailbox owns the GitHub repo/org, Resend, PayMongo (test first) and the S3 bucket provider. Dev is invited as a member; no personal accounts own production.
  - **Verify:** the access list (service → owner email → members) is recorded in the HOA password manager.
- [ ] **P0.4 Rotate the legacy exposed secrets** (Owner) — the PayMongo secret and webhook secrets, and the Gmail app password named in HANDOFF §7 Critical.
  - **Verify:** the old keys show as revoked in the provider dashboards, and a call with an old key returns 401.
- [x] **P0.5 One package manager** (Dev) — the prototype has both `pnpm-lock.yaml` and `package-lock.json`. Keep `pnpm` and delete the other lockfile. → Done: `package-lock.json` removed; `pnpm install --frozen-lockfile && pnpm build` passes in `prototype/`.
  - **Verify:** `pnpm install --frozen-lockfile && pnpm build` passes in `prototype/`.

**Exit check:** P0.1–P0.4 are signed off by the owner. Nothing in later phases is blocked on an unanswered decision.

> **Phase 0 status:** not exited. P0.5 is done; P0.1–P0.4 need the owner (domain, decisions, HOA-owned accounts, key rotation).

---

## Phase 1 — Coolify infrastructure and self-hosted Supabase (staging)

- [ ] **P1.1 Server capacity** (Dev) — turn on Sentinel metrics for server `localhost` (currently disabled), watch it for 24 h, and record the peak RAM, CPU and disk use.
  - **Verify:** there are at least 4 GB of RAM and 20 GB of disk free at peak. Otherwise, add a second Coolify server for Supabase and record that decision in decisions.md.
- [x] **P1.2 Project and environments** (Dev) — create the Coolify project `Manuela 4B` with the environments `staging` and `production`. → Done.
  - **Verify:** both environments show in Coolify, and both are empty.
- [x] **P1.3 Staging DNS** (Dev) — add A records for `staging.<domain>` and `api-staging.<domain>` pointing at the Coolify server. → Done with sslip.io names that resolve to the server (D19).
  - **Verify:** `dig +short staging.<domain>` and `dig +short api-staging.<domain>` return the server IP.
- [x] **P1.4 Supabase service (staging)** (Dev) — create it from **+ New → Service → Supabase** (template `supabase`, Kong port 8000), assign `https://api-staging.<domain>` to Kong, and deploy. → Done on `api-manuela4b.46.225.143.160.sslip.io`.
  - **Verify:**
    - `curl -s -o /dev/null -w '%{http_code}\n' -H "apikey: $ANON" https://api-staging.<domain>/auth/v1/health` → `200`
    - `curl -s -o /dev/null -w '%{http_code}\n' -H "apikey: $ANON" https://api-staging.<domain>/rest/v1/` → `200`
    - every component container is `running (healthy)` in Coolify
- [x] **P1.5 Lock down Studio** (Dev) — keep the generated basic-auth user and password (or replace the password with a 32+ character one), stored in Coolify only. Confirm Postgres has **no** public port. → Done.
  - **Verify:**
    - opening `https://api-staging.<domain>` prompts for basic auth, and a wrong password gives `401`
    - `nc -zv <server-ip> 5432` from outside fails
- [x] **P1.6 Auth base settings** (Dev) — set these (except SMTP, which is Phase 2) per [environments.md §4](./environments.md#4-supabase-service-coolify-service-supabase-template): → Done; overrides listed in `web/docs/supabase-compose-overrides.md`.
  - `SITE_URL=https://staging.<domain>`
  - the redirect allow list
  - autoconfirm off
  - `GOTRUE_MAILER_OTP_LENGTH=6`, `GOTRUE_MAILER_OTP_EXP=600`
  - `JWT_EXPIRY=3600`

  Use **Edit Compose File** to add any `GOTRUE_*` key the template lacks, then redeploy.
  - **Verify:** `curl -s -H "apikey: $ANON" https://api-staging.<domain>/auth/v1/settings` shows `"mailer_autoconfirm":false` and `"disable_signup":false`.
- [ ] **P1.7 Backups** (Dev) — add the S3 destination from P0.2 in Coolify → S3 Storages. Schedule the Supabase Postgres backup daily at 02:00 Asia/Manila, keeping 14 copies in S3 and 3 locally, with a missing-backup alert after 2 days. Add a volume backup for the Storage files volume.
  - **Verify:**
    - **Backup now** succeeds and the object appears in the bucket
    - after downloading it, `pg_restore --list <file> | head` lists `public` and `auth` objects (or `psql` restores a plain dump into a scratch DB)
- [ ] **P1.8 Alerts** (Dev) — set up Coolify notifications (email or Discord) for deployment failed, backup failed or missing, and server unreachable.
  - **Verify:** a Coolify **Send test notification** is received.
- [x] **P1.9 DB access over a tunnel** (Dev) — document and test `ssh -L 54322:<supabase-db-container>:5432 <server>` and keep the recipe in `web/README.md`. → Replaced by D16: no SSH access, so `pnpm db:apply` runs migrations over HTTPS (Kong → postgres-meta), documented in `web/README.md`.
  - **Verify:** `psql "postgresql://postgres:…@localhost:54322/postgres" -c 'select version()'` works through the tunnel.

**Exit check:**
- Staging Supabase is healthy, reachable only through Kong over HTTPS and the SSH tunnel.
- A backup has been taken and successfully listed or restored.
- Alerts are firing.

> **Phase 1 status:** not exited. Supabase is healthy and reachable only through Kong over HTTPS (D16 replaces the tunnel). Waiting on the owner: backups (O8 S3 provider), an alert channel, and Sentinel metrics for the 24 h capacity watch.

---

## Phase 2 — Resend email

- [x] **P2.1 Onboard Resend** (Owner) — go through <https://resend.com/onboarding> with the HOA mailbox and invite Dev as a member. → Done on `ibayajustin@gmail.com`; Domains and Logs are reachable.
  - **Verify:** Dev can open Resend → Domains and Logs.
- [ ] **P2.2 Sending domain** (Dev, with Owner for DNS) — add `mail.<domain>` and publish exactly the records Resend shows:
  - DKIM TXT at `resend._domainkey.mail.<domain>`
  - SPF MX + TXT at `send.mail.<domain>`
  - DMARC: `_dmarc.<domain>` TXT `v=DMARC1; p=none; rua=mailto:<owner>`
  - **Verify:**
    - the domain status in Resend is **Verified**
    - `dig +short TXT resend._domainkey.mail.<domain>` returns the DKIM key
    - `dig +short MX send.mail.<domain>` returns Resend's MX host
- [ ] **P2.3 API keys** (Dev) — create `supabase-auth-smtp-staging`, `web-app-staging`, `supabase-auth-smtp-production` and `web-app-production`, each *Sending access* and restricted to `mail.<domain>`. Paste each straight into the matching Coolify variable.
  - **Verify:**
    - Resend → API Keys lists the 4 keys with the domain restriction
    - `git grep -nE 're_[A-Za-z0-9]{8,}'` returns nothing
- [x] **P2.4 Supabase Auth over Resend SMTP (staging)** (Dev) — follow [resend-setup.md §4](./resend-setup.md#4-supabase-auth-over-smtp): `smtp.resend.com:587` (outbound 465 is blocked on the host), user `resend`, password = auth key, `SMTP_ADMIN_EMAIL=no-reply@mail.<domain>`, `SMTP_SENDER_NAME=Manuela 4B HOA`, `GOTRUE_SMTP_MAX_FREQUENCY=60s`. Then redeploy the Auth component. → Done with sender `onboarding@resend.dev` (D20): `POST /auth/v1/recover` → Resend shows Delivered. The `mail.<domain>` sender and the DKIM/SPF header check move to P2.2.
  - **Verify:**
    - calling `POST /auth/v1/recover` for a test inbox delivers an email from `no-reply@mail.<domain>`
    - Resend → Logs shows **Delivered**
    - the message headers show `dkim=pass` and `spf=pass`
- [x] **P2.5 App sender smoke test** (Dev) — a one-off `scripts/mail-smoke.ts` sends a test email with the `web-app-staging` key and an idempotency key. → Done: two sends returned one email id, and Resend → Emails lists one message.
  - **Verify:** running it twice with the same key produces exactly **one** email in Resend Logs.
- [ ] **P2.6 Deliverability** (Dev) — send the confirmation and recovery emails to Gmail, Outlook and Yahoo test inboxes.
  - **Verify:** all land in the inbox, not spam (record a screenshot per provider). If one lands in spam, fix DMARC/SPF alignment before Phase 5.

**Exit check:** Auth emails send through Resend from the HOA domain with SPF, DKIM and DMARC passing. App API sends are idempotent. No key exists outside Coolify and Resend.

> **Phase 2 status:** not exited. The idempotent app sender works; the HOA-domain sender with SPF/DKIM/DMARC (P2.2, P2.3, P2.6) waits on the domain (O1).

---

## Phase 3 — `web/` foundation from the prototype

- [x] **P3.1 Seed `web/` from the prototype** (Dev) — copy `prototype/` to `web/` (without `node_modules`, `.next` or build info), rename the package to `manuela4b-web`, and leave `prototype/` frozen as the reference. → Done. The build passes. Because staging shows live data (prices, names, payments made in testing), the screenshots were compared side by side instead of pixel by pixel: `/admin`, `/admin/homeowners`, a homeowner profile, `/admin/bookings`, `/admin/reports`, `/home` and `/feedback` at 1440 px have the same layout as the prototype.
  - **Verify:** `pnpm --dir web build` passes, and screenshots of `/login`, `/admin`, `/home`, `/reserve` and `/admin/reports` at 1440 px match the prototype pixel for pixel (Playwright `toHaveScreenshot` against prototype baselines).
- [x] **P3.2 Dependencies** (Dev) — add: → Done with `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `resend`, `server-only` and `vitest`. Emails are plain branded HTML (`lib/email/layout.ts`), so `@react-email/components` wasn't needed; browser checks ran in a managed Chromium instead of `@playwright/test`; the Supabase CLI is installed globally. Typecheck and tests pass; the lockfile is committed.
  - runtime: `@supabase/supabase-js`, `@supabase/ssr`, `zod`, `resend`, `@react-email/components`, `server-only`
  - dev: `supabase` (CLI), `vitest`, `@playwright/test`
  - **Verify:** `pnpm --dir web typecheck && pnpm --dir web test` pass, and the lockfile is committed.
- [x] **P3.3 Environment schema** (Dev) — `lib/env.ts` validates every variable in [environments.md §3](./environments.md#3-web-application-coolify-application) with Zod. Server-only secrets throw if they are imported into client code. → Done: unit test for a missing `RESEND_API_KEY`; a probe client component importing `lib/env` made `next build` fail ("depends on server-only"), and the probe was then removed.
  - **Verify:** a unit test where `RESEND_API_KEY` is missing makes boot fail with a clear message, and `next build` fails if a server secret is referenced from a client component.
- [x] **P3.4 Supabase clients and `proxy.ts`** (Dev) — `lib/supabase/{server,browser,admin}.ts`. `proxy.ts` calls `auth.getClaims()` first, then gates `/admin/*` and the resident routes. `admin.ts` imports `server-only`. → Done (no browser client is needed: every read and write goes through the server). Signed-out `/admin` → 307; a session cookie with an expired access token got `200` plus a refreshed `Set-Cookie`; only the jobs and webhook routes import `lib/supabase/admin` under `app/`.
  - **Verify:**
    - signed-out `GET /admin` → 307 to `/admin/login`
    - an expired access cookie gets refreshed (`Set-Cookie` on the next request)
    - `grep -rn "lib/supabase/admin" web/app web/components` lists only allowed server files
- [x] **P3.5 Real clock** (Dev) — replace the pinned `TODAY`/`NOW` with `now()` in `Asia/Manila`. Allow overriding it in tests only (`APP_FIXED_NOW`). → Done: unit tests for Manila midnight, the month rollover ("due" → "unpaid"), and the running hour counting as past. Tests set the clock with `setClock()`.
  - **Verify:** unit tests cover Nov 10 23:59 vs Nov 11 00:00 Manila (due vs unpaid), the month rollover, and the reservation "past hour" rule.
- [x] **P3.6 Centavos** (Dev) — DB amounts are `*_centavos`. `lib/format.ts` formats centavos, and pricing in `lib/domain.ts` returns centavos. → Done: the database stores centavos and the snapshot converts them to pesos for the prototype's UI; tests cover "₱250", "₱125.50" and 15:00–18:00 = ₱800 (80000 centavos in `facility_price`).
  - **Verify:** unit tests for 25000 → "₱250", 12550 → "₱125.50", and the mixed-rate price 15:00–18:00 = 80000.
- [x] **P3.7 Container** (Dev) — Dockerfile per architecture §10.1, `output: 'standalone'`, non-root user, `HEALTHCHECK` on `/api/health`. → Done: local `docker build` + `docker run` → `/api/health` 200, health `healthy`, uid 1001, image 84 MB, clean stop in 0.2 s; starts through `cluster.cjs` (D23).
  - **Verify:** `docker build -t m4b-web web && docker run --rm -p 3000:3000 --env-file <local env> m4b-web`; `/api/health` → 200; the image is under 300 MB.
- [x] **P3.8 Coolify `web` (staging)** (Dev) — GitHub App source, base directory `/web`, Dockerfile build pack, domain `https://staging.<domain>`. `NEXT_PUBLIC_*` are build and runtime; the secrets are runtime only. Auto-deploy from `main`. → Done on `manuela4b.46.225.143.160.sslip.io`.
  - **Verify:**
    - the deployment is green and Coolify shows the health check **healthy**
    - `https://staging.<domain>/login` renders over valid TLS
    - redeploying after a push to `main` happens automatically
- [ ] **P3.9 CI** (Dev) — a GitHub Actions workflow runs `typecheck`, `test`, `build`, `supabase db lint`, the pgTAP tests (via `supabase start` in CI) and the Playwright smoke tests against a local build.
  - **Verify:** a PR shows all checks, and a deliberately broken RLS test fails CI.
- [x] **P3.10 Local development** (Dev) — `supabase start` gives a local stack with Mailpit for email; `pnpm dev` runs `web`; `web/README.md` covers the setup. → Done: the local stack (ports 564xx, Mailpit) and an officer dashboard were brought up from the README steps.
  - **Verify:** a fresh clone reaches a signed-in local admin dashboard by following only the README.

**Exit check:** staging serves the prototype UI from `web/` over HTTPS through Coolify, with CI gating merges. There is no mock checkout or prototype switcher yet, but the mock store is still in place.

> **Phase 3 status:** everything except P3.9 is done. The CI workflow is written but can't be pushed until `gh auth refresh -s workflow` is run.

---

## Phase 4 — Schema, RLS and storage

Each task here is one migration file plus pgTAP tests.

- [x] **P4.1 Core identity** — enums (`street`, `homeowner_status`, `role`, `ownership`), `profiles`, `homeowners`, `household_members`, `applications`, `app_settings`, and the trigger that creates `profiles` plus a pending homeowner and application on signup. → Done: `db reset` and `db lint` are clean; pgTAP checks that a signup creates a `resident` profile and a pending homeowner. The application row is written by the register action after the ID upload.
  - **Verify:** `supabase db reset` runs clean, `supabase db lint` reports 0 errors, and a pgTAP test checks that a signup row creates a pending homeowner with role `resident`.
- [x] **P4.2 Ledger and integration tables** — `payments` (unique `receipt_no`, `amount_centavos > 0`), `payment_attempts` (unique `checkout_id`), `webhook_events` (unique `provider_event_id`), `payment_challenges`, `login_attempts`, `email_log`, and `activity_log` (with no UPDATE or DELETE grants). → Done (pgTAP: no update/delete on `payments` or `activity_log`, even for officers; duplicate event id and receipt number rejected).
  - **Verify:** pgTAP shows that `authenticated` cannot update or delete `activity_log` or `payments`, and that a duplicate `provider_event_id` is rejected.
- [x] **P4.3 Bookings** — `facilities` (court, tennis→court venue, clubhouse), `facility_rates`, `reservations` (`slot tstzrange`, full payment only) with the `btree_gist` partial exclusion constraint, `equipment`, `equipment_bookings` (7 states, 6 finance states), and `equipment_booking_items`. → Done (pgTAP: occupying overlap rejected, pending unpaid overlap allowed, a rejected paid row never blocks).
  - **Verify:** pgTAP shows that two overlapping *occupying* rows on court and tennis are rejected, overlapping *pending unpaid* rows are allowed, and a rejected row never blocks.
- [x] **P4.4 Community** — `announcements`, `feedback` (with the IR reference sequence per year), `feedback_photos` and `notification_reads`. → Done (pgTAP: numbering increments and restarts each year; staging issued `IR-2026-0033` after the seeded 32).
  - **Verify:** the IR reference is `IR-2026-0001` and increments; a new year restarts at 0001.
- [x] **P4.5 RLS for every table** — the helper functions `auth_role()`, `auth_homeowner_id()`, `is_admin()` and `is_active_resident()`, plus the policies in [data-model.md §4](./data-model.md#4-rls-policies). → Done: pgTAP covers every item of the matrix below.
  - **Verify:** the pgTAP matrix checks:
    - anon reads nothing
    - resident A cannot see resident B in any table
    - a pending applicant sees only their own application
    - inactive and archived users are denied
    - an admin can read every table
    - no policy references `user_metadata`
- [x] **P4.6 Atomic functions** — every function in [data-model.md §5](./data-model.md#5-postgres-functions-rpc). Each checks the caller's role and ownership inside the function. → Done: `supabase/tests/database/functions.test.sql` (67 checks) covers every function `authenticated` can call, and shows the settlement functions are service-role only. `scripts/concurrency-check.sh` runs both two-session races: one booking for the last unit, and one approved plus one `conflict` for overlapping paid court/tennis requests.
  - **Verify:**
    - every function has pgTAP tests for the allowed, forbidden and invalid-input cases
    - a two-session test proves that only one of two concurrent `book_equipment` calls for the last unit succeeds
    - a two-session test proves that only one of two concurrent settlements for overlapping court slots is approved, and the other becomes `review='conflict'`
- [x] **P4.7 Storage** — create the buckets `id-documents`, `incident-photos` and `avatars`: private, 5 MB limit (avatars 2 MB), JPG/PNG/WEBP only, with path-based policies ([data-model.md §6](./data-model.md#6-storage)). → Done, checked on staging: another resident fetching an ID → 400 (Storage's not-found), an officer → 200, anonymous → 400; a 6 MB upload → 413, a PDF → 415, a 3 MB avatar → 413.
  - **Verify:** a supabase-js test shows that user B gets `403` downloading user A's ID, a 6 MB upload is rejected, and a PDF upload is rejected.
- [ ] **P4.8 Types** — commit `supabase gen types typescript` output as `web/lib/database.types.ts`, and have CI regenerate it and diff.
  - **Verify:** changing a column without regenerating the types fails CI.
- [x] **P4.9 Seed** — port `prototype/lib/seed.ts` to `supabase/seed.sql` (local and staging only), keeping the same story: Maria owes October and November, 4 applications are waiting, a sound system is overdue, and a paid conflict booking exists. → Done: after `db reset`, 75 active, 4 pending, Maria owes 50000 centavos.
  - **Verify:** after `supabase db reset`, these SQL checks match the prototype dashboard: 75 active homeowners, 4 pending, and Maria's balance of 50000 centavos.
- [x] **P4.10 Apply to staging** — run `supabase db push --db-url …` over the P1.9 tunnel. → Done with `pnpm db:apply` (D16): `supabase_migrations.schema_migrations` on staging lists all 5 versions. The pgTAP suite runs against a local database built from the same migrations, because staging's demo data has changed during testing.
  - **Verify:** `supabase migration list --db-url …` shows every migration applied on staging, and the pgTAP suite passes against staging (read-only tests).

**Exit check:** the schema, RLS and functions are on staging, with the full pgTAP suite green locally and in CI.

> **Phase 4 status:** everything except P4.8's CI half is done: pgTAP 113/113 locally, `db lint` clean, both races pass. The generated types are committed, and the CI diff step waits on P3.9.

---

## Phase 5 — Authentication and accounts

- [x] **P5.1 Sign-in (A01, C01)** — the resident and officer portals, the identifier resolver (username, email or PH mobile → email, done with the service role), the `login_attempts` throttle, generic errors, and role/portal and eligibility checks that sign wrong-role users out. → Done on staging (browser automation instead of Playwright): username, email and phone sign in; a resident at `/admin/login` is refused; the 6th bad password is throttled; an inactive account sees "This account is inactive…"; a pending account lands on `/application`.
  - **Verify** (Playwright on staging):
    - username, email and phone all sign in
    - a resident signing in at `/admin/login` sees "doesn't have admin access"
    - the 6th bad password in 15 minutes is throttled
    - an inactive account is refused
    - a pending account is redirected to `/application`
- [x] **P5.2 Application (C02, C03)** — `signUp` with `emailRedirectTo=/auth/confirm`, ID front and back uploaded through signed URLs, size and type checked on the server again, terms version and time recorded, and the `/application` status page. → Done; the IDs go through a Server Action instead of signed URLs (D17). Apply → email → link → `/application` timeline; IDs under `id-documents/<uid>/`, anonymous fetch → 400.
  - **Verify:**
    - an end-to-end run with a staging test inbox: apply → confirmation email → link → `/application` shows the timeline
    - the ID objects exist in `id-documents/<user_id>/…` and an anonymous fetch returns `400/403`
- [x] **P5.3 Auth email templates** — `web` serves `/email-templates/{confirmation,recovery,email_change}.html` in the prototype brand. Set `GOTRUE_MAILER_TEMPLATES_*` and `_SUBJECTS_*` on the Supabase service. → Done: branded emails and subjects arrive. With `web` stopped (template URL 503), GoTrue logged the fetch error and still delivered the recovery email, using its cached branded template.
  - **Verify:**
    - the received emails use the branded template and subject
    - with `web` stopped, GoTrue still sends its default template (fallback works)
- [x] **P5.4 Forgot password with a 6-digit code (C04)** — `resetPasswordForEmail`, then `verifyOtp({ type: 'recovery' })`, then `updateUser`. The response is the same whether or not the account exists. The resend cooldown is 60 s. → Done on staging: the code works once, a reused code fails, a code verified after 10.4 minutes → `otp_expired`, an unknown email gets the same screen, and a second session's refresh token is revoked after the reset (`refresh_token_not_found`).
  - **Verify:**
    - the code works once
    - a reused code fails
    - the code fails after 10 minutes
    - an unknown email shows the same screen as a known one
    - other sessions are signed out after the reset
- [x] **P5.5 Settings (A23, C08, C24)** — change password (re-authenticate with the current password, minimum 8 characters, must differ from the old one), avatar upload (2 MB), admin photo, and sign out. → Done: the old password fails after a change; a 3 MB photo shows "Photo must be 2 MB or smaller." (Storage also returns 413); sign out removes the session cookie.
  - **Verify:** the old password fails after the change, an avatar over 2 MB is rejected with the prototype message, and sign out clears the cookies.
- [x] **P5.6 Officers and deactivation (A09)** — `scripts/create-admin.ts`, the one-time temporary password reset, and deactivate/archive applying an Auth ban and reactivate clearing it. → Done: Maria's open tab went to `/login?e=inactive` on the next navigation after deactivation; after reactivation she signed in again.
  - **Verify:** a deactivated user's open tab gets bounced to sign-in on the next navigation, and a reactivated user can sign in again.
- [x] **P5.7 Remove prototype-only code** — delete `lib/store.tsx`, `components/proto.tsx` and the mock checkout once each page in Phases 6–10 is wired. Track it as a checklist in the PR. → Done: the grep finds nothing.
  - **Verify:** `grep -rnE "useStore|ProtoSwitcher|buildDb" web/` returns nothing (checked at the end of Phase 10).

**Exit check:** every auth flow from the prototype works end to end on staging with real emails. There is no OAuth anywhere.

> **Phase 5 status:** done. Every auth flow works end to end on staging with real emails (test inboxes until the domain exists); there is no OAuth.

---

## Phase 6 — Households and dues

Each slice turns a prototype page into a server-loaded page, keeps the UI, and moves its mutations into Server Actions or RPCs.

- [x] **P6.1 Admin dashboard (A02)** — attention items, KPIs (month-to-date vs the same days last month), the collections chart and exact table, the street board, follow-ups, upcoming bookings and recent payments. → Done: `supabase/checks/report_checks.sql` (moved out of `tests/`, which only runs pgTAP) equals the staging dashboard: 76 / 4 pending / 4 inactive, ₱10,450 vs ₱11,500, ₱10,050 unpaid over 40 accounts, 47% (35 of 75), ₱189,750 year to date.
  - **Verify:** each KPI equals its SQL check query (kept in `supabase/tests/report_checks.sql`) on seeded staging data.
- [x] **P6.2 Directory (A03, A10)** — search, street chips with counts, unpaid only, sort, 30 per page, filtered CSV, and archive/restore (visibility only, with undo). → Done on staging: the first 30 rows match the SQL ordering, and the chip count (61), the CSV (61 rows) and the SQL agree. This check found that restoring an archived record moved `dues_start` and erased arrears; migration 0600 fixed it, with a pgTAP regression test. Jose Robles keeps ₱3,250 through archive and restore.
  - **Verify:** "Unpaid only" + "Highest balance" returns the same first 30 as the SQL ordering, the CSV row count equals the filtered total, and archiving does not change the balance.
- [x] **P6.3 Create/edit homeowner (A04, A05)** — duplicate name+address and email checks, and reactivation moving `dues_start` to the current month. → Done: adding a second "Jose Robles, 10 Santol" shows "A homeowner with this name already exists at this address."; edits log the changed fields (pgTAP).
  - **Verify:** a duplicate shows the field error, and an `activity_log` row is written with the changed fields.
- [x] **P6.4 Applications (A06)** — oldest-first queue, gated ID preview with access logging, and Verify & accept, which calls `approve_application` and sends the "Application verified" email. → Done on staging: `id_viewed`, then `approved`; status `active` from 2026-11-01; the email shows in Resend.
  - **Verify:** after approving, the status is `active`, `dues_start` is the first of the month, Resend Logs shows the email, and the ID view wrote an activity row.
- [x] **P6.5 Homeowner profile (A07–A10)** — stats, ledger tiles, payments and receipts list, household dialog, set active/inactive, temporary password and archive. → Done: Jose Robles shows ₱3,250 and a 4-month streak, equal to the SQL; status, archive, household and rate actions each wrote an activity row.
  - **Verify:** the balance and streak match `standing()` over the DB rows, and each action writes an `activity_log` row.
- [x] **P6.6 Activity history (A11)** — newest first, 25 per page, with recorded-payment duplicates suppressed. → Done: Maria's recorded October payment appears once ("Paid ₱250 for Oct 2026").
  - **Verify:** recording a payment produces exactly one timeline entry.
- [x] **P6.7 Dues & rates (A17)** — per-household rates with a review dialog across pages; `set_monthly_dues` batches the changes and logs a diff per household. → Done on staging: two changes on page 1 and one on page 2 → "Save 3 changes" → 3 `rate` rows. A negative value shows "Enter ₱0 or more" and disables Save. The test rates were then put back. **2026-11-11 audit:** a rate change re-priced every past month (Maria ₱250 → ₱300 showed 23 unpaid months, ₱1,150). Fixed with rate history (D26): the new rate starts next month. Re-tested on staging: Maria stays at ₱0 owed, her profile and dues page show "₱250 … (₱300 from December 2026)", the log says "from December 2026", and setting ₱250 back removes the pending change.
  - **Verify:** saving 3 changes from 2 pages writes 3 log rows, and a negative value can't be saved.
- [x] **P6.8 Resident home and dues (C06, C10, C12)** — the balance hero with month tiles, the month-by-month table and receipts with personal archive (visibility only). → Done: Maria shows ₱0 on both sides; archiving `ADM-2026-0175` hides it from her list while Outstanding stays ₱0, and restoring brings it back.
  - **Verify:** the admin profile and the resident page show the same balance for the same household, and archiving a receipt hides it but leaves the balance unchanged.
- [x] **P6.9 Resident profile (C07, C09)** — editing details, household and emergency contact, and community updates. → Done: pgTAP refuses another household's id for `save_household` and the officer functions; profile and household edits write activity rows.
  - **Verify:** a resident can't change another homeowner's data (a forged id is rejected by RLS), and the changes are logged.

**Exit check:** admin and resident numbers reconcile with the SQL checks, and every household page loads from Postgres.

> **Phase 6 status:** done. Officer and resident numbers reconcile with SQL on staging, and every household page loads from Postgres.

---

## Phase 7 — Payments, receipts and reminders

- [x] **P7.1 Payment step-up code (C13)** — `payment_challenges`: HMAC-hashed codes, 10-minute expiry, 5 attempts, 60 s cooldown, at most 5 sends per 15 minutes, sent via the Resend API, and consumed by one attempt. → Done on staging: a wrong code shows "That code doesn't match. 4 attempts left.", Resend stays disabled with a 60 s timer, the right code opens checkout, and the challenge is then consumed. pgTAP shows the same code can't start a second checkout (`step_up_required`). A free wheelchair booking asks for no code.
  - **Verify:** unit tests plus end-to-end runs show a wrong code counting down attempts, resend disabled for 60 s, the code rejected after it is consumed, and free equipment bookings skipping the code.
- [x] **P7.2 PayMongo adapter and dues checkout (C11)** — `lib/payments/paymongo.ts` is server-only and in test mode. A `payment_attempts` row is persisted **before** the API call. The amount comes from the DB, the methods are `gcash` and `paymaya`, and the redirect only goes to a PayMongo HTTPS checkout URL. → Done: the checkout shows the DB amount (₱200 court hour, ₱40 stand fan); unit tests cover a provider failure (attempt `failed`, code freed, one attempt) and a forged amount (ignored).
  - **Verify:**
    - the checkout shows the exact remaining amount
    - a simulated API failure leaves the attempt `failed` with no duplicate
    - a forged amount in the request body is ignored
- [x] **P7.3 Webhook** — `POST /api/webhooks/paymongo`: raw body under 1 MB, mode-correct HMAC check, 300 s window, `webhook_events` inbox, re-fetch from PayMongo, then `settle_payment_attempt`. It returns 2xx only after processing. → Done on staging: one `PM-` receipt per payment; replay → duplicate; bad signature, stale timestamp, wrong mode and tampered body → 401. Amount mismatch end to end: attempt 4 was paid ₱200 against a ₱100 record → `review` ("mismatch: amount 20000 != 10000"), no receipt, booking still unpaid. Out of order: `payment.paid` arrived 3 s before `checkout_session.payment.paid`, and the booking settled once. Refund events now record PayMongo refunds (EQ-2026-0045 → `partially_refunded`, ₱40).
  - **Verify** (scripted against staging):
    - a valid test event creates one `PM-` receipt
    - replaying the same event doesn't change anything
    - a bad signature → 401
    - a stale timestamp → 401
    - the wrong mode → 401
    - an amount mismatch → the attempt goes to `review` with no receipt
    - events arriving out of order still settle correctly
- [x] **P7.4 Reconciliation job** — `/api/jobs/reconcile-payments`, protected by `CRON_SECRET`, run by a Coolify scheduled task every 10 minutes. It settles or expires attempts. → Done on staging with the PayMongo webhook temporarily disabled: `EQ-2026-0047` was paid and the browser left before the return page. The 15:00 run reported `{"checked":1,"confirmed":1}` 9.5 minutes after payment and sent receipt `PM-98E50B44`; the webhook was re-enabled. A call without the secret → 401. `?attempt=<id>` re-fetches one attempt for the runbook.
  - **Verify:** pay in test mode, close the browser before returning, and the receipt appears within 10 minutes. Coolify **Recent executions** shows success, and a call without the secret gets 401.
- [x] **P7.5 Payment result page** — shows status only, using the prototype copy. → Done: an unpaid attempt opened with `?status=success` shows "Waiting for PayMongo".
  - **Verify:** visiting `/payment/result?status=success&…` for an attempt that isn't paid shows "pending", not success.
- [x] **P7.6 Officer payments (A12–A14)** — the register with filters, 20 per page and CSV; record payment (`record_admin_payment`, fills the remaining amount, `ADM-YYYY-NNNN`); edit (`PM-` locked, diff logged); and archive (visibility only). → Done: `scripts/concurrency-check.sh` races two officers on one month (one receipt, one `already_settled`) and an officer against a PayMongo settlement (one receipt, the attempt goes to review). pgTAP refuses editing a `PM-` receipt.
  - **Verify:** two officers recording the same month at the same time produce one receipt and one "already settled" error, and editing a `PM-` receipt is refused.
- [x] **P7.7 Receipts (A15, C23)** — print or PDF with 1 or 2 copies and the amount in words, plus a receipt email sent on settlement. → Done: the 2-copy PDF of `PM-AD4E8FD4` carries every field ("Two hundred fifty pesos only", ₱250.00, Homeowner and HOA copy). `email_log` has one `receipt/PM-AD4E8FD4` row after two webhook events and a replay.
  - **Verify:** the PDF shows all the fields, and settling twice (a replay) sends exactly one receipt email (idempotency key).
- [x] **P7.8 Manual reminders (A16)** — a preview, then a send through Resend, logged. Nothing is scheduled. → Done: Jose's email lists all 13 open months and "Total ₱3,250"; `email_log` and `activity_log` each have a row.
  - **Verify:** the email lists every open month and the total, and `email_log` plus `activity_log` each have a row.
- [x] **P7.9 Register the PayMongo webhook (staging, test mode)** (Owner + Dev) — point it at `https://staging.<domain>/api/webhooks/paymongo` with the events the agreed API version requires. → Done at the dyn.addr.tools host (D19); deliveries are processed with no errors.
  - **Verify:** the PayMongo dashboard shows the endpoint enabled, and a test payment's event shows a 2xx delivery.

**Exit check** (HANDOFF Phase 4 acceptance): sandbox GCash and Maya payments settle. Duplicate, out-of-order, tampered, stale, wrong-mode and wrong-amount events are handled. A payment completed with the browser closed still settles. No double charge or double credit.

> **Phase 7 status:** done. Sandbox GCash and Maya payments settle; duplicate, out-of-order, tampered, stale, wrong-mode and wrong-amount events are handled; a payment completed with the browser closed and no webhook still settles; the races show no double credit.

---

## Phase 8 — Facilities and equipment

- [x] **P8.1 Availability (C14)** — calendar and hour tiles built from occupying reservations per venue (tennis and court share one), with past hours disabled in Manila time. → Done on staging: the approved court hour on Nov 17 shows "booked" on tennis, the approved tennis hour on Nov 18 shows "booked" on court, and Maria's pending unpaid Nov 15 request leaves those hours bookable.
  - **Verify:** a court booking blocks the same hours on tennis, and a pending unpaid request does not block.
- [x] **P8.2 Reserve and pay (C15, C16)** — `create_reservation`, then checkout (**full amount only**), then settlement that approves the booking or flags a conflict, plus My reservations with Pay now and receipts. → Done: the overlapping-payment race gives one approved and one `conflict`, shown as "Slot conflict — HOA will contact you"; 15:00–18:00 = ₱800 (`RSV-1152`); "50%" only appears in CSS.
  - **Verify:**
    - two residents paying for overlapping slots end with one approved and one "Slot conflict — HOA will contact you"
    - the 15:00–18:00 total is ₱800
    - no "50%" text appears anywhere (`grep -rn "50%" web/app web/components` shows only CSS)
- [x] **P8.3 Officer spaces (A18)** — 7-day occupancy, filters, approve/reject (using the DB exclusion rule), receipts and archive. → Done on staging: approving `RSV-1155` after `RSV-1154` took the slot shows "Can't approve — slot is taken"; rejecting the paid `RSV-1151` shows "₱500 was paid… arrange the refund with the treasurer". The test requests were rejected afterwards.
  - **Verify:** approving into a taken slot shows the conflict dialog, and rejecting a paid booking shows the refund notice.
- [x] **P8.4 Inventory (A19)** — add and edit items, enable or pause; stock can't drop below the committed peak; a blank rate means not bookable and ₱0 means free. → Done: the form uses the prototype messages; the database refuses `stock_below_peak` and `rate_required` (pgTAP).
  - **Verify:** reducing stock below the peak fails with the prototype message, and enabling an item without a rate fails.
- [x] **P8.5 Borrow equipment (C17, C18)** — date range (inclusive days, max 14), live availability, cart, free bookings confirmed instantly, paid bookings sent through step-up and checkout. → Done: the last-unit race passes; free wheelchair `EQ-2026-0043` is confirmed/free with no code; paid stand-fan bookings went through step-up and checkout.
  - **Verify:** a race for the last unit lets only one booking succeed, and a free wheelchair booking is `confirmed`/`free` with no code asked.
- [x] **P8.6 Equipment operations (A20, C19)** — pickup (only within the dates), return, cancel before pickup, a paid cancel becoming `refund_due`, the resident request flow, and overdue items still holding stock. → Done: the overdue sound system shows "0 of 1 free"; cancelling paid `EQ-2026-0044` → `refund_due`. After a PayMongo refund, "Refresh payment" (added to refund-due rows, which the prototype's notice pointed to but didn't show) recorded `refunded` ₱40.
  - **Verify:** an overdue sound system shows 0 available for future dates until it is returned, and "Refresh payment" records a provider-confirmed refund.
- [x] **P8.7 Expire holds** — `/api/jobs/expire-holds` every 15 minutes releases `pending_payment` bookings whose checkout expired. → Done: an unpaid hold on all 4 tents, older than 60 minutes, blocked a new booking; the job returned `{"bookings_released":1}` and the hold became `cancelled`.
  - **Verify:** after the expiry time the units become available again, and the job execution log shows how many were released.

**Exit check** (HANDOFF Phase 5 acceptance): concurrent same-slot and last-unit requests can't overbook, aliases share a venue, mixed-rate and inclusive-day totals are correct, and overdue pickups keep holding stock.

> **Phase 8 status:** done. Overbooking races, the shared court/tennis venue, mixed-rate and inclusive-day totals, and overdue holds all pass.

---

## Phase 9 — Community and notifications

- [x] **P9.1 Announcements (A21, C09)** — compose with preview, publish now, and archive/restore; residents see them on home and profile. → Done on staging: archiving the QA post hid it from Maria's home (unread 16 → 15); a new post raised it again. pgTAP: a resident's direct insert is refused.
  - **Verify:** an archived post disappears for residents, and a resident can't insert one (RLS).
- [x] **P9.2 Feedback and incidents, resident side (C20, C21)** — the three types; incident category, date, location and urgency; IR reference; up to 5 photos through signed upload; history with personal archive. → Done: a 6th photo is refused by the database (`too_many_photos`, pgTAP); photos are private (anonymous fetch → 400); `IR-2026-0033` shows after submitting. Photos upload through a Server Action (D17).
  - **Verify:** a 6th photo is refused, the photos are private, and the IR reference is shown after submitting.
- [x] **P9.3 Officer inbox (A22)** — filters, new items first, incident fields shown, status, one saved reply (5000 characters) and archive. Saving a reply sends the "HOA replied" email. → Done: Maria sees the reply under `IR-2026-0033`; `email_log` holds one `reply` row for one saved reply; a reply over 5000 characters is refused (pgTAP).
  - **Verify:** the reply shows on the resident's item, and one email is sent per saved reply.
- [x] **P9.4 Notifications (A24, C22)** — a feed built from DB events per role, a read cursor per user, polled every 60 s, and "Mark all as read". → Done: Maria's unread count followed the posts (16 → 15 → 16) and "Mark all as read" cleared it; pgTAP shows her cursor moves while the officer's stays put.
  - **Verify:** the unread count matches events newer than `read_until`, and marking read only affects the current user.

**Exit check:** community features are on real data, with photos private and emails sent once.

> **Phase 9 status:** done. Community features run on real data, photos are private, and each email is sent once.

---

## Phase 10 — Reports, ⌘K palette and print

- [x] **P10.1 Report loader (A25–A30)** — a server loader feeds `lib/analytics.ts` with filtered rows (date range and street). Test-mode money is excluded from real totals. → Done (D18: the reports run on the officer's loaded snapshot). On staging, the Collections table equals SQL month by month (Jan–Nov 2026; like the prototype, archived households are left out), and the CSV matches it row for row (₱187,500 in total). Test-mode equipment money is reported separately; dues follow D21.
  - **Verify:** on seeded data, every KPI and table total equals its SQL check, and chart totals equal the CSV totals.
- [x] **P10.2 Report tools (A31)** — presets and a custom range, street filter, Apply/Reset, the applied-filter line, CSV per view, loading, error with retry, and empty states. Reservations default to the last 12 weeks. → Done on staging: a start after the end shows "Start date must be on or before the end date."; a forced build failure (injected in the page) shows "Couldn't load this report" with Retry, and Retry brings the report back.
  - **Verify:** a custom range with start after end shows the inline error, and a forced loader failure shows Retry.
- [x] **P10.3 Community summary (A32)** — uses each household's actual rate and prints. → Done: ₱37,600 outstanding = SQL over actual rates (13 active households are not on ₱250).
  - **Verify:** outstanding dues equal the sum of the households' `standing()` balances, not count × ₱250.
- [x] **P10.4 ⌘K palette with live search** — pages and actions per role. For officers, a Server Action searches homeowners, receipts and IR references, checks the role, returns at most 6 matches plus "See all". → Done (D22: the search runs on the officer's snapshot, so there is no search endpoint a resident could call). "Granada" shows 6 matches plus "See all 12 matching homeowners", which opens `/admin/homeowners?q=granada` with 12 rows; a resident searching "Robles" gets no matches.
  - **Verify:** a resident calling the search action gets `403`, and the officer's "See all" opens the directory with the same filter.
- [x] **P10.5 Print/PDF parity** — chart colours and the expanded exact tables print, and content flows across pages. → Done: `page.pdf()` of all six views has the exact-figure tables, and page 2 of each view has content (98–153 KB, tables in the text).
  - **Verify:** Playwright `page.pdf()` for each report view contains the table header text, and pages 1–2 aren't blank.

**Exit check:** the reports reconcile with SQL, the palette is role-safe, and printouts carry the data. The P5.7 grep returns nothing.

> **Phase 10 status:** done. The reports reconcile with SQL, the palette is role-safe, printouts carry the data, and the P5.7 grep finds nothing.

---

## Phase 11 — Legacy data import and rehearsal

- [ ] **P11.1 Get the legacy data** (Owner) — an authorized MySQL dump and the upload folders (ID documents, incident photos, avatars), handed over through a secure channel, with SHA-256 checksums.
  - **Verify:** the checksums match after transfer, and the files sit only in an encrypted working directory.
- [ ] **P11.2 Mapping spec** (Dev + Owner) — table-by-table mapping following HANDOFF §8.3, including:
  - street and house values
  - archived receipts (they become visibility-only and are counted)
  - legacy cash/other methods
  - the Tennis/Basketball/Badminton aliases
  - partly paid facility bookings (record the paid amount only; nothing new is allowed)
  - **Verify:** the owner signs the mapping document.
- [ ] **P11.3 Import scripts** (Dev) — `scripts/import-legacy/*`, idempotent (keyed on legacy IDs) and run against staging over the tunnel, in this order: homeowners → profiles → payments → reservations → equipment → announcements → feedback → activity.
  - **Verify:**
    - a reconciliation report shows legacy vs new row counts
    - every household's balance equals the legacy calculation
    - every receipt number is unique
    - a re-run changes 0 rows
- [ ] **P11.4 Files** (Dev) — copy the uploads into the private buckets with a path map stored in the DB.
  - **Verify:** the object counts match, and 20 random samples open for an admin and stay forbidden to other residents.
- [ ] **P11.5 Accounts** (Dev) — create Auth users through the admin API without passwords (don't import PHP hashes). Mark emails confirmed only where the owner agrees. Send "set your password" emails through the recovery flow in batches.
  - **Verify:** a pilot group of 3 residents and 1 officer set their passwords and sign in, and Resend batches stay within rate limits with no bounces above 2%.
- [ ] **P11.6 Dress rehearsal** (Dev) — a full import from scratch on staging, timed, with the reconciliation report.
  - **Verify:** the run time fits inside the planned maintenance window, and the owner reviews and accepts the report.

**Exit check:** a repeatable, reconciled import with signed acceptance.

> **Phase 11 status:** not started. It needs the legacy MySQL dump and the upload folders from the owner (P11.1).

---

## Phase 12 — Production and go-live

- [ ] **P12.1 Production stack** (Dev) — create the production Supabase service and `web` in the `production` environment, with DNS and TLS for `app.<domain>` and `api.<domain>`. Repeat P1.5–P1.8 for production.
  - **Verify:** the P1.4 health curls pass on production, the first backup succeeds, and alerts are configured.
- [ ] **P12.2 Production email and payments** (Owner + Dev) — production Resend keys and SMTP; PayMongo **live** keys and the live webhook endpoint.
  - **Verify:**
    - the Auth emails arrive from production
    - the owner makes one small real GCash and one small real Maya payment
    - the receipts are created by the webhook
    - one refund is processed and recorded
- [x] **P12.3 Security review** (Dev) — go through architecture §11, run `pnpm audit --prod`, and run a secrets scan (`gitleaks detect`). → Done on staging: `pnpm audit --prod` finds no known vulnerabilities; gitleaks over 14 commits finds no leaks; no server secret name or key prefix appears in `.next/static`. Repeat on the production build.
  - **Verify:** no high or critical findings left open, gitleaks is clean, and `NEXT_PUBLIC_*` are the only variables in the client bundle (search the `.next/static` chunks).
- [x] **P12.4 Accessibility and responsiveness** (Dev) — 360 px and 1440 px, keyboard-only through every flow, screen-reader spot checks on login, pay dues, reserve and the ⌘K palette. → Done on staging: Lighthouse accessibility 95–100 on 12 pages (the prototype scores 90 on `/home` and `/admin`). No sideways scroll at 360 px on 24 officer, resident and public pages. Keyboard: ⌘K → type → ↓ → Enter opens a homeowner; dialogs take focus, trap Tab, close on Esc and return focus. Accessibility tree: the login fields, the "Confirm it's you" dialog and the palette combobox all have names. A spot check with VoiceOver itself is left for the owner walkthrough.
  - **Verify:** Lighthouse accessibility ≥ 95 on 10 key pages, and no page scrolls sideways at 360 px (Playwright check).
- [x] **P12.5 Load check** (Dev) — 50 concurrent users on staging hitting the dashboard, directory, reports and the resident home. → Done: run inside the datacenter (temporary Coolify app, then deleted) with a 30 s ramp, the dashboard p95 is 0.41 s with 0 errors; the k6 summary is saved in [load-test.md](./load-test.md). That file also explains why the result is slower from the Philippines.
  - **Verify:** the dashboard p95 stays under 1 s and there are no errors (k6 summary saved).
- [ ] **P12.6 Restore drill** (Dev) — restore the latest production backup into staging.
  - **Verify:** the app runs against the restored data, the restore time is recorded, and runbook steps are corrected where they were wrong.
- [ ] **P12.7 Runbooks** (Dev) — restore, rotate keys, replay a webhook, manual refund, add an officer, revoke access.
  - **Verify:** the owner (or a second person) follows the "add an officer" runbook without help.
- [ ] **P12.8 Cutover** (Owner + Dev) — follow HANDOFF §10:
  1. announce a maintenance window
  2. pause legacy writes and new checkouts
  3. drain legacy PayMongo sessions
  4. take the final legacy backup
  5. run the final import (P11 scripts)
  6. reconcile
  7. switch DNS
  8. monitor
  9. keep the legacy callbacks settling until they are drained
  - **Verify:** the final reconciliation report is signed, legacy is read-only, and the first real resident payment settles in production.
- [ ] **P12.9 Hypercare (2 weeks)** (Dev) — check daily for backup freshness, webhook failures, Resend bounces and complaints, and Coolify alerts.
  - **Verify:** the daily log shows nothing open older than 24 h, and the owner gives go-live sign-off at the end.

**Exit check:** the owner approves go-live in writing, legacy is retired to read-only, backups and alerts are verified in production, and the runbooks are delivered.

> **Phase 12 status:** not exited. P12.3, P12.4 and P12.5 are done on staging, and the runbooks match the build (P12.7 still needs the owner walkthrough). Production (P12.1–P12.2, P12.6, P12.8–P12.9) waits on the domain, live PayMongo keys, S3 backups and the legacy data.

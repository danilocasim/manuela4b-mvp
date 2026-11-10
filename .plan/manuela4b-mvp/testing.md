# Testing strategy

Tests prove behaviour that a resident, officer or auditor would notice: money, access, state transitions and limits. Every todo task's **Verify** maps to one or more tests here, and CI blocks merges when any test fails.

## 1. Layers

| Layer | Tool | Scope | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | `lib/domain.ts` (bills, standing, pricing, occupancy display), `lib/analytics.ts` (settlement, buckets, forecast), `lib/format.ts`, `lib/dates.ts` (Manila clock), the payments signature verifier, the challenge hashing | Every push |
| Database | pgTAP via `supabase test db` | RLS for every table and role; every RPC (allowed, forbidden, invalid); constraints (exclusion, checks, uniques); triggers | Every push (local Supabase in CI) |
| Concurrency | Vitest + two `pg` connections against the local Supabase | Last-unit equipment, overlapping facility settlement, double officer record, concurrent reconciler runs | Every push |
| Integration | Vitest + supabase-js against the local stack | Storage policies and limits, signed uploads, Auth flows with Mailpit, the identifier resolver | Every push |
| Webhook | Vitest with fixture payloads + a local HMAC signer | T3–T8 from payments.md; mode and timestamp rules | Every push |
| E2E | Playwright (Chromium; WebKit for mobile Safari smoke tests) | User journeys in §4 at 1440 px and 360 px | Every push (local build) and nightly (staging) |
| Visual | Playwright `toHaveScreenshot` | 10 key screens compared with prototype baselines | Every push |
| Accessibility | `@axe-core/playwright` + Lighthouse CI | No serious or critical axe issues; Lighthouse a11y ≥ 95 | Nightly; gate at P12.4 |
| Email | Mailpit locally; Resend test addresses on staging | Templates render; links work; idempotency | Push (Mailpit), nightly (staging) |
| Payments sandbox | PayMongo test mode on staging | T1–T15 from payments.md | Before each phase exit, P7–P8 |
| Load | k6 | Dashboard, directory, reports, resident home at 50 virtual users | P12.5 |

## 2. Fixtures and data

- **Seed:** `supabase/seed.sql`, ported from `prototype/lib/seed.ts`, deterministic, with the same story: Maria Clara Santos (Granada) owes Oct and Nov, 4 applications are pending, a sound system is overdue, there is a paid conflict booking, and a test-mode equipment booking.
- **Clock:** `APP_FIXED_NOW=2026-11-10T09:30+08:00` in unit, integration and e2e runs. It is **never** set on staging or production; boot fails if it is.
- **Users:** the seed creates the Auth users `admin@seed.test` and `maria@seed.test`, plus 2 other residents, with known passwords. They exist only locally and in CI.
- **Money:** assertions always compare **centavos**, never formatted strings, except in the UI tests.

## 3. RLS matrix (pgTAP)

For each table × role (`anon`, `pending`, `resident_A`, `resident_B`, `inactive`, `admin`, `service_role`), assert select, insert, update and delete against the policy in [data-model.md §4](./data-model.md#4-rls-policies). The generator script `supabase/tests/rls_matrix.sql` builds the cases from one table so none are missed.

The minimum must-fail cases:
- `resident_A` reads `resident_B`'s payments, reservations, feedback or ID objects;
- `pending` reads announcements or anyone's payments;
- `inactive` reads their own payments;
- `authenticated` updates or deletes `activity_log` or `payments`;
- anyone other than admin inserts announcements;
- `authenticated` touches `payment_attempts`, `webhook_events` or `payment_challenges`.

## 4. E2E scenarios

| # | Journey | Covers |
| --- | --- | --- |
| J1 | Apply with ID images → confirm via Mailpit link → see application timeline | C02, C03 |
| J2 | Officer verifies the application → resident signs in → home shows the first dues month | A06, C01, C06 |
| J3 | Sign in with username, email and phone; wrong portal; throttle on the 6th failure | A01, C01 |
| J4 | Forgot password with the 6-digit code from Mailpit; reused code fails | C04 |
| J5 | Resident pays October dues: code → (stubbed) checkout → webhook fixture → receipt → balance drops | C10, C11, C13, C23 |
| J6 | Officer records Maya payment for November → receipt dialog prints 2 copies | A12, A13, A15 |
| J7 | Officer edits an `ADM-` receipt (diff logged); `PM-` edit refused | A14 |
| J8 | Directory: unpaid + highest balance + street chip → CSV download row count | A03 |
| J9 | Dues & rates: change 3 rates across 2 pages → review → save | A17 |
| J10 | Reserve Clubhouse 15:00–18:00 (₱800) → pay → approved; second resident paying an overlap → conflict | C14–C16, A18 |
| J11 | Borrow 2 tents when 2 are free while another session takes 1 → one gets `payment_review` | C17, C18 |
| J12 | Officer pickup (within dates), return; overdue item blocks future availability | A20, C19 |
| J13 | Incident with 3 photos → IR ref → officer replies → resident sees the reply; email E9 sent once | C20, C21, A22 |
| J14 | Announcement publish → resident home shows it → archive hides it | A21, C09 |
| J15 | Notifications: new payment shows unread → mark all read → 0 | A24, C22 |
| J16 | Reports: each view loads; custom range error; CSV totals equal the exact-table totals; PDF has the tables | A25–A31 |
| J17 | Community summary prints; outstanding equals the sum of standings | A32 |
| J18 | Deactivate a resident while their tab is open → next navigation is bounced | A09 |
| J19 | ⌘K: officer finds a homeowner by house number; resident search action returns 403 | C25 |
| J20 | Mobile 360 px: drawer, bottom bar (4 items), month tiles in two rows, no horizontal scroll on every route | C25 |

In local and CI runs, PayMongo is replaced by a **contract stub** (an HTTP server that implements create/retrieve checkout and sends signed webhooks with the test secret). On staging, J5, J10 and J11 run against the real PayMongo test mode nightly.

## 5. CI gates (GitHub Actions)

```text
install (pnpm, frozen lockfile)
→ typecheck → lint → unit
→ supabase start → db lint → pgTAP → integration + concurrency + webhook
→ next build → Playwright (E2E + visual) against `next start` + local Supabase + PayMongo stub
→ types drift check (supabase gen types == committed)
→ secret scan (gitleaks)
```

A merge to `main` needs everything green. Nightly on staging: the E2E subset with real Resend test addresses and the PayMongo sandbox, axe, and the backup freshness check.

## 6. Phase exit evidence

Every phase exit in [todo.md](./todo.md) attaches:
- the CI run link;
- the Playwright report;
- for P7, P8 and P12, the sandbox or live payment IDs with the matching receipt numbers;
- the SQL check outputs for the numbers shown on the dashboard and in reports.

No phase is closed on screenshots alone (HANDOFF §8.1).

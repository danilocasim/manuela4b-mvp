# Risk register

Review this at every phase exit check in [todo.md](./todo.md). L = likelihood, I = impact (H/M/L). Close a risk only when its trigger can no longer happen, or the mitigation has been verified.

| # | Risk | L | I | Mitigation | Owner | Trigger / signal | Status |
| --- | --- | :-: | :-: | --- | --- | --- | --- |
| R1 | The single Coolify server (`localhost`) can't run Supabase on top of its 7 apps | M | H | P1.1 capacity check with Sentinel; put production Supabase on a second server if needed | Dev | Peak RAM over 80%, or Supabase components restarting | Open |
| R2 | One server is a single point of failure; there is no high availability | M | H | Daily S3 backups, a quarterly restore drill, documented RTO (target 4 h) and RPO (24 h, with PayMongo re-fetch to recover payments) | Owner | Server unreachable alert | Accepted (MVP) |
| R3 | The legacy exposed secrets (PayMongo, Gmail) are reused or not rotated | M | H | P0.4 rotation before anything else; new values only in Coolify | Owner | A key that works against an old value | Open |
| R4 | Resend domain verification or DNS delays block Phases 2 and 5 | M | M | Start P2.2 the day DNS access exists; use Resend test addresses in the meantime | Owner/Dev | Domain stuck in Pending more than 48 h | Open |
| R5 | Auth emails land in spam (new domain, no reputation) | M | H | Sending subdomain, aligned SPF/DKIM/DMARC, no tracking links, deliverability test (P2.6), invites in batches | Dev | Spam placement in any test inbox | Open |
| R6 | The Coolify Supabase template's variable names differ from the plan | M | L | Verify them in the Environment Variables tab (P1.4); add missing `GOTRUE_*` through Edit Compose | Dev | Settings not reflected in `/auth/v1/settings` | Open |
| R7 | Updating the Supabase template overwrites compose edits (templates, SMTP keys) | L | M | Keep the compose diff in `web/docs/supabase-compose-overrides.md`; re-apply and re-test after each template update | Dev | Branded emails revert to defaults | Open |
| R8 | The PayMongo API version (v1 vs v2) or the refund event names differ from the docs | M | M | Decision O7, then a sandbox contract test before P7.2; the reconciler doesn't depend on any one event | Dev | Webhook types not recognized | Open |
| R9 | Payment settlement bugs: double credit or lost payments | L | H | Persist before calling, unique constraints, idempotent settlement, re-fetch, reconciler, T1–T15 test matrix | Dev | A PayMongo payment with no receipt, or two receipts for one checkout | Open |
| R10 | RLS gap leaks one resident's data or IDs to another | L | H | RLS matrix test (testing.md §3), private buckets, service role isolated in one module, security review (P12.3) | Dev | Any matrix failure | Open |
| R11 | Legacy data doesn't match the code-derived schema (HANDOFF §1 caveat) | H | M | P11.1 `inspect.ts` fails on missing columns; owner-signed mapping (P11.2); fix lists | Dev/Owner | `inspect.ts` failures | Open |
| R12 | Legacy balances don't reconcile, because of the archived-receipt correction and rate history not being kept | H | M | Per-household reconciliation report with explained differences; owner sign-off; communicate to residents before go-live | Owner | Unexplained differences | Open |
| R13 | Residents can't get back in after migration (no password, old email) | M | M | Invite emails, Forgot password, officer temporary password (A09), help-desk script for officers | Owner | Support requests in hypercare | Open |
| R14 | Open owner decisions (O2–O11) stall the build | M | M | Defaults in decisions.md let work continue; the owner reviews them weekly | Owner | Decision still open past its "Blocks" phase | Open |
| R15 | Scope creep beyond prototype parity (chat, SMS, auto reminders, OAuth) | M | M | Out of scope in architecture §1; every change goes through decisions.md | Owner | New feature requests during build | Open |
| R16 | Personal accounts own critical services (Coolify, GitHub, Resend, PayMongo) | M | H | P0.3: HOA mailbox owns everything; members invited; access list kept | Owner | Any service owned by an individual | Open |
| R17 | Next.js 16 / `@supabase/ssr` API changes during the build | L | M | Pin exact versions; upgrade deliberately with the CI suite | Dev | Deprecation warnings in the build | Open |
| R18 | A Server Action body limit or an upload size breaks ID or photo uploads | L | M | Signed upload URLs (D15); size tests in P4.7 and P5.2 | Dev | Upload 413 errors | Mitigated by design |
| R19 | Time zone bugs around midnight and the 10th (due vs unpaid) | M | M | One `now()` source in `Asia/Manila`; boundary unit tests (P3.5) | Dev | Status changes at the wrong hour | Open |
| R20 | Backups run but can't be restored | L | H | Restore drills (P1.7 listing; P12.6 full); missing-backup alerts | Dev | Restore drill fails | Open |
| R21 | Officer pages ship the whole snapshot (D18); it grows by about 1,000 payments a year, so page size and render time grow with it | M | M | Cluster workers (D23); cached balances; measure `/admin` size and the P12.5 load check every quarter; move the ledger and reports to server-side aggregates before payments pass about 5,000 rows | Dev | `/admin` over 1.5 MB uncompressed, or the dashboard p95 over 1 s at normal load | Open |

# Legacy migration and cutover

This is the spec for todo Phase 11 and the cutover in P12.8. The source is the legacy PHP/MySQL system described in [HANDOFF.md](../../docs/HANDOFF.md) §2–§4 and §8.3.

**Caveat (HANDOFF §1):** the legacy table descriptions were derived from the code, not from a verified live schema. Every column name marked `[verify]` must be confirmed against the real dump in P11.2 before any script is written.

## 1. Inputs (owner provides, P11.1)

| Item | Format | Handling |
| --- | --- | --- |
| MySQL dump of the live database | `mysqldump --single-transaction --routines` `.sql` (or `.sql.gz`) | SHA-256 recorded at handover; kept only in an encrypted working directory; deleted after go-live + 90 days (or per decision O5) |
| ID document uploads | Folder copy | Same handling; never committed |
| Incident photo uploads | Folder copy | Same |
| Avatars | Folder copy | Same |
| Live PayMongo dashboard export of recent payments | CSV | To reconcile in-flight legacy payments at cutover |

The import scripts read a **local MySQL restored from the dump** (`docker run mysql:8`), never the live server.

## 2. Entity mapping

| Legacy (HANDOFF §8.3) | New table(s) | Key rules |
| --- | --- | --- |
| `homeowners` | `homeowners` (+ `legacy_id`) | `block` → `street` enum (the seven fruit streets; unknown values stop the import and go on a fix list); `lot` → `house`; `monthly_due` → `monthly_due_centavos` (×100, integers only); `dues_start_date` → `dues_start` (first of month); status `pending`/`active`/`inactive`; archive flag → `archived_at` + `prev_status` `[verify]` |
| `homeowners` ownership, household, emergency columns `[verify]` | `homeowners.ownership`, `emergency_*`, `household_members` | Only when the columns exist (HANDOFF A08) |
| `users` | `auth.users` (via the admin API) + `profiles` | Role `admin` → `profiles.role = 'admin'`; `homeowner`/`resident` → `resident`; username → `profiles.username` (citext, collisions go on a fix list); contact → `phone_e164` (normalized; duplicates go on a fix list) |
| `user_identities` (Google links) | **Not migrated** | OAuth was removed (D3) |
| ID file references `[verify]` | `applications.id_front_path`, `id_back_path` + objects in `id-documents` | Path map `legacy_path → bucket/object`; a missing back image stays null (legacy-allowed) |
| `payments` | `payments` (+ `legacy_id`) | `period_covered` → `period`; amount ×100; `PM-`/`ADM-` receipt numbers **kept** (unique; duplicates go on a fix list); method `gcash`/`maya`/`paymaya`→`maya`, `cash`/`other` kept as legacy; dated rows → `paid`; undated → `pending`; archived → `archived_at` (still counted, a deliberate correction of HANDOFF §7) |
| `reservations`, `reservation_payments` | `reservations` | Facility aliases: Basketball/Badminton Court → `court`; Tennis Court → `tennis` (venue `court`); Clubhouse → `clubhouse`. Slot = date + start/end hours in Asia/Manila. A 50%-paid legacy booking is imported with its **actual paid amount** and flagged `legacy_partial` in `activity_log`. No new partial payments are possible (D10). Rejected rows stay `rejected`, never shown as "Cancelled". |
| `equipment_resources` | `equipment` | `rate` unset → `rate_centavos` null (not bookable); 0 → free |
| `equipment_bookings`, `equipment_booking_items` | Same names | States and finance states map one to one (HANDOFF §4.1); snapshots kept; `checked_out` past `end_date` stays checked out (it holds stock) |
| `announcements` | `announcements` | Poster → an officer's `auth.users` id, or a placeholder "Imported" officer |
| `resident_feedback`, `resident_feedback_photos` | `feedback`, `feedback_photos` | Keep `IR-` refs; incident fields; one reply; archive flags |
| `activity_log` | `activity_log` | Actor mapped by user; unknown actor → null with `text` prefixed `[legacy]` |
| `notification_reads` | `notification_reads` | Optional; default `read_until = cutover time` |
| `otp_codes`, `password_resets`, `login_attempts` | **Not migrated** | Active tokens and sessions are never carried over (HANDOFF §8.3) |
| `dues_reminder_runs`, `dues_reminder_log` | `activity_log` (`type = 'reminder'`) | Only the verified historical rows |

## 3. Import order and mechanics

1. Restore the dump to local MySQL, then run `scripts/import-legacy/inspect.ts`, which prints row counts and column lists for every mapped table and **fails if any `[verify]` column is missing**.
2. Open the tunnel to the target Supabase ([coolify-setup.md](./coolify-setup.md#db-tunnel)), then run the scripts in this order, each **idempotent** (upsert on `legacy_id`):

   ```
   01-homeowners.ts → 02-users-and-profiles.ts → 03-applications-and-ids.ts → 04-payments.ts
   → 05-facilities.ts → 06-reservations.ts → 07-equipment.ts → 08-equipment-bookings.ts
   → 09-announcements.ts → 10-feedback.ts → 11-activity.ts → 12-counters.ts
   ```

3. `12-counters.ts` sets `receipt_counters` to `max(ADM-YYYY-NNNN)` per year, and does the same for `IR-` and `EQ-`, so new numbers continue the legacy sequences.
4. The files step uploads objects with the service role into their final private paths, then writes the paths. `md5` is checked against the source.
5. Every script writes a JSON summary to `scripts/import-legacy/out/<run-id>/`: source rows, inserted, updated, skipped, and the fix list.

## 4. Accounts (D13, decision O9)

1. `auth.admin.createUser({ email, email_confirm: <O9 rule>, user_metadata: {} })` with **no password**. `profiles` is linked to the imported homeowner.
2. Officers are created first and invited first (pilot).
3. Residents are invited in batches of at most 50 per hour with `auth.admin.inviteUserByEmail(email, { redirectTo: <app>/auth/confirm?next=/settings/set-password })`, which sends E3 through Resend SMTP. Raise `GOTRUE_RATE_LIMIT_EMAIL_SENT` only for the invite window.
4. Residents who miss the invite use **Forgot password** (C04). It works the same.
5. Homeowners without an email (paper-only) keep their homeowner record without an Auth user. An officer can add the email later.

## 5. Reconciliation (P11.3 and the cutover)

| Check | SQL / method | Pass when |
| --- | --- | --- |
| Row counts | Source vs target per table (minus the documented skips) | Equal, with every skip on the fix list |
| Household balance | Legacy calculation (HANDOFF `homeowner_helpers.php` rules) vs `standing()` | Equal for 100% of households, or the difference is explained (the archived-receipt correction is listed per household) |
| Receipts | `count(distinct receipt_no) = count(*)` | Equal |
| Money totals | Sum of paid amounts by year and method | Equal to the centavo |
| Bookings | Future approved reservations; open equipment bookings and their stock | Equal; no exclusion violations on import |
| Files | Object count and sampled md5 | Equal |
| Access | 20 random ID objects: admin can read, another resident can't | Pass |

The owner signs the reconciliation report (`out/<run-id>/report.md`) at P11.6 and again at cutover.

## 6. Cutover runbook (P12.8; HANDOFF §10)

| T | Step | Who |
| --- | --- | --- |
| T−7 d | Announce the maintenance window (banner on the legacy site + email); freeze legacy code | Owner |
| T−1 d | Dress rehearsal (P11.6) on staging with yesterday's dump; time it | Dev |
| T−0 | Put legacy into **read-only / maintenance**: disable new checkouts and writes | Dev |
| T+0:10 | Drain legacy PayMongo sessions: wait out open checkouts (or ≤ 30 min); keep the legacy webhook endpoints **up** so late settlements land | Dev |
| T+0:40 | Take the final legacy backup (dump + files) and record checksums | Owner/Dev |
| T+0:50 | Run the import into **production** (scripts 01–12 + files) | Dev |
| T+1:30 | Reconcile (§5); owner reviews | Dev + Owner |
| T+2:00 | **Go / no-go.** Go: point the PayMongo **live** webhook to the new app; switch DNS / announce `app.<domain>` | Owner |
| T+2:10 | Smoke tests: officer signs in, resident signs in, a small live payment and refund (P12.2), invite batch 1 | Dev + Owner |
| T+1 d → T+14 d | Hypercare (P12.9). Legacy stays read-only for lookups. Legacy payments that arrive late are imported with the delta script | Dev |

## 7. Rollback

- **Before go (T+2:00):** stop and keep using legacy (re-enable writes). Nothing in production has been used by residents yet.
- **After go:** don't restore old snapshots over new data (HANDOFF §10). Fix forward. If the new app has to be taken offline, put it in maintenance mode and keep the PayMongo webhook endpoint running so payments still settle into the ledger. Any payments taken during the incident are reconciled from the PayMongo export.

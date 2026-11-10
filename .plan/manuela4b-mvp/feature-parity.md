# Feature parity checklist

Every prototype feature (from `prototype/README.md`) is mapped to the MVP route, the data it uses, the task that delivers it and the acceptance check.

- A feature is **at parity** when its acceptance check passes on staging and the screen matches the prototype at 360 px and 1440 px.
- Tick the box when that happens.
- A row changes only through a new entry in [decisions.md](./decisions.md).

Legend: **RPC** = Postgres function ([data-model.md §5](./data-model.md#5-postgres-functions-rpc)); **SA** = Server Action; **RH** = Route Handler.

## Admin

| ✓ | ID | Feature | Route | Data / mechanism | Task | Acceptance |
| --- | --- | --- | --- | --- | --- | --- |
| [ ] | A01 | Officer sign-in | `/admin/login` | SA identifier resolver + `signInWithPassword`; role guard | P5.1 | Resident at the admin portal is refused; officer reaches `/admin` |
| [ ] | A02 | Dashboard | `/admin` | `homeowners`, `v_period_paid`, `reservations`, `payments`, `feedback` → `lib/domain` | P6.1 | KPIs equal SQL checks; street board tiles link to profiles |
| [ ] | A03 | Homeowner directory | `/admin/homeowners` | Server-side filter/sort before paging; CSV RH | P6.2 | Unpaid + highest balance matches SQL; CSV rows = filtered total |
| [ ] | A04 | Add homeowner record | `/admin/homeowners/new` | SA insert + duplicate checks | P6.3 | Duplicate name+address / email → field error; no login created |
| [ ] | A05 | Edit homeowner | `/admin/homeowners/[id]/edit` | SA update; reactivation → `dues_start` = current month | P6.3 | Activity diff row; pending not activatable here |
| [ ] | A06 | Verify applications | `/admin/applications` | RPC `approve_application`; signed ID URLs; E8 | P6.4 | Status active; E8 delivered; ID view logged |
| [ ] | A07 | Homeowner profile | `/admin/homeowners/[id]` | Standing via `lib/domain`; payments list; timeline | P6.5 | Balance and streak equal SQL; receipts listed |
| [ ] | A08 | Household and emergency details | Profile → Household dialog | SA on `homeowners` + `household_members` | P6.5 | Saved and logged |
| [ ] | A09 | Status and temporary password | Profile → ⋯ menu | RPC status + Auth ban; admin API password | P5.6, P6.5 | Deactivated session bounced; temporary password shown once |
| [ ] | A10 | Archive / restore homeowner | Directory, profile | RPC `archive_homeowner` + ban | P6.2 | Restores the previous status; ledger untouched |
| [ ] | A11 | Activity history | `/admin/homeowners/[id]/activity` | `activity_log` ∪ payments ∪ reservations; 25/page | P6.6 | One entry per recorded payment |
| [ ] | A12 | Payment register | `/admin/payments` | Filters, 20/page, CSV, archive (visibility only) | P7.6 | Archived receipts still count toward balances |
| [ ] | A13 | Record wallet payment | Payments / profile → Record payment | RPC `record_admin_payment` | P7.6 | Amount = remaining; concurrent double-record → one receipt |
| [ ] | A14 | Edit payment | Payment row → Edit | RPC `edit_payment` | P7.6 | `PM-` locked; diff logged |
| [ ] | A15 | Receipts | Receipt dialog (print/PDF) | `payments`, `reservations` | P7.7 | 1/2 copies; amount in words; prints with data |
| [ ] | A16 | Manual reminder | Profile → Remind; payments → send icon | SA + E7 (Resend) | P7.8 | Email lists open months + total; logged |
| [ ] | A17 | Dues & rates | `/admin/dues` | RPC `set_monthly_dues` | P6.7 | Cross-page review; ≥ 0 only; one log row per change |
| [ ] | A18 | Facility bookings | `/admin/bookings` (Court & Clubhouse) | Occupancy from `holds_slot`; RPC approve/reject | P8.3 | Approve into a taken slot → conflict dialog |
| [ ] | A19 | Equipment inventory | `/admin/bookings?tab=inventory` | RPC `set_equipment` | P8.4 | Stock below peak refused; enable needs stock + rate |
| [ ] | A20 | Equipment bookings | `/admin/bookings?tab=equipment` | RPC `equipment_transition`; Refresh payment | P8.6 | Pickup only within dates; overdue holds stock; refund recorded |
| [ ] | A21 | Announcements | `/admin/announcements` | SA insert/archive | P9.1 | Residents see only non-archived posts |
| [ ] | A22 | Feedback & incidents inbox | `/admin/feedback` | SA status/reply/archive; E9 | P9.3 | Incident fields shown; one reply email |
| [ ] | A23 | Settings | `/admin/settings` | Password change, photo | P5.5 | Old password rejected after change |
| [ ] | A24 | Notifications | Bell drawer | Union feed + `notification_reads` | P9.4 | Unread count correct; mark-all-read is per user |
| [ ] | A25 | Report: Overview | `/admin/reports` | `lib/analytics` over filtered rows | P10.1 | KPIs equal SQL |
| [ ] | A26 | Report: Collections | `?view=collections` | Same | P10.1 | Days/weeks/months totals equal CSV |
| [ ] | A27 | Report: Payment timing | `?view=timing` | Settlement definition (day 10) | P10.1 | Late counts equal SQL on seed |
| [ ] | A28 | Report: Reservations | `?view=reservations` | Test money separate | P10.1 | Test-mode money excluded from net |
| [ ] | A29 | Report: Feedback | `?view=feedback` | | P10.1 | Resolution rate equals SQL |
| [ ] | A30 | Report: Forecast | `?view=forecast` | 3-month moving average, MAE/MAPE | P10.1 | Backtest table equals the computed values |
| [ ] | A31 | Report tools | All views | Presets, custom, street, CSV, print, states | P10.2, P10.5 | Error → Retry; PDF contains the tables |
| [ ] | A32 | Community summary | `/admin/reports/summary` | Actual household rates | P10.3 | Outstanding = Σ standing balances |

## Resident and shared

| ✓ | ID | Feature | Route | Data / mechanism | Task | Acceptance |
| --- | --- | --- | --- | --- | --- | --- |
| [ ] | C01 | Resident sign-in | `/login` | Identifier resolver; throttle | P5.1 | Username, email and phone all work; 6th failure throttled |
| [ ] | C02 | Apply for an account | `/register` → `/application` | `signUp`, signed ID uploads, E1 | P5.2 | Confirm link → application timeline; IDs private |
| [ ] | C03 | Terms & privacy | `/terms`, register step 3 | `applications.terms_version` | P5.2 | Consent recorded with version and time |
| [ ] | C04 | Forgot password (6-digit code) | `/forgot-password` | `resetPasswordForEmail` + `verifyOtp(recovery)`; E2 | P5.4 | Code single-use, 10-min expiry, same response for unknown emails |
| [ ] | ~~C05~~ | ~~Linked Google account~~ | — | **Removed** (D3) | — | No OAuth endpoints or UI |
| [ ] | C06 | Resident home | `/home` | Standing, bookings, payments, feedback, announcements | P6.8 | Balance equals the admin profile |
| [ ] | C07 | Profile details | `/profile` | `update_my_profile()`; email change via E4 | P6.9 | Forged homeowner id rejected |
| [ ] | C08 | Profile photo | `/profile` | Signed upload to `avatars` | P5.5 | >2 MB rejected |
| [ ] | C09 | Community updates | `/home`, `/profile#updates` | `announcements` (RLS) | P9.1 | Archived posts hidden |
| [ ] | C10 | Dues standing | `/dues` | `lib/domain` standing; month tiles (Jan–Dec) | P6.8 | Tiles and table equal SQL |
| [ ] | C11 | Pay monthly dues | `/dues` → PayMongo | Attempt → checkout → webhook | P7.2–P7.4 | T1–T3, T9, T13 in payments.md |
| [ ] | C12 | Archive own receipts | `/dues` → Receipts | `set_my_receipt_archived()` | P6.8 | Balance unchanged |
| [ ] | C13 | Payment email code | Every Pay | `payment_challenges` + E5 | P7.1 | Cooldown, attempts, single use; free bookings skip it |
| [ ] | C14 | Facility availability | `/reserve` | Occupying rows per venue | P8.1 | Court blocks tennis; unpaid pending doesn't block |
| [ ] | C15 | Reserve a facility | `/reserve` | RPC `create_reservation`; full payment (D10) | P8.2 | 15:00–18:00 = ₱800; no 50% option anywhere |
| [ ] | C16 | My reservations / pay later | `/reserve` (list) | Pay now → checkout; receipts | P8.2 | Conflict message shown when the slot was lost |
| [ ] | C17 | Equipment availability / cart | `/equipment` | RPC `book_equipment` (peak per day) | P8.5 | Last-unit race → one success |
| [ ] | C18 | Equipment checkout | `/equipment` → PayMongo | Attempt → checkout → webhook | P8.5 | `payment_review` when stock is gone after payment |
| [ ] | C19 | Equipment history / cancel | `/equipment` (list) | RPC `equipment_transition` | P8.6 | Paid cancel → `cancel_requested` / `refund_due` |
| [ ] | C20 | Suggestions and concerns | `/feedback` | Insert own; history; archive | P9.2 | HOA reply visible |
| [ ] | C21 | Incident reports | `/feedback?type=incident` | IR ref; ≤5 photos via signed upload | P9.2 | 6th photo refused; photos private |
| [ ] | C22 | Resident notifications | Bell drawer | Feed + read cursor | P9.4 | Categories filter; mark-all-read |
| [ ] | C23 | Receipts / printing | Receipt dialog | Own receipts only (RLS) | P7.7 | Another resident's receipt id → not found |
| [ ] | C24 | Settings / sign out | `/settings` | Password change; sign out | P5.5 | Cookies cleared on sign-out |
| [ ] | C25 | Navigation and accessibility | App shell, ⌘K palette | Sidebar, drawer (≤900 px), 4-item bottom bar, skip link | P3.1, P10.4 | Keyboard-only run; palette search is admin-only on the server |

## Prototype-review decisions to keep (regression list)

| ✓ | Behaviour | Check |
| --- | --- | --- |
| [ ] | No Google sign-in anywhere | `grep -rni google web/app web/components` → only the font import |
| [ ] | No 50% downpayment | `grep -rn "50%" web/app web/components` → CSS only |
| [ ] | Month tiles show Jan…Dec (two rows of six at ≤720 px) | Visual test at 360 px |
| [ ] | Hamburger only at ≤900 px; drawer has ✕ and returns focus | Playwright at 1280 and 820 px |
| [ ] | Bottom bar has 4 items, no "More" | Playwright at 360 px |
| [ ] | Bell badge sits off the bell icon | Visual test |
| [ ] | ⌘K / Ctrl+K palette; trigger in the top bar, icon-only on phones | Playwright keyboard test |
| [ ] | Print/PDF includes chart colours and the expanded "Exact figures" | `page.pdf()` text contains the table headers |

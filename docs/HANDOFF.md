# Manuela 4B MIS — Feature Inventory and Migration Handoff

**Reviewed:** 2026-11-10. **Scope:** current active repository, not a certification of the deployed InfinityFree copy. Walang application code, database, credentials, o deployment na binago.

**Recommendation:** full-stack Next.js modular monolith + Supabase PostgreSQL/Auth/Storage, hosted on a Node-capable platform. Preserve the admin/resident workflows and current green Bootstrap/Inter identity. Separate the migration from the existing PHP deployment.

## 1. How to use this handoff

- Sections 2–7 describe **existing implementation**, including limitations. Source references use `path:line` or `path:start-end`.
- Sections 8–11 are **proposed target design and implementation plan**, not features already shipped.
- A feature is counted only when an active handler or UI implementation supports it. Unlinked/legacy endpoints are identified separately.
- Two independent read-only subagent checks covered admin and client/shared routes; the main session checked integrations, important rules, and selected source evidence.
- Backups, vendor internals, resident uploads, real SQL dumps, database credentials, OAuth credentials, and local secret stores were not used as feature sources. Table descriptions are code-derived, **not a verified live schema**.
- **Do not deploy this Markdown file to InfinityFree.** Transfer actual credentials through an access-controlled secret manager, never this file, chat, source control, or client-side code.

## 2. Current system and business rules

| Area | Current behavior / handoff rule | Evidence |
| --- | --- | --- |
| Stack | Plain PHP, MySQL/mysqli, vanilla JavaScript, Bootstrap 5.3, Bootstrap Icons, Chart.js; PHPMailer for SMTP. XAMPP local / InfinityFree shared PHP hosting. | Project instructions; `includes/header.php:36-52`; `includes/auth_helpers.php:343-367` |
| Roles | `admin` and resident portal users; registration stores role `homeowner`; shared navigation also recognizes legacy `resident`. No separate staff/super-admin permission model was found. | `register.php:116-124`; `includes/sidebar.php:58-80,119-214` |
| Resident lifecycle | New application is `pending`; admin approval activates it. Active/inactive status is distinct from archive state. Password login requires active status. | `register.php:137-156`; `login.php:80-96`; `Admin/homeowner_action.php:84-96` |
| Address | Streets: Duhat, Santol, Mansanas, Granada, Guyabano, Atis, Ubas. `block` stores street; `lot` stores house number. Preserve legacy values rather than inventing a new address. | `includes/homeowner_helpers.php:4-25`; `register.php:140-148` |
| Dues | Default ₱250 per homeowner/month. Code supports per-homeowner `monthly_due` overrides. Billing begins at `dues_start_date`, falling back to creation month, through the current month. | `config/init.php:62`; `includes/homeowner_helpers.php:107-168`; `settings.php:18-65` |
| Billing / timing | A billing month is settled when cumulative applicable payments reach its due amount. Analytics uses day 10 as due date. Unpaid and partly paid bills are not fully settled late bills. | `includes/analytics_billing.php:4-59`; `includes/analytics_settlements.php`; `docs/redesign-plan.md:23-30` |
| Payment channels | GCash and Maya only for current checkout and manual recording; PayMongo API name for Maya is `paymaya`. Legacy display labels do not authorize other payment channels. | `resident/create_checkout.php:81-95`; `includes/payment_recording.php:5-11` |
| Facilities | Intended domain is Court and Clubhouse. Current config/UI also exposes **Tennis Court**, sharing the Court venue; Basketball/Badminton Court names are legacy aliases. Preserve imported history; resolve new-booking options before rebuilding. | `config/facilities.php:13-18`; `includes/availability.php:12-59`; `Admin/Reservations.php:16` |
| Facility schedule | 06:00–22:00; hour-aligned bookings, at least one hour. ₱200/hour before 16:00, ₱300/hour from 16:00. Mixed-rate bookings sum each hourly segment. | `config/facilities.php:3-11`; `resident/reservations.php:58-97` |
| Facility occupancy | `hold_minutes=0`: unpaid pending requests do not hold a slot. Non-rejected bookings block when paid **or approved**. Auto-approval follows confirmed payment if there is no approved conflict. | `includes/availability.php:72-139` |
| Equipment | Configurable catalog, not fixed demo stock. Daily inclusive dates; quantity × daily rate × inclusive days. Zero rate = free; unset rate = unavailable. | `includes/equipment_inventory.php:36-66,123-196` |
| Currency/time | PHP currency; gateway amounts in integer centavos; local business timezone Asia/Manila. | `config/init.php:3-4`; `resident/create_checkout.php:68-85`; `includes/equipment_inventory.php:31-33` |

## 3. Admin-side feature inventory

### 3.1 Access, dashboard, and homeowner management

| ID | Feature | Implemented actions / details | Source |
| --- | --- | --- | --- |
| A01 | Admin sign-in | Dedicated admin wrapper over shared login; username/email/PH phone + password; role mismatch rejected; throttling; Google sign-in path when configured. Phone login does not send SMS. | `Admin/login.php`; `login.php:6-169`; `oauth_start.php`; `oauth_callback.php` |
| A02 | Dashboard | Attention links for pending registrations, unpaid dues and messages; Add Homeowner / Manage Dues / Post Announcement shortcuts; homeowner/pending counts, month-to-date dues with same-days prior-month comparison, current-month unpaid amount/accounts, paid-vs-unpaid coverage, top-three follow-ups, four upcoming approved bookings, five recent payments, annual monthly-collections chart/exact table. No dashboard filters/export. | `Admin/Dashboard.php:36-155,169-363,415-437`; `Assets/js/admin-dashboard-analytics.js`; `includes/analytics_billing.php` |
| A03 | Homeowner directory | Non-pending directory and archive view; name/street/house search, seven-street filter, unpaid-only view, newest/balance sort, street counts, 30/page, filtered CSV, profile/edit links. Unpaid filtering/balance sorting currently happen after the paged query; CSV loads the full matching set. | `Admin/Homeowners.php:22-180,270-380` |
| A04 | Create homeowner record | Name, street/house/address/contact/email, monthly due and active/inactive status; duplicate name-address/email checks. Creates a homeowner record, **not a new resident login**. | `Admin/homeowner_create.php`; `includes/homeowner_helpers.php:172-189` |
| A05 | Edit homeowner | Edit details/rate/status; duplicate/email validation, linked account-name synchronization and activity log. Edit reactivation can reset dues start to the current month's first day. Pending-to-active must use the review queue. | `Admin/homeowner_edit.php:20-90,113-181` |
| A06 | Pending application verification | Oldest-first registered-applicant queue; contact/address/username and gated front/back ID preview; Verify & Accept activates and sets dues start to the current month's first day. Existing legacy applications without a back filename can pass; front file is required. No reject, re-upload request, search or pagination. | `Admin/pending_homeowners.php:12-77,131-205`; `Admin/homeowner_id_document.php` |
| A07 | Homeowner account view | Photo/identity/address/status, copyable contact/email, private ID previews, ownership/household/emergency details, balance/unpaid-month text, unpaid streak/recent-payment/paid-month percentage cards; Record Payment, manual reminder, edit/account actions and linked activity timeline. **No payment/reservation history list or receipt trigger is rendered on this profile.** | `Admin/homeowner_view.php:92-155,224-355,404-453`; `includes/homeowner_helpers.php:60-168` |
| A08 | Extra homeowner details | Save ownership type Owner/Tenant/Caretaker, emergency contact name/number and household members when supporting columns exist. | `Admin/homeowner_action.php:42-59` |
| A09 | Account controls | Set active/inactive; reset an existing linked resident password to a random temporary password shown once. Pending applications cannot be approved through this generic status action. | `Admin/homeowner_action.php:61-96` |
| A10 | Archive/restore homeowner | Soft archive stores previous status and makes account inactive; restore reinstates saved status. Related payments/reservations/feedback are not automatically cascade-archived. | `Admin/Homeowners.php:24-54`; `includes/archive_helpers.php` |
| A11 | Activity history | Read-only newest-first timeline combining recorded actions, dues payments and linked-user reservations; actor/date/type, 25/page; suppress duplicate recorded-payment activity. No search/date filter/export. | `Admin/homeowner_activity.php:24-205`; `includes/homeowner_helpers.php:60-94,193-218` |

### 3.2 Payments, bookings, inventory, and community operations

| ID | Feature | Implemented actions / details | Source |
| --- | --- | --- | --- |
| A12 | Payment register | Receipt/name search, street/method/date filters, live partial refresh, Clear, 20/page, filtered CSV, active/archive views; receipt for paid rows, reminder for undated pending rows, non-PayMongo edit and archive/restore. Paid/Pending here is derived from presence of a valid payment date, not provider verification. Archive CSV button is hidden. | `Admin/payments.php:25-140,180-290,330-470,500-612` |
| A13 | Admin-assisted dues recording | One unpaid month, non-future paid date, GCash/Maya, required wallet transaction reference and optional notes; transactional recheck, collector and generated `ADM-` receipt. Amount is the **full monthly rate**, not a configurable partial/remainder; no multi-month/advance option. Wallet payment must already be completed outside this form. | `Admin/record_payment.php:19-74,118-167`; `includes/payment_recording.php:21-82` |
| A14 | Edit payment | Edit covered month/date/amount/method/notes; row locking, validation and diff activity log. `PM-` PayMongo receipts and archived receipts are excluded; amounts 0.01–100000, non-future date, one active receipt per account/month under this edit rule. Legacy method choices remain for old records. Not a refund/void operation. | `Admin/edit_payment.php:20-185` |
| A15 | Receipts | Admin receipt access for dues/facility payments; shared printable/embedded receipt with one/two copies, amount in words, method/address and reservation/downpayment detail. Browser print supports Save PDF. | `Admin/view_receipt.php`; `receipt.php`; `includes/receipt_modal.php` |
| A16 | Manual email reminders | Per-homeowner unpaid-month reminder with total, plus legacy pending-payment reminder. Admin/POST/CSRF checks; SMTP send and activity log. **Automatic reminder scheduler in this checkout sends nothing.** | `Admin/send_reminder.php:28-205`; `Admin/homeowner_view.php`; `Admin/payments.php`; `includes/dues_reminder.php:1-20` |
| A17 | Monthly-dues settings | Per-homeowner rate manager: search/street filter, AJAX loading, 10/page client paging, review unsaved changes across pages; finite nonnegative rates and transactional save. `Admin/manage_dues.php` redirects here. No invoice generation, billed-period editor or rate-history ledger. | `settings.php:18-65,194-228,484-600,646-893`; `Admin/manage_dues.php` |
| A18 | Facility booking administration | Street/facility filters, live search modal and focused result, 20/page, active/archive view; approve/reject pending requests, archive/restore with resident-name snapshot, paid receipt; Spaces/Equipment/Inventory tabs. Approval checks approved conflicts. No create/edit/reschedule, date/status filter, list export, manual facility-payment recording or refund workflow. | `Admin/Reservations.php:12-177,246-395,455-686`; `includes/equipment_views.php` |
| A19 | Equipment inventory | Add/edit name/category/usable stock/daily rate/notes; enable/pause. Blank rate is unconfigured; zero enables free borrowing. Enabling requires positive stock and configured rate; reductions below peak committed demand rejected. Suggested names are not inventory; no item images/delete/history. Equipment schema must be installed separately. | `Admin/reservation_inventory.php`; `includes/equipment_inventory.php:20-66,123-150` |
| A20 | Equipment booking operations | Status/street/name-reference filters, 20/page, itemized saved prices/quantities/totals, overdue/refund markers; refresh payment, cancel before pickup, record all-item pickup/return. Pickup must occur within booking dates; overdue pickups hold stock. Paid cancellation marks refund due; no automatic refunds or partial handovers. | `Admin/equipment_bookings.php:6-81`; `includes/equipment_inventory.php:198-229`; `includes/equipment_payments.php:86-172` |
| A21 | Announcements | Create title/message, preview disclosure, immediate publication with poster/date; list and archive/restore. **No edit/search/scheduling/audience targeting/attachments/pagination.** Resident dashboard/profile and bell consume announcements. | `Admin/announcements.php:23-109,131-228`; `resident/dashboard.php`; `resident/profile.php` |
| A22 | Feedback/incident handling | Street/type filters, status-then-newest sorting, 20/page, live search, review message/photos, set `new`/`in_review`/`resolved`, save reply up to 5000 characters, archive/restore. Incident-specific location/date/urgency/reference fields are stored but **not rendered by the active admin review modal**; the dedicated incident renderer is unreferenced. One saved response, not threaded chat. | `Admin/feedback.php:35-190,199-300,320-375,480-505`; `includes/feedback.php`; `includes/incident_helpers.php`; `includes/incident_view.php` |
| A23 | Admin settings/security | Change own password with current-password reauthentication; admin photo upload; dues manager. Account/Google entry points depend on existing UI/provider configuration. | `settings.php:67-185,391-527`; `includes/connected_accounts.php` |
| A24 | Notifications | Bell/offcanvas, All/Payments/Bookings/Feedback/Other filters, up to 25 unified items, unread badge and mark-all-read; payments/bookings/feedback/registrations/activity and existing reminder-run rows. Persistent user read cursor; polling, not push. No individual read/search/pagination; some current queries include archived records and label incidents as suggestions. | `includes/sidebar.php`; `includes/notifications.php:38-335`; `includes/notifications_api.php` |

### 3.3 Reports and analytics

Current report UI: `Admin/analytics.php:10-18,79-175` → `Admin/api/analytics_finance.php` → `Assets/js/admin-analytics.js`.

| ID / report | Existing coverage |
| --- | --- |
| A25 / Overview | Dues received, current-month bill coverage, all unpaid dues, fully paid-late bills, approved venue bookings and feedback KPIs; collection change, four-plus-unpaid households, street/method/facility and operational follow-up insights. |
| A26 / Collections | Receipts over time with Days/Weeks/Months switch, partial-period indicators, weekday amounts/transaction counts, payment-method mix and exact tables. Historical manual/cash/other labels may appear; they are not new accepted checkout methods. |
| A27 / Payment timing | Full-settlement-after-day-10 definition; top-ten late leaders with bill count/average/maximum delay and profile links; On time / 1–5 / 6–10 / 11–20 / 21+ day buckets; street late shares; unpaid-bill-count groups, household balances including nonconsecutive gaps, and exact tables. |
| A28 / Reservations | Approved venue trends, facility share, monthly request/status counts; equipment quantities and booking-state counts, live gross/refunded/net money and separate test money; exact tables and inventory/empty-state actions. Short selected ranges use weeks; longer ranges use months. |
| A29 / Feedback | Monthly suggestions/concerns/incidents; handling-status counts/shares, total/open/incident count and resolution rate; exact tables. |
| A30 / Forecast | Three-month moving-average projection from completed months; recent actual-vs-estimate display, next-1/3/6-month totals, illustrative low/high bands, MAE/MAPE and backtest table with recent/all toggle. Insufficient history is distinct from zero forecast; estimates are not guaranteed receipts. |
| A31 / Report tools | Six-view switcher; preset/custom dates, street filter, explicit Apply/Reset; applied metadata; charts/exact tables; selected-report CSV; Print / Save PDF; loading/error/retry/empty states. Reservation default is last 12 weeks. KPI/report/profile links exist, but no active row-level record-drilldown UI. |
| A32 / Legacy report | Unlinked, directly reachable `Admin/report.php`: print/PDF community summary, nine metrics/insights and registration/status/street/facility/reservation/feedback/payment-method tables, with date/street/facility/status/category filters. Outstanding estimate hard-codes ₱250; do not substitute it for current analytics. |

**Metric boundaries:** current active roster/rates and dues-start dates are used for historical billing views; they do not reconstruct historical rate/status changes. Payment cutoff matters; an extra payment after a bill was already settled must not move its first settlement date. Equipment money uses first verified-payment cohort minus refunds known now, not a refund-date cash-flow ledger. Sources: `includes/analytics_billing.php:34-59`, `includes/analytics_settlements.php`, `includes/equipment_analytics.php:4-25`, `docs/redesign-plan.md:23-30,69-78`.

**Admin boundary/limitations:** management pages require an admin session; JSON/image routes reject unauthorized access. `Admin/view_receipt.php` is a login-only redirect, with ownership enforcement in `receipt.php`. Pending review has no rejection workflow. Manually created records changed to pending without a linked user can disappear from both directory and pending queue. The record-payment success link targets `#payment-<id>`, but the homeowner profile has no matching receipt list. Sources: `Admin/pending_homeowners.php:57-64`, `Admin/Homeowners.php:80`, `Admin/homeowner_view.php:306-353`, `Admin/record_payment.php:56-57`, `Admin/view_receipt.php`, `receipt.php`.


## 4. Client/resident and public/shared feature inventory

| ID | Feature | Implemented actions / details | Source |
| --- | --- | --- | --- |
| C01 | Entry and login | Root routes to login/admin/resident destination. Resident password login by username, email or PH contact number; wrong role/non-active accounts rejected. Account/IP throttles; no SMS authentication. | `index.php:1-16`; `login.php:15-169` |
| C02 | Resident application | Full name, username, email/contact, street/house number, password/confirmation and terms checkbox. Front and back ID required; JPG/PNG/WEBP; max 5 MB/file and 8 MB combined; private randomized storage; pending admin review. | `register.php:9-172` |
| C03 | Terms/privacy | Static terms/privacy content and navigation; signup requires checkbox. No persisted versioned consent record was found. | `terms.php`; `register.php:51-52` |
| C04 | Forgot/reset password | Email → six-digit code → verify → choose new password. Generic response for nonexistent accounts; resend/throttles/expiry/attempt limits; cleanup of reset records and session regeneration. | `forgot_password.php`; `verify_otp.php`; `reset_password.php`; `includes/otp.php` |
| C05 | Linked Google account | Connect/disconnect with password reauthentication; login only to an already linked identity, not automatic registration. State + PKCE; provider-verified email, uniqueness, one identity/provider per user. Conditional on provider configuration. | `oauth_start.php`; `oauth_callback.php:53-117`; `oauth_disconnect.php`; `includes/connected_accounts.php` |
| C06 | Resident home | Dues balance/unpaid months, upcoming reservations, recent payments/receipt modal, recent feedback and latest announcements with per-widget error handling. | `resident/dashboard.php:9-136,308-583` |
| C07 | Profile account | View identity/address/status/member-since; edit name/email/contact/address; synchronize account name; emergency contact and household information for active residents; activity recording. | `resident/profile.php:36-188,292-493` |
| C08 | Profile photo | Own avatar upload with MIME check, 2 MB cap and atomic replacement. | `resident/upload_photo.php`; `resident/profile.php` |
| C09 | Profile announcements | Read latest announcements on dashboard/profile; bell links to community updates. No standalone resident announcement management page. | `resident/dashboard.php`; `resident/profile.php`; `includes/notifications.php` |
| C10 | Dues standing | Monthly expected/paid/unpaid standing, amount outstanding, unpaid count/streak, month labels and payment history. No future-month checkout. Partial history is summed to determine settlement. | `resident/payments.php:7-88,217-405`; `includes/homeowner_helpers.php:107-168` |
| C11 | Pay monthly dues | Payment email OTP, choose one unpaid month, server-calculated remaining amount, PayMongo hosted GCash/Maya checkout, server verification/dues webhook, receipt and success/error handling. | `resident/create_checkout.php:13-138`; `resident/payment_success.php:154-229`; `resident/webhook.php` |
| C12 | Archive own receipts | Own payment archive/restore and archive view. **Current implementation excludes archived payments from financial standing**, so this is not merely a cosmetic hide action. | `resident/payment_archive.php:27-49`; `includes/homeowner_helpers.php:132-154` |
| C13 | Payment step-up email OTP | Masked destination, send/resend code, 10-minute authorization window, allowlisted continuation route; one successful checkout consumes verification. Applies to dues and facility checkout and the equipment pay action. | `resident/verify_payment.php:16-92`; `includes/payment_guard.php:23-46` |
| C14 | Facility availability | Calendar/month JSON and time-slot selection, shared-venue conflict checking, open hours/rate display. Other residents' identity details are not exposed by availability data. | `resident/availability.php`; `Assets/js/availability.js`; `includes/availability.php` |
| C15 | Facility reservation | Court/Clubhouse plus currently exposed Tennis Court; today/future date, hour-aligned time range; full or 50% downpayment; server total; serialized venue conflict recheck; pending booking/payment creation and PayMongo redirect. Payment OTP required. | `resident/reservations.php:20-250,766-1013` |
| C16 | Facility booking history/pay later | Own booking schedule/status/payment display, Pay Now for payable records, paid receipt, payment success/cancel feedback. No resident cancel/reschedule/archive handler was found. | `resident/reservations.php:643-740`; `resident/pay_reservation.php:20-134`; `resident/payment_cancel.php` |
| C17 | Equipment availability/cart | Active-resident gate; configured available catalog; inclusive pickup/return dates; quantities; availability across overlapping dates; itemized rate/total snapshots. Free booking confirms without OTP/provider. | `resident/equipment.php:14-72`; `includes/equipment_inventory.php:36-196`; `Assets/js/equipment.js` |
| C18 | Equipment checkout/reconciliation | Paid bookings wait for payment; email OTP before Pay; reuse a still-open checkout; refresh provider status; test/live labeling; verify reference/metadata/amount/currency/method/mode; distinguish refund and late-payment review states. | `resident/equipment.php:30-72`; `includes/equipment_payments.php:4-145` |
| C19 | Equipment history/cancellation | Own paginated booking history/detail; cancel unpaid/free booking or request paid cancellation. Active unpaid checkout must expire before stock is released. Paid/physical returns need officer handling; no resident automatic refund. | `resident/equipment.php:47-140`; `includes/equipment_inventory.php:198-229`; `includes/equipment_payments.php:155-172` |
| C20 | Suggestions and concerns | Submit category/subject/message, view own history/detail/status/admin response, archive/restore own submissions. No anonymous public submission or threaded chat. | `resident/feedback.php:19-207,236-390,519-629` |
| C21 | Incident reports | Incident category/date/location/urgency, generated `IR-` reference, optional up to five JPG/PNG/WEBP photos at 5 MB each; status/admin response/history. | `resident/feedback.php`; `includes/incident_helpers.php:7-233` |
| C22 | Resident notifications | Bell with announcements, own bookings/payments/activity/replies and existing reminder-log rows; category filters, unread state, mark-all-read. Not SMS/push/email delivery itself. | `includes/notifications.php:338-446`; `includes/notifications_api.php`; `includes/sidebar.php` |
| C23 | Receipts/printing | Own paid dues/facility records only; modal/embed/print, one/two copies, amount in words, wallet/address/schedule/reference and downpayment balance note. Equipment has itemized booking details, not this receipt type. | `receipt.php:12-60,112-186`; `includes/receipt_modal.php`; `includes/equipment_views.php` |
| C24 | Settings/security/logout | Current-password reauth to change password; minimum eight characters, confirmation/different-password check; connected-account link; logout/session clearing. | `settings.php:123-184`; `logout.php`; `oauth_disconnect.php` |
| C25 | Shared navigation/accessibility | Role-specific sidebar, desktop collapse memory, mobile topbar/drawer/bottom navigation, active labels, skip/focus/Escape behavior and payment-confirmation prompts. | `includes/sidebar.php`; `includes/footer.php:8-290` |

### 4.1 Lifecycle contracts to preserve

- Homeowner: `pending` → admin review → `active`; active/inactive changes and archive/restore remain explicit operations.
- Facility: request `pending` → confirmed payment → `approved` when conflict-free; admin can reject. Current 50% downpayment is recorded as `paid`, although a remaining balance still exists.
- Equipment physical/request states: `pending_payment`, `confirmed`, `checked_out`, `returned`, `cancel_requested`, `cancelled`, `payment_review`.
- Equipment financial states: `free`, `unpaid`, `paid`, `partially_refunded`, `refund_due`, `refunded`. A refunded-but-unreturned pickup still consumes inventory.
- Feedback: `new`, `in_review`, `resolved`, with independent archive state and saved admin response.
- Booking quantity accounting: use peak simultaneous allocation; overdue unreturned equipment continues holding units. Current pickup/return operates on all items in a booking together.

## 5. PayMongo configuration and integration handoff

### 5.1 Existing configuration, safely extracted

**File:** `config/paymongo.php`. Inspected definitions indicate **test mode**, not proof of merchant activation, enabled payment channels, registered webhooks, or successful live payments. Supplied secret/webhook values are deliberately not reproduced. Rotate exposed secret credentials before reuse and replace them through the private deployment process.

| Existing setting | Safe handoff value / purpose |
| --- | --- |
| `PAYMONGO_SECRET_KEY` | Configured test secret; server-only. Obtain replacement from authorized PayMongo merchant owner. |
| `PAYMONGO_PUBLIC_KEY` | Configured test public key. Not needed by the inspected hosted-checkout server paths; do not add a browser integration just to use it. |
| `PAYMONGO_API_URL` | `https://api.paymongo.com/v1` — current code's API base. Some helpers also hard-code this base. |
| `PAYMONGO_WEBHOOK_SECRET` | Configured signing secret for existing dues endpoint; secret-manager transfer only. |
| `PAYMONGO_EQUIPMENT_WEBHOOK_SECRET` | Separate equipment endpoint secret, environment variable or private constant. Not defined in the inspected payment-config definitions; deployment environment was not inspected, so runtime presence is unknown. Missing value fails closed. |
| `BASE_URL` / `BASE_PATH` | Built in `config/init.php:39-60`; callbacks must use the intended HTTPS hostname and exact subfolder. Local paths currently use `/MANUELA`. |
| `MANUELA_SKIP_PAYMENT_OTP` | Local test escape hatch only: requires PHP built-in dev server + loopback hostname/IP. Never a production setting. |

Amounts are in centavos, currency `PHP`; auth is HTTP Basic with secret key as username and empty password. Current allowed method types are `gcash` and `paymaya`.

### 5.2 Current payment paths and callbacks

| Product | Create/checkout | Success/cancel | Server-to-server completion |
| --- | --- | --- | --- |
| Monthly dues | `resident/create_checkout.php`; metadata `homeowner_id`, `period_covered`; remaining due for one month; OTP consumed after creation. | `${BASE_URL}/resident/payment_success.php`; cancel returns to `${BASE_URL}/resident/payments.php`. | `${BASE_URL}/resident/webhook.php`, event `checkout_session.payment.paid`. |
| Facility | `resident/reservations.php` initially; `resident/pay_reservation.php?id=…` later; metadata reservation/payment/user/facility IDs. | `${BASE_URL}/resident/payment_success.php?reservation_id=…`; `${BASE_URL}/resident/payment_cancel.php?reservation_id=…`. | **No facility settlement webhook found.** Browser return re-fetches checkout/payment intent, then updates/auto-approves. |
| Equipment | `resident/equipment.php` pay action → `includes/equipment_payments.php`; saved checkout/reference/mode and `equipment_booking_id` metadata. | `${BASE_URL}/resident/equipment.php?booking=…&payment=return` or `&payment=cancel`. | `${BASE_URL}/resident/equipment_webhook.php`; signed event triggers re-fetch of stored checkout. Separate secret required. |

Dues receipt identifiers are `PM-` plus the last eight checkout-ID characters; duplicate handling assumes a unique database receipt constraint. That constraint was **not verified against the live database**. Equipment checks stored checkout ID, reference, booking metadata, exact amount/currency/source/mode and provider-confirmed refunds (`includes/equipment_payments.php:38-108`). A browser redirect alone is not payment evidence.

### 5.3 Webhook and API-version caveats

1. Existing dues webhook verifies HMAC-SHA256 over `timestamp.rawBody`, compares `te` only, has no timestamp-age check and does not handle facility/refund events. It acknowledges even caught insert failures. Do not promote it unchanged to live mode (`resident/webhook.php:19-87`).
2. Equipment checks method, 1 MB cap, mode-specific `te`/`li`, and a 300-second timestamp window before database use; it re-fetches payment and returns retriable failures for reconciliation errors (`resident/equipment_webhook.php:10-52`; `includes/equipment_webhook.php:3-16`).
3. Equipment handler currently recognizes `refund.succeeded`, but current PayMongo webhook docs list `payment.refunded` and `payment.refund.updated`. Do not promise refund notifications work: align event names/payloads and verify sandbox delivery; manual Refresh payment remains the existing reconciliation path.
4. Current PHP uses `/v1/checkout_sessions`. Current official Hosted Checkout quick start uses `/v2/checkout_sessions`. Treat this as an explicit migration/version decision: verify the merchant's supported GCash/Maya methods and sandbox response contract before changing versions. No version change was made here.
5. Endpoint existence in the repository does not prove dashboard registration. For each endpoint obtain its configured HTTPS URL, subscribed events, enabled state, matching test/live secret and merchant approval from the authorized owner.

Official references: [Hosted Checkout quick start](https://docs.paymongo.com/docs/payment-channels-hosted-checkout-quick-start), [webhook setup/signatures](https://docs.paymongo.com/docs/developer-tools-webhook-setup-management), [event catalog and delivery contract](https://docs.paymongo.com/reference/webhook-resource).

## 6. Email verification, password recovery, and SMTP handoff

### 6.1 Existing SMTP configuration

**Config:** `includes/mail.php`. **Sender:** `includes/auth_helpers.php:343-367` using bundled PHPMailer.

| Setting | Existing configuration / requirement |
| --- | --- |
| SMTP host | `smtp.gmail.com` |
| Port/security | `587`, authenticated STARTTLS |
| Username / From email | A configured Gmail sender account; value withheld. PHPMailer uses the username as From address. Transfer the account identifier privately to the authorized owner. |
| Password | Configured Gmail App Password; withheld. Source contains a credential exposure warning and a hard-coded credential. Replace/rotate through the account owner; do not copy it to the new application. |
| From name | `Manuela 4B MIS` |
| Encoding | UTF-8, HTML email plus plain-text alternative |
| Local override | `$HOME/.local/share/manuela4b/mail.json` can override defaults for CLI/loopback local requests. Keys: `host`, `port`, `username`, `password`, `from_name`; intended directory/file permissions 0700/0600. **Local secret-store contents were not read; effective local settings may differ.** |

No email was sent, account login attempted, or SMTP credential validity tested for this handoff.

### 6.2 What “email verification” actually means here

| Flow | Existing behavior | Evidence |
| --- | --- | --- |
| Signup email ownership | **Not implemented.** Signup validates email format/uniqueness and waits for admin ID/residency review. That approval does not prove mailbox ownership. | `register.php:9-172` |
| Recovery OTP | Six digits from secure random generation; password-hashed storage in `otp_codes`; purpose `reset`; expires after 10 minutes; five attempts/code; resend cooldown 60 seconds. Earlier unused codes stay valid until expiry/success. Success consumes unused codes for that user/purpose. | `includes/otp.php:5-81` |
| Recovery throttles | Requests: 3/email/15 minutes and 10/IP/15 minutes; verification wrong-code IP limit; 30-minute recovery-session lifetime; then 10 minutes to choose a new password. | `forgot_password.php:20-35`; `verify_otp.php:8-65`; `reset_password.php` |
| Payment OTP | Purpose `payment`; 5 requests/user/15 minutes and 60-second resend cooldown; successful verification gives 10 minutes to initiate a checkout; consumed once after checkout creation. Free equipment booking does not require OTP. | `resident/verify_payment.php:46-92`; `includes/payment_guard.php:19-46` |
| Email lookup | Prefer `homeowners.email`; fall back to a linked identity email. Google profile email is trusted only when provider-verified. Recovery can match up to three accounts by recorded email. | `includes/auth_helpers.php:328-329,371-396`; `includes/otp.php:109-147` |
| Dues reminders | Manual reminder sender is implemented. `includes/dues_reminder.php` is explicitly a local no-op; notification code can read reminder logs, but this checkout does not schedule/send automatic reminders. Deployed copy may differ and was not inspected. | `Admin/send_reminder.php`; `includes/dues_reminder.php:1-20` |

## 7. Important gaps and cutover risks

These are handoff findings, **not fixes applied**. Code evidence does not establish how often they occur in production.

| Priority | Finding / consequence | Required target behavior |
| --- | --- | --- |
| Critical | Exposed PayMongo secret/webhook values were supplied in chat; SMTP credentials are hard-coded in source. | Authorized owner rotates exposed secrets, revokes obsolete values and shares replacements privately; keep all server secrets out of source and browser bundles. |
| High | OAuth callback finishes login without the active-resident check used by password login (`oauth_callback.php:98-117`; `includes/auth_helpers.php:129-150`). | Every login provider and protected operation must enforce current role, active approval and non-archived eligibility. Deactivation must revoke effective access, including existing sessions. |
| High | Facility completion depends on browser return; downpayment becomes `paid` and prevents additional online collection (`resident/payment_success.php:123-150`; `resident/pay_reservation.php:46`; `receipt.php:162-186`). | Durable provider-backed settlement independent of browser; distinguish partial/full paid and remaining balance. Confirm the policy for collecting the remaining 50% before implementation. |
| High | Facility occupancy checks paid-or-approved rows, but approval checks approved rows only; paid-pending bookings can be missed (`includes/availability.php:72-139`; `Admin/Reservations.php:56-74`). | One atomic occupancy/approval rule for the same physical venue; explicit review when payment and slot acquisition race. |
| High | Receipt archive removes payment from dues standing; both admin/resident can archive financial rows (`includes/homeowner_helpers.php:132-154`; `resident/payment_archive.php:38-49`). | Preserve financial ledger; personal archive should affect visibility only. Financial reversal needs explicit audited authority. This is a deliberate correction, not silent parity. |
| High | Debug is forced on (`config/init.php:6-22`); admin redirects/notifications use lowercase `/admin/…` while actual paths use `Admin/…` (`index.php:7`; `includes/auth_helpers.php:9`). | Production errors stay private; canonical tested route paths on case-sensitive hosting. |
| Medium | Dues webhook is test-signature-only with weak failure acknowledgement; equipment refund event names differ from current official event catalog. | Mode-correct raw-body verification, replay window, unique event/payment/session constraints, failure-aware acknowledgement and sandbox refund/retry tests. |
| Medium | Facility terms mention cancellation, but no resident cancel/reschedule handler exists; rejected rows may display as Cancelled. | Preserve accurate statuses. New cancellation/rescheduling/refund policy is an explicit product decision, not an existing feature claim. |
| Medium | Default ₱250 policy coexists with editable per-homeowner rates; legacy report hard-codes ₱250; zero-rate handling differs across code paths. | Migrate actual rates; agree zero-rate/exemption semantics and a single billing calculation; do not reset accounts to ₱250 blindly. |
| Medium | Runtime schema upgrades and duplicate/legacy helpers exist; current database constraints were not inspected. | Versioned migrations, explicit schema/constraint inspection by an authorized maintainer, rehearsed data mapping; no request-time schema mutation in target. |
| Medium | Incident photos are linked under web uploads; OTPs and IDs require confidential handling. | Private buckets, MIME/size rules, owner/admin authorization and short-lived access links; define retention/backup/access procedures. |
| Medium | Notification mark-read accepts state-changing requests without a CSRF check (`includes/notifications_api.php:19-23`). | Authenticated mutation with appropriate origin/CSRF protection; keep counts/user read state isolated. |

Not present as complete workflows: automatic recurring charges/subscriptions, cash/card channels, automated refunds, resident facility cancellation/rescheduling, multi-month dues checkout, chat threads, SMS OTP, automated ID/OCR verification, admin-created resident logins, full invoice generation, or a complete general-ledger/accounting system. Some directly reachable legacy code exists; see Section 12.

## 8. Proposed technology stack and architecture

**Status: proposed for a separate rebuild.** No Next.js/Supabase app, project, dependency, account, or hosting resource was created.

### 8.1 Stack choice and tradeoffs

| Layer | Recommendation | Why / constraint |
| --- | --- | --- |
| Application | Next.js App Router + React + strict TypeScript; supported stable release and compatible Node LTS pinned at project kickoff. | One full-stack codebase; server-rendered admin/resident pages and server-side integrations. |
| UI | Bootstrap 5.3 CSS/Icons, Inter, brand `#0F6B5A`, small React components/CSS Modules; preserve recognizable navigation. | Migration does not need a redesign or Tailwind/component-library switch. Maintain 360px and desktop usability, 48px controls, 16px inputs. |
| Validation | Shared schemas at server boundaries, e.g. Zod; browser checks only assist UX. | Prevent mismatched amounts, invalid transitions and untrusted client IDs. |
| Data | Supabase managed PostgreSQL; SQL migrations, generated database TypeScript types; Supabase client. No separate ORM initially. | Relational household/payment/booking data and transactions; avoid a second schema abstraction. |
| Auth | Supabase Auth + `@supabase/ssr`, verified cookie sessions; email/password and explicitly linked Google identities. | Replace hand-built reset/session plumbing while keeping residency approval independent. |
| Authorization | Database RLS and least-privilege grants plus server checks for every mutation/read boundary. Roles/status must be server-controlled. | UI route hiding is not access control; privileged keys bypass RLS and stay restricted. |
| Files | Supabase Storage, private identity-document/incident buckets and controlled avatar access. | Owner/admin access and expiring signed URLs; no publicly readable ID files. |
| Payments | Server-only PayMongo adapter; durable attempts, signed webhook inbox and reconciliation. | Preserve GCash/Maya without exposing secrets or trusting redirect parameters. |
| Email | Production transactional provider such as Resend via custom SMTP for Supabase Auth; application mail through a server-only sender. | Supabase default SMTP is not for production residents; avoid reusing a personal exposed Gmail App Password. Provider/account/domain setup remains owner work. |
| Analytics | SQL views/functions using shared billing definitions; Chart.js client islands and accessible exact tables; browser print and CSV. | Keep charts/table/export totals consistent. Preserve separate dues, facilities and equipment money. |
| Hosting | Vercel with Node/server functions or another supported Node/container host + Supabase. Separate dev/staging/prod projects/secrets. | **Full-stack Next.js cannot run on current InfinityFree PHP-only hosting. Static export cannot replace server auth/payment/webhook endpoints.** |
| Verification/operations | Unit/domain tests, Postgres/RLS tests, Playwright journey tests; structured redacted logs, database/file backups and restore drills. | Payment integrity, privacy and concurrency need observable proof, not screenshot-only acceptance. |

No microservices, Redis, Kafka, separate Express backend, GraphQL layer or realtime subscription infrastructure is necessary for baseline parity. Poll notifications initially; add jobs only for agreed scheduled work and payment reconciliation.

### 8.2 System boundaries

```mermaid
flowchart LR
    User[Admin or resident browser] --> App[Next.js pages and server actions]
    App --> Auth[Supabase Auth]
    App --> Domain[Server-only domain services]
    Domain --> DB[PostgreSQL transactions and RLS]
    Domain --> Files[Private Supabase Storage]
    Domain --> Pay[PayMongo hosted checkout]
    Domain --> Mail[Transactional email provider]
    Auth --> Mail
    Pay --> Hook[Next.js signed webhook route]
    Hook --> Domain
    Jobs[Scheduled reconciliation] --> Domain
```

- Server Components read authorized data; Client Components are limited to calendar/chart/modal/form interactions.
- Route groups organize admin/resident screens; route handlers serve auth confirmation, receipts/exports where needed, and provider webhooks. Server Actions handle app-owned form mutations.
- A server-only domain layer owns billing, approval, stock allocation and payment reconciliation. Do not duplicate rules between pages, actions and webhooks.
- Normal requests use the user's verified Supabase session so RLS remains effective. Narrow privileged jobs/webhooks use a server secret only after explicit validation; never expose it as `NEXT_PUBLIC_*`.
- Supabase SSR session refresh uses the framework-appropriate Proxy/middleware file. Validate identity with `getClaims()`/provider verification, not an unverified `getSession()` object. Current account eligibility must also be checked; JWT claims alone may be stale after deactivation.
- Multi-row financial/stock operations execute as a single PostgreSQL transaction/function; multiple Supabase HTTP calls are not one transaction. Restrict function grants and validate actor/ownership inside the operation.
- Private/user-specific responses must not be shared-cacheable. Webhooks read the raw body before signature checking/JSON parsing.

Official basis: [Next.js authentication and authorization](https://nextjs.org/docs/app/guides/authentication), [Route Handlers](https://nextjs.org/docs/app/api-reference/file-conventions/route), [static-export limits](https://nextjs.org/docs/app/guides/static-exports), [Supabase SSR](https://supabase.com/docs/guides/auth/server-side/creating-a-client), [RLS and grants](https://supabase.com/docs/guides/database/postgres/row-level-security), [Storage access control](https://supabase.com/docs/guides/storage/security/access-control).

### 8.3 Domain/data migration map

**[INFERENCE]** Existing entity fields below are inferred from queries; live nullability/indexes/foreign keys and deployed schema still need authorized inspection. Target structures are recommendations, not current tables.

| Current source entities | Proposed owner/model | Important migration invariant |
| --- | --- | --- |
| `users`, `user_identities`, `homeowners` | Supabase `auth.users` + private profiles/role assignments + homeowner/application records; legacy-ID mapping. | Preserve username/contact, identity links, status, archive state, street/house number and dues-start date. Do not auto-grant admin from editable signup metadata. |
| Homeowner ownership/emergency/household/ID paths | Profile/application fields + private document metadata linked to Storage objects. | Front/back ID association, access boundaries and source timestamps; no public file paths or personal data in logs. |
| `payments` | Dues bills/allocations, payment transactions and immutable provider/manual receipts; user visibility state separate. | Preserve partial payments, dates, receipt/reference, collector, amount and covered month. Reconcile original archive effects explicitly. |
| `reservations`, `reservation_payments` | Facility/venue definitions, reservations and linked payment attempts/allocations. | Preserve physical venue aliases, date/time, full price, deposit, remaining balance and paid/approval status separately. |
| `equipment_resources`, `equipment_bookings`, `equipment_booking_items` | Equipment catalog, bookings and line snapshots plus physical/payment state. | Inclusive dates, stock commitments, locked allocation, saved names/rates, checkout IDs/mode, refund totals, pickup/return timestamps. |
| `announcements` | Announcements with archive/publish visibility. | Preserve content/timestamps/archive state; residents cannot author announcements. |
| `resident_feedback`, `resident_feedback_photos` | Feedback/incidents, response and private attachments. | Preserve category/status/reference/location/urgency/date, reply and ownership. Do not silently turn one reply into a new chat product. |
| `activity_log`, `notification_reads` | Append-only audit events + per-user notification read cursor. | Preserve event actor/target/time without using client-provided role; separate audit from user-facing feed. |
| `otp_codes`, `password_resets`, `login_attempts` | Supabase-managed auth/recovery plus a separate app-owned payment authorization challenge store. | Do not migrate active OTP/reset tokens/sessions. Plan secure password reset/invitation; do not assume PHP hashes or Google links import automatically. |
| `dues_reminder_runs`, `dues_reminder_log` (notification readers only locally) | Import only verified historical records; optional future scheduled-mail queue if authorized. | Obtain deployed behavior before promising automation; the local no-op is not a worker implementation. |
| New target integration tables | Payment attempts, webhook-event inbox and reconciliation/job status. | Unique provider event ID/payment ID/checkout ID; retain environment/mode and link each amount to an authoritative payable record. |

Key constraints: unique normalized usernames/emails according to agreed legacy semantics; one bill/homeowner/month; positive quantities; nonnegative stock/rates; foreign-key ownership; unique provider IDs; exact currency/mode; valid state transitions. PostgreSQL venue constraints/locking must prevent overlapping occupied slots; equipment allocation needs locked resource rows and peak demand across the entire range, including overdue pickups. No floating-point money in the target.

### 8.4 Target permission matrix

| Capability | Anonymous | Pending resident | Active resident | Admin | Integration worker |
| --- | --- | --- | --- | --- | --- |
| Register/recover/confirm email | Own flow | Own flow | Own flow | Own flow | None |
| Profile/application documents | No read | Own application only | Own profile only | Authorized review | No general access |
| Community announcements | Login/terms only by default | Approval-status screen only | Read | Manage | None |
| Dues/payments/receipts | None | None | Own read/pay | Manage with audit | Reconcile matching provider record |
| Facility/equipment bookings | None | None | Own booking operations | Catalog/operational handling | Matching financial updates only |
| Feedback/incidents | None | None | Own submit/read | Review/respond | None |
| Roles/rates/report exports | None | None | None | Authorized management | Only narrowly scoped jobs |

This tightens inconsistent current route gates deliberately. Anonymous public announcement access, additional staff roles and automatic jobs are not baseline features.

## 9. Proposed email and payment setup

### 9.1 Secret/configuration contract

Example names only; **these variables are not wired into the existing PHP app**. Populate in the new hosting platform's secret settings and the Supabase dashboard, not in this document. No new `.env` file was created.

```dotenv
# Browser-safe project metadata
NEXT_PUBLIC_SUPABASE_URL=<new-project-url>
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<new-publishable-key>

# Server-only, narrowly privileged
SUPABASE_SECRET_KEY=<new-server-secret-key>
APP_URL=<canonical-https-app-url>
PAYMONGO_SECRET_KEY=<rotated-test-or-live-secret>
PAYMONGO_API_URL=<explicitly-validated-api-base>
PAYMONGO_WEBHOOK_SECRET=<new-endpoint-signing-secret>

# Application-owned mail; Supabase Auth SMTP is configured separately
SMTP_HOST=<transactional-provider-host>
SMTP_PORT=587
SMTP_USER=<provider-user>
SMTP_PASSWORD=<provider-secret>
MAIL_FROM_EMAIL=<verified-sender-address>
MAIL_FROM_NAME=Manuela 4B MIS
```

If maintaining two legacy webhook endpoints during transition, retain a separate `PAYMONGO_EQUIPMENT_WEBHOOK_SECRET`. For one new unified endpoint, use that endpoint's own newly issued secret, not a copied legacy secret. PayMongo public key is optional for hosted checkout and must not be confused with the server secret. OAuth client secrets belong in the provider/Supabase configuration, never in profile data.

### 9.2 Signup/email verification setup

1. Create a separate staging Supabase project; enable email/password and **Confirm email**. Configure production custom SMTP with verified sender/domain and SPF/DKIM/DMARC; set host, port, user, password, From address/name in Supabase Auth SMTP settings.
2. Set Site URL to the canonical HTTPS application URL and allowlist exact staging/local/production auth callback and recovery URLs. Do not accept arbitrary continuation URLs.
3. Implement the documented SSR confirmation/PKCE flow (`/auth/confirm` or the matching code-exchange callback), with expired/invalid-token and resend states. Email confirmation establishes mailbox ownership only.
4. Separately require admin ID/residency approval. Do not allow payments/bookings until both verified email and active residency are satisfied. A pending user may only complete/view their own application.
5. Keep password recovery in Supabase Auth. Preserve username/phone-as-identifier UX through a rate-limited server-only resolver to the account's email/password authentication; no SMS sign-in is implied. Normalize/migrate ambiguous/shared contacts before enabling that resolver.
6. Explicitly link Google to an authenticated existing account and retain approval gates. Do not auto-link/activate a resident solely because emails match.
7. Payment step-up codes remain a **separate app-owned, purpose-bound authorization**: hash code, short expiry, attempt/cooldown limits, bind to user and checkout/payable intent, consume once. Do not use Supabase passwordless sign-in OTP as a substitute that can create/sign into another account.
8. Test actual owned-recipient delivery, spam placement, resend/expiry/wrong-code/used-code behavior and deactivated-account rejection with explicit sending approval. Production sending capacity and provider limits must be reviewed.

Supabase's default SMTP is for limited testing, not production residents. Sources: [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp), [password auth and SSR confirmation](https://supabase.com/docs/guides/auth/passwords), [SSR client/session handling](https://supabase.com/docs/guides/auth/server-side/creating-a-client).

### 9.3 Payment processing contract

1. Authenticate the actor, check active residency/ownership and payment challenge. Calculate payable amount/currency on the server from the saved bill/booking, never request-supplied amount.
2. Persist an attempt/reference before contacting PayMongo. Use provider-supported idempotency when available and local unique/locking constraints regardless; safely reconcile an uncertain create result before offering another charge.
3. Create hosted checkout server-side with accepted merchant methods; persist checkout ID, test/live mode and intended purpose. Redirect only to a validated PayMongo HTTPS checkout URL.
4. Receive signed events at a public HTTPS route. Read raw bytes; enforce size/mode/timestamp/signature; deduplicate event IDs; retrieve the saved provider resource; validate owner mapping, reference, exact amount/currency/method/mode.
5. Atomically record receipt/allocation and update payable/booking state with audit trail. Acknowledge after durable processing; retry/reconcile failures rather than dropping them. Browser return only refreshes/display status and is not required to complete settlement.
6. Reconcile pending/uncertain sessions and missed events with a bounded scheduled job. Keep test receipts out of real cash totals. Issue refunds only through explicitly authorized officer/provider operations; record provider-confirmed refund IDs/amounts without releasing unreturned stock.

## 10. Proposed implementation sequence and acceptance

The target must cover **all A01–A32 and C01–C25 rows**, except explicitly retired legacy duplicates and corrections agreed in Section 7. No silent feature reduction.

| Phase | Deliverable | Acceptance before next phase |
| --- | --- | --- |
| 1. Baseline/configuration | Confirm deployed-vs-local differences; merchant/email ownership; reconcile policies; source schema/route/data mapping; separate staging. | Signed feature matrix and gap decisions; no secrets in handoff; backup/restore rehearsal and migration access approved. |
| 2. Data/auth foundation | Versioned Postgres schema, import mapping, Auth/SSR, RLS/private storage, email confirmation, pending/active admin review. | Two resident accounts cannot read/write each other's data/documents; inactive/archived denied via password and Google; no client role escalation; confirmation/recovery proven. |
| 3. Household/dues operations | Directory/search/export/profile/ID review/status/archive/activity, dues settings, manual payment/edit/receipt/reminder and resident standing/history. | Original balances/covered months/dates/receipts reconcile; partial/zero/override semantics approved; archive does not silently reverse money; own-only receipt access. |
| 4. PayMongo | Unified dues/facility/equipment attempt lifecycle, payment challenge, signed webhook inbox, reconciliation, receipt linkage. | Approved sandbox GCash/Maya tests; duplicate/out-of-order/tampered/stale/wrong-mode/wrong-amount events; browser closed after payment; no double charge/credit. |
| 5. Facility/equipment | Availability/calendar, pricing/deposit display, booking/admin operations, configured catalog, stock/physical/refund states. | Concurrent same-slot/last-unit requests cannot overbook; aliases share venue; mixed rate and inclusive-day totals correct; overdue pickup and full return preserve stock. |
| 6. Community/report parity | Announcements, feedback/incidents/photos/replies/archive, notifications/read cursor, six reports, forecasts/CSV/print, unlinked legacy report mapping. | Scoped chart/table/CSV/print totals match; filter/empty/error states; late-settlement cutoffs and historical boundaries verified; private attachments protected. |
| 7. Cutover | Rehearsed import, route mapping, final reconciliation, deploy monitoring and rollback procedure. | Admin/resident journeys at 360px and wide desktop; approved backups/export totals; real HTTPS callbacks/custom SMTP verified; formal owner go-live approval. |

Do not dual-write financial data casually. Prefer a rehearsed maintenance window: pause writes and new checkouts, reconcile in-flight legacy payments, take authorized final backups, import, validate counts/balances/active allocations/files, switch traffic and monitor. Keep legacy callbacks able to settle already-created sessions until drained. Rollback must preserve any new payments/events; restoring an old database snapshot alone is not a safe financial rollback.

### 10.1 Product/owner decisions to close before implementation

- Confirm two facilities only for new bookings versus currently exposed Tennis Court; retain legacy venue history either way.
- Confirm full/downpayment policy, remaining-balance collection, conflict-after-payment review and facility cancellation/rescheduling/refunds. Existing terms are not an implementation.
- Confirm ₱250 default, allowed homeowner overrides/zero exemptions and migration of previously archived receipts.
- Confirm pending-account application access, ID retention/authorized reviewers, household-data access and consent recording.
- Confirm whether the deployed reminder worker exists, whether scheduling is actually in migration scope and its approved frequency/recipients.
- Confirm merchant ownership/live eligibility, API version/channel support, custom email sender/domain and paid hosting/backup requirements. No live setup is assumed.
- Confirm an auth migration strategy for existing passwords, verified emails and Google identities; reset/invite is safer than assuming hash compatibility. Preserve username/phone login parity unless explicitly changed.

## 11. Verification performed for this handoff

- Main-session source inspection plus separate admin and client/shared route cross-checks. Selected important findings were re-read against active implementation, not accepted solely from worker claims.
- Redacted extraction of configured PayMongo define names/API base/test mode and Gmail SMTP host/port/name/credential-presence; no live environment or private override inspected.
- Executed **11 isolated PHP helper smoke checks** using local XAMPP PHP 8.0.28: daytime/evening/mixed rates, court venue alias, no unpaid hold, approved occupancy, valid test signature, wrong-mode/stale signature rejection and safe/unsafe payment continuation targets. All passed; no database connection/provider call/email.
- Exercised the **actual local equipment webhook HTTP route** with a temporary synthetic signing secret: GET → 405 `method_not_allowed`; unsigned POST → 401 `invalid_signature`; malformed-signature POST → 401 `invalid_signature`. Temporary server stopped; no accepted events/database/provider calls/emails.
- Official Next.js/Supabase documentation consulted through Context7 and official pages; PayMongo hosted-checkout/webhook documentation checked directly.
- No application/database behavior changed. No full-suite, authenticated UI, production parity, real email delivery, payment/refund, provider-dashboard configuration or migration was tested. The checks above must not be read as production readiness.

## 12. Route coverage and legacy entry points

Paths below are preserved as a handoff inventory, not a recommendation to keep PHP names in the new router. Apply current-source feature evidence from Sections 3–6 rather than promoting every old endpoint as a new feature.

### 12.1 Admin PHP surface

- `Admin/login.php`, `Admin/Dashboard.php`, `Admin/Homeowners.php`.
- `Admin/homeowner_create.php`, `Admin/homeowner_edit.php`, `Admin/homeowner_view.php`, `Admin/homeowner_activity.php`, `Admin/homeowner_action.php`.
- `Admin/pending_homeowners.php`, `Admin/homeowner_id_document.php`.
- `Admin/payments.php`, `Admin/record_payment.php`, `Admin/edit_payment.php`, `Admin/view_receipt.php`, `Admin/send_reminder.php`, `Admin/manage_dues.php`.
- `Admin/Reservations.php`, `Admin/equipment_bookings.php`, `Admin/reservation_inventory.php`.
- `Admin/announcements.php`, `Admin/feedback.php`, `Admin/analytics.php`, `Admin/report.php`.
- `Admin/api/analytics_finance.php` is the current report UI endpoint. `Admin/api/analytics.php` and `Admin/api/analytics_records.php` are legacy endpoints, not evidence of active report drilldown UI.

### 12.2 Resident PHP surface

- `resident/dashboard.php`, `resident/profile.php`, `resident/upload_photo.php`, `resident/change_password.php`.
- `resident/payments.php`, `resident/payment_archive.php`, `resident/create_checkout.php`, `resident/verify_payment.php`.
- `resident/reservations.php`, `resident/availability.php`, `resident/pay_reservation.php`.
- `resident/payment_success.php`, `resident/payment_cancel.php`, `resident/webhook.php`.
- `resident/equipment.php`, `resident/equipment_webhook.php`, `resident/feedback.php`.
- `resident/incident-helpers.php` is a legacy helper, not a separate screen. `resident/change_password.php` is an unlinked duplicate route; settings is the current security UI.

### 12.3 Root/shared surface

- `index.php`, `login.php`, `register.php`, `forgot_password.php`, `verify_otp.php`, `reset_password.php`, `logout.php`, `terms.php`.
- `settings.php`, including admin dues AJAX; `receipt.php`, including embed/print modes.
- `oauth_start.php`, `oauth_callback.php`, `oauth_disconnect.php`.
- `includes/notifications_api.php` serves poll/mark-read; `includes/notifications.php`, `includes/sidebar.php`, `includes/footer.php`, `includes/header.php` compose the shared experience.
- Shared business helpers include `includes/homeowner_helpers.php`, `includes/archive_helpers.php`, `includes/auth_helpers.php`, `includes/otp.php`, `includes/payment_guard.php`, `includes/payment_methods.php`, `includes/payment_recording.php`, `includes/availability.php`, `includes/equipment_inventory.php`, `includes/equipment_payments.php`, `includes/equipment_webhook.php`, `includes/equipment_views.php`, `includes/equipment_analytics.php`, `includes/analytics_billing.php`, `includes/analytics_settlements.php`, `includes/feedback.php`, `includes/incident_helpers.php`, `includes/receipt_modal.php`, `includes/connected_accounts.php`.
- Legacy analytics helpers `includes/analytics_data.php` / `includes/analytics_overview.php` and incident renderer `includes/incident_view.php` exist but are not the current six-view page's primary path. Do not copy duplicate rules into the target.
- Relevant config locations: `config/init.php`, `config/facilities.php`, `config/paymongo.php`, `includes/mail.php`; OAuth credential config is `config/oauth.php` and was not opened. Database connection config was not opened or changed.
- Existing local setup/preflight tools: `tools/install_equipment.php`, `tools/check_before_upload.php`. Existing regression files: `tests/equipment_reservations.php`, `tests/equipment_webhook.php`, `tests/analytics_settlements.php`. Listed for the next maintainer, **not run as part of this documentation task**.

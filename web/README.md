# Manuela 4B MIS — redesign prototype

Clickable Next.js prototype of every admin and resident feature in [`docs/HANDOFF.md`](../docs/HANDOFF.md) (A01–A32, C01–C25), redesigned with mock data. There is no backend: nothing is saved, emailed or charged.

## Run it

```bash
cd prototype
npm install
npm run dev          # http://localhost:3000
# or: npm run build && npm start
```

Use the **Prototype** button (bottom-right) to switch between the admin (Ramon dela Cruz, treasurer) and resident (Maria Clara Santos, Granada St.) views, open signed-out screens, or reset the demo data.

Press **⌘K** (Ctrl K on Windows/Linux) or use **Search or jump to…** in the top bar to open the command palette: pages, common actions, and — for officers — homeowners by name/street/house, receipts (`PM-` / `ADM-`) and incident numbers (`IR-`).

| Demo input | Effect |
| --- | --- |
| Any password | Signs in |
| Password `locked` | Throttled sign-in message |
| Username containing `pending` / `inactive` | Not-yet-approved / inactive account messages |
| Payment code `482913` | Passes the payment email step-up |
| Reset code `135790` | Passes the forgot-password flow |
| Current password `wrong` (Settings) | Re-authentication failure |
| Reports → "Prototype: simulate failure" | Error + retry state |

Mock data is deterministic and pinned to **Tuesday, 10 November 2026, 9:30 AM** (November dues are due today). State lives in memory: client-side navigation keeps changes, a full reload resets them.

## Design direction

**Thesis — a calm neighborhood ledger.** Officers and residents mostly come here to answer "who owes what, what's booked, what needs me". The UI keeps the HOA's green identity and Inter, and adds a warm paper canvas, hairline structure, tabular money and generous hierarchy instead of boxes-in-boxes.

- **Signature: ledger tiles.** One visual device repeated where it carries meaning: every house on the seven streets as a tile on the admin *Street board*; each billed month as a tile in a household's dues ledger; each bookable hour as a tile in the reservation grid. Colours always come with text labels, legends and accessible names.
- **Colour roles.** Deep green (`#0A2620`) for navigation and the resident balance hero, brand green (`#0F6B5A`) for primary actions and "paid", marigold for "owed / attention", red only for "4+ months behind", overdue and destructive actions.
- **Every chart has its numbers.** Bars, donuts, the forecast line and horizontal bars each sit above an "Exact figures" table, plus CSV export and print.
- **Responsive.** Desktop sidebar (collapsible), tablet/mobile drawer, bottom navigation under 720 px, dialogs become bottom sheets, 48 px controls and 16 px inputs on phones. Checked at 360 px and 1440 px.
- **Accessibility.** Skip link, native `<dialog>` (focus containment, Escape, focus return), labelled icon buttons, `aria-current` navigation, live regions for toasts and filter results, reduced-motion support, visible focus.

## Feature inventory → where it lives

Routes are relative to the dev server. `[id]` = a homeowner id (Maria is reachable from the Prototype menu).

### Admin

| ID | Feature | Prototype screen |
| --- | --- | --- |
| A01 | Admin sign-in (username/email/phone, role check, throttling; password only) | `/admin/login` |
| A02 | Dashboard: attention items, shortcuts, homeowner/pending counts, month-to-date vs same days last month, unpaid this month, coverage, follow-ups, upcoming bookings, recent payments, annual chart + table | `/admin` (+ Street board) |
| A03 | Directory: search, 7-street filter with counts, unpaid only, newest/balance sort, 30/page, filtered CSV, archive view | `/admin/homeowners` |
| A04 | Create homeowner record (not a login), duplicate checks | `/admin/homeowners/new` |
| A05 | Edit homeowner, reactivation restarts billing this month, pending excluded | `/admin/homeowners/[id]/edit` |
| A06 | Pending verification queue, oldest first, gated front/back ID, Verify & accept | `/admin/applications` |
| A07 | Homeowner account view: identity, copyable contacts, private IDs, balance/streak/last payment/% settled, record payment, reminder, timeline | `/admin/homeowners/[id]` |
| A08 | Ownership, emergency contact, household members | Profile → Household "Edit" |
| A09 | Set active/inactive, reset password to a one-time temporary password | Profile → ⋯ menu |
| A10 | Archive / restore with previous status | Directory row action, profile ⋯ menu |
| A11 | Activity history, 25/page, newest first | `/admin/homeowners/[id]/activity` |
| A12 | Payment register: search, street/method/date filters, live results, Clear, 20/page, CSV, archive view, receipt/reminder/edit/archive actions | `/admin/payments` |
| A13 | Admin-assisted dues recording (one month, GCash/Maya, wallet reference, `ADM-` receipt) | "Record payment" on payments page and profile |
| A14 | Edit payment with change log; `PM-` and archived receipts locked | Pencil/lock action on payment rows |
| A15 | Printable receipt, 1 or 2 copies, amount in words | Printer action anywhere a receipt exists |
| A16 | Manual email reminder (no automatic scheduler) | "Remind" on profile, send icon on pending rows |
| A17 | Per-household rate manager, search/street filter, 10/page, cross-page review before save | `/admin/dues` |
| A18 | Facility bookings: 7-day occupancy, filters, approve/reject with conflict check, receipt, archive | `/admin/bookings` |
| A19 | Equipment inventory: add/edit, stock vs committed peak, blank rate = not bookable, ₱0 = free, enable/pause | `/admin/bookings` → Inventory |
| A20 | Equipment bookings: state/street/search filters, itemized detail, refresh payment, cancel before pick-up, pick-up/return, overdue and refund markers | `/admin/bookings` → Equipment bookings |
| A21 | Announcements: compose, preview, publish now, archive/restore | `/admin/announcements` |
| A22 | Feedback & incidents: filters, status-then-newest, photos, incident fields, status, one saved reply (5000 chars), archive | `/admin/feedback` |
| A23 | Settings: change password, photo, dues shortcut | `/admin/settings` |
| A24 | Notifications drawer: All/Payments/Bookings/Feedback/Other, unread badge, mark all read | Bell in top bar |
| A25 | Report — Overview KPIs and insights | `/admin/reports` |
| A26 | Report — Collections: days/weeks/months, partial periods, weekday, method mix | `/admin/reports?view=collections` |
| A27 | Report — Payment timing: settlement definition, late leaders, delay buckets, street late share, unpaid groups, balances incl. gaps | `/admin/reports?view=timing` |
| A28 | Report — Reservations: venue trend (weeks for short ranges), facility share, monthly status, equipment quantities/states, gross/refunded/net and separate test money | `/admin/reports?view=reservations` |
| A29 | Report — Feedback: monthly by type, status shares, resolution rate | `/admin/reports?view=feedback` |
| A30 | Report — Forecast: 3-month moving average, next 1/3/6 months, illustrative band, MAE/MAPE, backtest recent/all | `/admin/reports?view=forecast` |
| A31 | Report tools: presets/custom dates, street, Apply/Reset, applied metadata, CSV, Print/PDF, loading/error/retry/empty states | All report views |
| A32 | Legacy printable community summary | `/admin/reports/summary` |

### Resident and shared

| ID | Feature | Prototype screen |
| --- | --- | --- |
| C01 | Resident sign-in (username/email/PH mobile), wrong-role and inactive messages, throttling | `/login` |
| C02 | Application with front/back ID (JPG/PNG/WEBP, 5 MB each, 8 MB total) → pending review | `/register`, `/application` |
| C03 | Terms & privacy, required consent | `/terms`, last step of `/register` |
| C04 | Forgot password: email → 6-digit code (resend cooldown, attempts) → new password | `/forgot-password` |
| C05 | Linked Google account — **removed**: both portals sign in with password only | — |
| C06 | Home: balance, upcoming bookings, recent payments + receipts, feedback, announcements | `/home` |
| C07 | Profile details, household and emergency info | `/profile` |
| C08 | Profile photo (2 MB, image types) | `/profile` |
| C09 | Announcements on home/profile and in the bell | `/home`, `/profile#updates` |
| C10 | Dues standing: ledger, outstanding, unpaid count/streak, month-by-month, receipts | `/dues` |
| C11 | Pay one open month via GCash/Maya hosted checkout (mocked) | `/dues` → Pay → `/checkout` → `/payment/result` |
| C12 | Archive own receipts (visibility only) | `/dues` → Receipts |
| C13 | Payment email step-up code, resend cooldown, consumed by one checkout | Every Pay action |
| C14 | Availability calendar and hour slots; Court and Tennis share a venue | `/reserve` |
| C15 | Reserve with mixed-rate pricing, paid in full at booking | `/reserve` |
| C16 | My reservations, Pay now for unpaid requests, receipts | `/reserve` (bottom) |
| C17 | Equipment availability for inclusive dates, quantities, itemized totals, free items confirm instantly | `/equipment` |
| C18 | Equipment checkout and payment-state refresh | `/equipment` → Book & pay / Refresh |
| C19 | Equipment history, cancel unpaid/free, request cancellation when paid | `/equipment` (bottom) |
| C20 | Suggestions and concerns with history, status, reply, archive | `/feedback` |
| C21 | Incident reports: category, date, location, urgency, `IR-` reference, up to 5 photos | `/feedback` → Incident report |
| C22 | Resident notifications with categories and mark all read | Bell in top bar |
| C23 | Own receipts, print 1/2 copies | Receipt dialogs |
| C24 | Change password, sign out | `/settings` |
| C25 | Role-specific navigation, collapsible sidebar, mobile drawer and bottom bar, ⌘K command palette, skip link, Escape | App shell |

## Deliberate changes from the current PHP behavior

These follow the corrections in HANDOFF §7; each is visible in the UI copy.

- Archiving a receipt (officer or resident) only hides it — the money still counts toward the balance.
- Approval and booking use **one** occupancy rule (paid **or** approved holds the venue); paid requests that lose the race show "Paid · slot conflict" for an officer.
- Facility bookings are paid in full at checkout; the 50% downpayment option was removed, so there is no remaining balance to track or collect.
- Homeowner profiles list payments and receipts (the old `#payment-<id>` link had no target).
- Directory "Unpaid only" and "Highest balance" sort run before paging.
- Recording a payment fills the amount still open for that month instead of always the full rate.
- Incident location, date, urgency and reference are shown in the admin review panel.
- The community summary uses each household's actual rate instead of a hard-coded ₱250.
- A recorded payment appears once in the activity timeline, not twice.

## Open HOA decisions the prototype leaves visible

- New bookings for **Tennis Court** (shares the Court) vs. only Court and Clubhouse.
- Resident cancellation, rescheduling and refunds for facility bookings.
- Rejecting an application or requesting a new ID (no reject step exists today).
- Whether automatic dues reminders are in scope.

## Structure

```text
app/                    routes (App Router)
  admin/(console)/      admin screens inside the admin shell
  (resident)/           resident screens inside the resident shell
  login, register, forgot-password, application, terms, checkout, payment/result
components/             shell, dialogs, charts, ledger tiles, receipt, pay flow, UI kit, icons
lib/
  seed.ts               deterministic mock database
  domain.ts             billing, occupancy, equipment stock, timeline, notifications
  analytics.ts          report calculations (settlement, timing, forecast)
  store.tsx             in-memory client store
```

Stack: Next.js 16 (App Router), React 19, TypeScript, plain CSS design tokens in `app/globals.css`. No UI or chart libraries.

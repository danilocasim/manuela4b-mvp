# Payments — PayMongo

This is the spec for todo Phases 7 and 8. It covers dues (C11), facility bookings (C15, C16), paid equipment (C17, C18), officer-recorded wallet payments (A13) and refunds (A20). It follows HANDOFF §5 and §9.3. Decision O7 (merchant, channels, v1 vs v2) must be closed before P7.2.

## 1. Principles

1. **The server decides the amount.** It comes from the DB (remaining dues for the period, reservation total, booking total); anything the client sends is ignored.
2. **Persist before calling the provider.** A `payment_attempts` row exists before any PayMongo request.
3. **The webhook settles; the browser return only displays.** Closing the tab after paying still settles the payment.
4. **Settlement is idempotent.** Unique `provider_event_id`, `attempt_id`, `checkout_id` and `receipt_no` mean a replay changes nothing.
5. **Test and live stay apart.** Each environment has one mode. A test-mode event against a live key (or the reverse) is rejected, and test money stays out of real totals.
6. **No automatic refunds.** An officer refunds in the PayMongo dashboard, and the app records the refund once PayMongo confirms it.

## 2. Flow

```mermaid
sequenceDiagram
  participant B as Browser
  participant W as web
  participant DB as Postgres
  participant PM as PayMongo
  B->>W: Pay (intent: dues period | reservation id | booking id, method)
  W->>DB: check active resident + ownership + verified unconsumed challenge
  W->>DB: compute amount (server) and insert payment_attempts(created) + consume challenge
  W->>PM: create checkout (amount, PHP, gcash|paymaya, metadata, success/cancel URLs)
  PM-->>W: checkout_id, checkout_url
  W->>DB: save checkout_id, checkout_url, mode
  W-->>B: redirect to checkout_url (PayMongo HTTPS only)
  B->>PM: pays with GCash / Maya
  PM->>W: webhook (signed)
  W->>DB: insert webhook_events (dedupe)
  W->>PM: GET checkout / payment (re-fetch truth)
  W->>DB: settle_payment_attempt(attempt, provider facts)
  DB-->>W: receipt / booking state
  W->>W: send E6 receipt (idempotent)
  PM-->>B: redirect to /payment/result?attempt=…
  B->>W: GET result (display only; may trigger re-fetch)
```

## 3. Creating a checkout

The adapter lives in `web/lib/payments/paymongo.ts` (`server-only`) and uses HTTP Basic auth with `PAYMONGO_SECRET_KEY` as the username and an empty password.

Request (v1 shape; adjust if O7 picks v2, which needs a sandbox check first):

```jsonc
POST {PAYMONGO_API_BASE}/checkout_sessions
{
  "data": { "attributes": {
    "line_items": [{ "name": "Monthly dues — October 2026", "amount": 25000, "currency": "PHP", "quantity": 1 }],
    "payment_method_types": ["gcash", "paymaya"],
    "description": "Manuela 4B HOA",
    "reference_number": "ATT-<attempt_id>",
    "send_email_receipt": false,
    "success_url": "https://app.<domain>/payment/result?attempt=<attempt_id>",
    "cancel_url":  "https://app.<domain>/payment/result?attempt=<attempt_id>&cancelled=1",
    "metadata": { "attempt_id": "<id>", "purpose": "dues", "target_id": "<id>", "env": "<staging|production>" }
  } }
}
```

| Purpose | Line item name | Amount |
| --- | --- | --- |
| `dues` | `Monthly dues — <Month YYYY>` | `monthly_due − paid for that period` (must be > 0) |
| `facility` | `<Facility> — <date>, <start>–<end>` | `reservations.total_centavos` (full payment, D10) |
| `equipment` | `Equipment <EQ-ref> (<n> days)` | `equipment_bookings.total_centavos` (must be > 0) |

- If the create call fails or times out, mark the attempt `failed` and **do not** retry automatically. If the response was lost, the reconciler finds the session through `reference_number` on its next run.
- Before redirecting, check that `checkout_url` is `https://` on a PayMongo host.

## 4. Webhook: `POST /api/webhooks/paymongo`

```text
1. Reject non-POST (405) and bodies > 1 MB (413). Read the RAW body (no JSON parsing yet).
2. Parse header Paymongo-Signature: t=<unix>,te=<test sig>,li=<live sig>.
3. Reject if |now − t| > 300 s (401 stale).
4. sig = env.PAYMONGO_MODE === 'live' ? li : te; must be present (401 wrong_mode).
5. expected = HMAC_SHA256(PAYMONGO_WEBHOOK_SECRET, `${t}.${rawBody}`); timing-safe compare (401 invalid_signature).
6. Parse JSON. Read data.id (event id) and data.attributes.type; check livemode matches env (401 wrong_mode).
7. INSERT webhook_events(provider_event_id, type, mode, payload) ON CONFLICT DO NOTHING.
   If it already existed with processed_at set, return 200 (duplicate).
8. Map the event to an attempt: metadata.attempt_id, falling back to checkout_id.
9. RE-FETCH the checkout session / payment from PayMongo. Never trust webhook fields alone.
10. Check the provider facts: status paid; amount == attempt.amount; currency PHP; method ∈ {gcash, paymaya};
    livemode == env; metadata.attempt_id == attempt.id. On mismatch, set the attempt to 'review',
    log webhook.mismatch and return 200 (the event was received and stored; an officer reviews it).
11. Call settle_payment_attempt(attempt_id, provider_json) in one transaction.
12. Mark the webhook_events row processed; send E6 (idempotent); return 200.
On an unexpected error: store the error on the webhook_events row and return 500 so PayMongo retries.
```

| Event type | Handling |
| --- | --- |
| `checkout_session.payment.paid` | Settle (main path). |
| `payment.paid` | Settle if it maps to an attempt; otherwise ignore (logged). |
| `payment.failed` | Attempt → `failed`; free the challenge so the user can try again. |
| `payment.refunded`, `payment.refund.updated` | Record the refund against the equipment booking or facility payment once the re-fetch confirms it (HANDOFF §5.3 item 3: verify these names in the sandbox). |
| anything else | Store it, acknowledge 200, take no action. |

## 5. Settlement and state machines

### 5.1 `payment_attempts`

```mermaid
stateDiagram-v2
  [*] --> created: attempt persisted
  created --> paid: webhook or reconciler confirms paid + facts match
  created --> failed: create error / payment.failed
  created --> expired: reconciler: checkout expired or > 60 min unpaid
  created --> review: facts mismatch (amount, mode, method)
  paid --> [*]
  review --> paid: officer confirms in PayMongo, then Refresh payment
  review --> failed: officer rejects (refund in PayMongo)
```

### 5.2 Effect per purpose (`settle_payment_attempt`)

| Purpose | Effect |
| --- | --- |
| `dues` | Lock the homeowner. `remaining = due − paid(period)`. If `remaining = 0`, attempt → `review` with code `already_paid` (refund case). Otherwise insert a payment: `amount = min(provider_amount, remaining)`, `receipt_no = 'PM-' + upper(right(checkout_id, 8))`, `source = paymongo`. |
| `facility` | Set `paid_centavos = total`, `paid_at`, `method`, `receipt_no`, then try `status = 'approved'`. On exclusion violation `23P01`, keep `pending` and set `review = 'conflict'`; the payment is recorded and the officer resolves it (A18). |
| `equipment` | `finance = 'paid'`, `paid_at`. Recheck stock with the equipment rows locked: if still available, `state = 'confirmed'`; otherwise `state = 'payment_review'` (officer: confirm if stock frees up, or cancel → `refund_due`). |

### 5.3 Reservation

```mermaid
stateDiagram-v2
  [*] --> pending_unpaid: create_reservation (does not hold slot, not listed anywhere)
  pending_unpaid --> approved_paid: settled + slot free
  pending_unpaid --> pending_paid_conflict: settled + slot taken
  pending_unpaid --> [*]: never paid → deleted by expire-holds (D28)
  pending_paid_conflict --> approved_paid: officer approves after the slot frees
  pending_paid_conflict --> rejected: officer rejects (manual refund)
  approved_paid --> rejected: officer rejects (manual refund)
```

**D28: a booking exists once it is paid.** `pending_unpaid` (and the equipment `pending_payment` and expired `cancelled`/`unpaid` states below) are unfinished checkouts: the app lists them nowhere (officer lists and counts, resident lists, home, activity, notifications, reports). An equipment checkout in progress still holds its units until it expires (`Db.eqHolds`). Exception: if the attempt went to `review` (PayMongo reported a payment that didn't match), the booking stays visible with a "Payment in review" tag.

### 5.4 Equipment booking (state × finance, HANDOFF §4.1)

```mermaid
stateDiagram-v2
  [*] --> confirmed_free: total = 0
  [*] --> pending_payment_unpaid: total > 0
  pending_payment_unpaid --> confirmed_paid: settled + stock ok
  pending_payment_unpaid --> payment_review_paid: settled + stock gone
  pending_payment_unpaid --> cancelled_unpaid: hold expired (not listed; deleted by expire-holds, D28)
  confirmed_free --> checked_out_free: pickup (within dates)
  confirmed_paid --> checked_out_paid: pickup (within dates)
  confirmed_free --> cancelled_free: cancel before pickup
  confirmed_paid --> cancel_requested_refund_due: resident requests / officer cancels
  cancel_requested_refund_due --> cancelled_refunded: refund confirmed
  payment_review_paid --> confirmed_paid: officer confirms
  payment_review_paid --> cancelled_refund_due: officer cancels
  checked_out_free --> returned_free: return
  checked_out_paid --> returned_paid: return
  returned_paid --> returned_partially_refunded: partial refund confirmed
```

Overdue `checked_out` bookings keep holding units past `end_date` until they are returned, including after a refund.

## 6. Reconciliation jobs

| Job | Every | Does |
| --- | --- | --- |
| `reconcile-payments` | 10 min | For attempts with status `created` that are older than 5 min and not checked in the last 5 min: re-fetch the checkout. Paid → settle. Expired, or unpaid after 60 min → `expired`. Records `last_checked_at`. Returns JSON `{checked, settled, expired, review}`. |
| `expire-holds` | 15 min | `expire_stale_attempts('60 minutes')`: `pending_payment` equipment bookings whose attempt expired → `cancelled`/`unpaid` (stock released). Then (D28) every unfinished checkout older than 2 hours with no `created`/`paid`/`review` attempt (`unfinished_checkouts(120)`): its PayMongo checkouts are expired (so they can't be paid later) and re-read; if a payment did arrive it is settled, otherwise `delete_unfinished_checkout` removes the row. Returns `{attempts_expired, bookings_released, unfinished: {removed, settled, kept, errors}}`. |

Both jobs are idempotent and safe to run concurrently (they lock with `for update skip locked`).

## 7. Officer-recorded payments (A13) and edits (A14)

- Only wallet payments that were **already completed** outside the portal (GCash or Maya). No cash. The wallet reference is required.
- `record_admin_payment` fills the amount still open for the chosen month, one month per receipt, `ADM-YYYY-NNNN`, with the collector set to the officer.
- `edit_payment` refuses `PM-` and archived receipts. It stores a diff in `activity_log` and is not a refund or a void.

## 8. Refunds (manual)

1. The officer refunds in the PayMongo dashboard (full or partial).
2. In the app: equipment booking → **Refresh payment** (A20). The server re-fetches the payment's refunds and sets `refunded_centavos` and `finance` (`partially_refunded` or `refunded`). Stock is released only when the items have been returned or the booking was cancelled before pickup.
3. Facility refunds (a rejected paid booking) are recorded as an `activity_log` note with the PayMongo refund ID. The money stays in the reservation record for audit.

## 9. Test matrix (sandbox; P7.3, P7.4, P8.2, P8.5)

| # | Case | Expected |
| --- | --- | --- |
| T1 | Pay dues with GCash (test) | One `PM-` receipt; E6 sent once; balance drops by the amount |
| T2 | Pay with Maya (test) | Same as T1 with method `maya` |
| T3 | Replay the same webhook event | No change; 200 |
| T4 | Events out of order (`payment.paid` before `checkout_session.payment.paid`) | Exactly one settlement |
| T5 | Bad signature | 401; nothing stored |
| T6 | Timestamp older than 300 s | 401 |
| T7 | Live-signed event on staging | 401 `wrong_mode` |
| T8 | Amount mismatch (forged payload; the re-fetch shows a different amount) | Attempt → `review`; no receipt |
| T9 | Pay, then close the browser before returning | The reconciler settles within 10 min |
| T10 | Two residents pay overlapping court and tennis slots | One `approved`, one `review = 'conflict'` |
| T11 | Two residents pay for the last tent at the same moment | One `confirmed`, one `payment_review` |
| T12 | Checkout abandoned | Attempt `expired` within 60 min; equipment hold released |
| T13 | Dues already settled by an officer while the resident is in checkout | Attempt → `review` (`already_paid`); no double credit |
| T14 | Refund 50% of an equipment booking in the dashboard, then Refresh | `partially_refunded`, `refunded_centavos` set, stock held until return |
| T15 | Forged `amount` in the Pay request body | Ignored; the checkout uses the DB amount |

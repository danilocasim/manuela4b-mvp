# Data model

This is the spec for todo Phase 4. The SQL below is **design-level**: the migrations implement it, with pgTAP tests for each section.

Conventions:
- schema `public`;
- `snake_case`;
- `id bigint generated always as identity` unless the table is keyed by `auth.users.id`;
- money is `bigint` **centavos**;
- times are `timestamptz` (business day = `Asia/Manila`);
- every table has `enable row level security` and **no** policy that grants by default.

## 1. Extensions and enums

```sql
create extension if not exists btree_gist;   -- venue exclusion constraint
create extension if not exists citext;       -- case-insensitive usernames/emails

create type street as enum ('Duhat','Santol','Mansanas','Granada','Guyabano','Atis','Ubas');
create type app_role as enum ('resident','admin');
create type homeowner_status as enum ('pending','active','inactive');
create type ownership as enum ('Owner','Tenant','Caretaker');
create type pay_method as enum ('gcash','maya','cash','other');       -- cash/other: legacy rows only
create type pay_source as enum ('paymongo','admin');
create type pay_status as enum ('paid','pending');                    -- pending: legacy undated rows
create type venue as enum ('court','clubhouse');
create type reservation_status as enum ('pending','approved','rejected');
create type eq_state as enum ('pending_payment','confirmed','checked_out','returned','cancel_requested','cancelled','payment_review');
create type eq_finance as enum ('free','unpaid','paid','partially_refunded','refund_due','refunded');
create type pay_mode as enum ('test','live');
create type feedback_type as enum ('suggestion','concern','incident');
create type feedback_status as enum ('new','in_review','resolved');
create type urgency as enum ('low','medium','high');
create type attempt_purpose as enum ('dues','facility','equipment');
create type attempt_status as enum ('created','paid','expired','failed','review');
```

## 2. Tables

### 2.1 Identity and households

```sql
create table homeowners (
  id bigint generated always as identity primary key,
  first_name text not null, last_name text not null,
  street street not null, house text not null check (house ~ '^\d{1,4}[A-Za-z]?$'),
  email citext, contact text,
  monthly_due_centavos bigint not null default 25000 check (monthly_due_centavos >= 0),
  status homeowner_status not null default 'pending',
  archived_at timestamptz, prev_status homeowner_status,
  dues_start date check (dues_start is null or extract(day from dues_start) = 1),
  ownership ownership not null default 'Owner',
  emergency_name text, emergency_phone text, emergency_relation text,
  legacy_id text unique,                       -- import key (Phase 11)
  created_at timestamptz not null default now()
);
create unique index homeowners_name_address_uq on homeowners (lower(first_name||' '||last_name), street, house);
create unique index homeowners_email_uq on homeowners (email) where email is not null;

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role app_role not null default 'resident',
  homeowner_id bigint references homeowners(id),
  username citext unique,
  phone_e164 text unique,                      -- normalized +639XXXXXXXXX for identifier login
  photo_path text,
  created_at timestamptz not null default now()
);

create table household_members (
  id bigint generated always as identity primary key,
  homeowner_id bigint not null references homeowners(id) on delete cascade,
  name text not null, relation text not null
);

create table applications (
  id bigint generated always as identity primary key,
  homeowner_id bigint not null unique references homeowners(id) on delete cascade,
  user_id uuid not null references auth.users(id),
  submitted_at timestamptz not null default now(),
  id_front_path text not null, id_back_path text,      -- back nullable for legacy
  terms_version text not null, terms_accepted_at timestamptz not null,
  reviewed_by uuid references auth.users(id), reviewed_at timestamptz
);

create table app_settings (
  id boolean primary key default true check (id),      -- single row
  default_due_centavos bigint not null default 25000,
  due_day smallint not null default 10 check (due_day between 1 and 28)
);
```

**Signup trigger** (`on auth.users insert`). It reads only `raw_user_meta_data->>'username'` and the street, house and name fields, and validates them inside the trigger. It creates:
- a `profiles` row with role **always** `resident`;
- a `pending` `homeowners` row.

The `applications` row is created by the Server Action after the ID uploads succeed.

### 2.2 Ledger

Migration order: create `payment_attempts` (§2.6) before `payments`, because `payments.attempt_id` references it.

```sql
create table receipt_counters (prefix text, year int, last int not null default 0, primary key (prefix, year));

create table payments (
  id bigint generated always as identity primary key,
  homeowner_id bigint not null references homeowners(id),
  period date not null check (extract(day from period) = 1),
  amount_centavos bigint not null check (amount_centavos > 0 and amount_centavos <= 10000000),
  method pay_method not null, source pay_source not null,
  status pay_status not null default 'paid',
  paid_at timestamptz,                                  -- null only for legacy pending rows
  receipt_no text unique,                               -- PM-XXXXXXXX | ADM-YYYY-NNNN
  reference text, notes text,
  collector_id uuid references auth.users(id),
  attempt_id bigint unique references payment_attempts(id),
  archived_at timestamptz, resident_archived_at timestamptz,
  legacy_id text unique,
  created_at timestamptz not null default now(),
  check (status = 'pending' or (paid_at is not null and receipt_no is not null))
);
create index payments_homeowner_period on payments (homeowner_id, period) where status = 'paid';

create view v_period_paid with (security_invoker = true) as
  select homeowner_id, period, sum(amount_centavos) as paid_centavos
  from payments where status = 'paid' group by homeowner_id, period;
```

- Archived payments **still count** toward `v_period_paid`; archiving only hides them.
- `ADM-` numbers come from `receipt_counters` under `select … for update`.
- `PM-` numbers are `PM-` + the last 8 characters of the checkout id, uppercased (the legacy rule). The unique index guarantees one receipt per checkout.
- Rate history (D26, migration `20261111000100`): `dues_rates (homeowner_id, effective_from, monthly_due_centavos)`, primary key `(homeowner_id, effective_from)`. A trigger on `homeowners` keeps it: insert → one row from `1900-01-01`; a changed `monthly_due_centavos` → a row from **next month** (upserted), or a replaced single row while nothing has been billed yet (`dues_start` null or in the future). `due_for(homeowner, period)` returns the rate of one month; `remaining_due`, `open_bills` and the app's `bills()` use it, so a raise never re-opens months already billed. `homeowners.monthly_due_centavos` is the configured (latest) rate. RLS: select for admins and the household itself.

### 2.3 Facilities

```sql
create table facilities (id text primary key, name text not null, venue venue not null, active boolean not null default true);
-- seed: ('court','Court','court'), ('tennis','Tennis Court','court'), ('clubhouse','Clubhouse','clubhouse')

create table facility_rates (from_hour smallint primary key check (from_hour between 0 and 23), rate_centavos bigint not null check (rate_centavos >= 0));
-- seed: (6, 20000), (16, 30000); open hours 06:00–22:00 enforced in create_reservation

create table reservations (
  id bigint generated always as identity primary key,
  ref text unique not null,                             -- RSV-NNNN
  homeowner_id bigint not null references homeowners(id),
  resident_name_snapshot text not null,
  facility_id text not null references facilities(id),
  venue venue not null,                                 -- copied from facility (trigger) for the constraint
  slot tstzrange not null check (lower(slot) < upper(slot)),
  total_centavos bigint not null check (total_centavos >= 0),
  paid_centavos bigint not null default 0 check (paid_centavos in (0, total_centavos)),   -- full payment only (D10)
  paid_at timestamptz, method pay_method, receipt_no text unique,
  status reservation_status not null default 'pending',
  review text check (review in ('conflict')),
  purpose text, archived_at timestamptz, legacy_id text unique,
  created_at timestamptz not null default now(),
  -- A row occupies its venue when it is not rejected, not parked for conflict review, and paid or approved.
  holds_slot boolean generated always as
    (status <> 'rejected' and review is null and (paid_centavos > 0 or status = 'approved')) stored,
  constraint reservations_no_overlap exclude using gist (venue with =, slot with &&) where (holds_slot)
);
```

A paid row that loses the race can't be written as occupying. `settle_payment_attempt` first tries to mark the row paid and approved. If that raises the exclusion violation (`23P01`), it writes the payment with `review = 'conflict'` instead. That makes `holds_slot` false, so the money is recorded without taking the slot, and an officer resolves it (A18). Approving a conflict row clears `review`, so it then has to pass the constraint like any other booking.

### 2.4 Equipment

```sql
create table equipment (
  id bigint generated always as identity primary key,
  name text not null, category text not null default 'General',
  stock int not null check (stock >= 0),
  rate_centavos bigint check (rate_centavos >= 0),      -- null = not bookable, 0 = free
  enabled boolean not null default false, notes text,
  check (not enabled or (stock > 0 and rate_centavos is not null))
);

create table equipment_bookings (
  id bigint generated always as identity primary key,
  ref text unique not null,                             -- EQ-YYYY-NNNN
  homeowner_id bigint not null references homeowners(id),
  start_date date not null, end_date date not null check (end_date >= start_date and end_date - start_date < 14),
  days int generated always as (end_date - start_date + 1) stored,
  total_centavos bigint not null check (total_centavos >= 0),
  refunded_centavos bigint not null default 0 check (refunded_centavos between 0 and total_centavos),
  state eq_state not null, finance eq_finance not null, mode pay_mode not null default 'live',
  picked_up_at timestamptz, returned_at timestamptz, paid_at timestamptz,
  created_at timestamptz not null default now()
);

create table equipment_booking_items (
  booking_id bigint not null references equipment_bookings(id) on delete cascade,
  equipment_id bigint not null references equipment(id),
  name_snapshot text not null, qty int not null check (qty > 0), rate_centavos_snapshot bigint not null,
  primary key (booking_id, equipment_id)
);
```

### 2.5 Community

```sql
create table announcements (id bigint generated always as identity primary key, title text not null check (length(title) between 4 and 120),
  body text not null check (length(body) between 10 and 2000), posted_by uuid not null references auth.users(id),
  posted_at timestamptz not null default now(), archived_at timestamptz);

create table feedback (
  id bigint generated always as identity primary key,
  homeowner_id bigint not null references homeowners(id),
  type feedback_type not null, subject text not null, message text not null check (length(message) <= 2000),
  status feedback_status not null default 'new',
  reply text check (length(reply) <= 5000), replied_at timestamptz, replied_by uuid references auth.users(id),
  ref text unique,                                      -- IR-YYYY-NNNN for incidents
  category text, location text, incident_date date, urgency urgency,
  archived_at timestamptz, resident_archived_at timestamptz,
  created_at timestamptz not null default now(),
  check (type <> 'incident' or (ref is not null and category is not null and location is not null and incident_date is not null and urgency is not null))
);

create table feedback_photos (id bigint generated always as identity primary key,
  feedback_id bigint not null references feedback(id) on delete cascade, path text not null, caption text);
-- max 5 per feedback: enforced by trigger

create table notification_reads (user_id uuid primary key references auth.users(id) on delete cascade, read_until timestamptz not null);
```

### 2.6 Integration and audit

```sql
create table payment_attempts (
  id bigint generated always as identity primary key,
  purpose attempt_purpose not null, target_id bigint not null,
  homeowner_id bigint not null references homeowners(id),
  amount_centavos bigint not null check (amount_centavos > 0), currency text not null default 'PHP' check (currency = 'PHP'),
  method pay_method not null check (method in ('gcash','maya')), mode pay_mode not null,
  checkout_id text unique, checkout_url text,
  status attempt_status not null default 'created',
  challenge_id bigint, created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(), settled_at timestamptz, last_checked_at timestamptz
);

create table webhook_events (provider_event_id text primary key, type text not null, mode pay_mode not null,
  received_at timestamptz not null default now(), processed_at timestamptz, error text, payload jsonb not null);

create table payment_challenges (id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id), code_hash text not null, expires_at timestamptz not null,
  attempts smallint not null default 0, sends smallint not null default 1, last_sent_at timestamptz not null default now(),
  verified_at timestamptz, consumed_at timestamptz, attempt_id bigint unique references payment_attempts(id));

create table login_attempts (id bigint generated always as identity primary key, identifier_hash text not null,
  ip_hash text not null, ok boolean not null, at timestamptz not null default now());
create index on login_attempts (identifier_hash, at desc); create index on login_attempts (ip_hash, at desc);

create table email_log (id bigint generated always as identity primary key, kind text not null, to_hash text not null,
  resend_id text, idempotency_key text unique, status text not null, at timestamptz not null default now());

create table activity_log (id bigint generated always as identity primary key,
  homeowner_id bigint references homeowners(id), type text not null, text text not null, diff jsonb,
  actor_id uuid references auth.users(id), at timestamptz not null default now());
create index on activity_log (homeowner_id, at desc);
revoke update, delete on activity_log, payments, webhook_events from authenticated, anon;
```

## 3. Helper functions (used in policies)

```sql
create function auth_role() returns app_role language sql stable security definer set search_path = public as
  $$ select role from profiles where id = auth.uid() $$;
create function auth_homeowner_id() returns bigint language sql stable security definer set search_path = public as
  $$ select homeowner_id from profiles where id = auth.uid() $$;
create function is_admin() returns boolean language sql stable security definer set search_path = public as
  $$ select coalesce(auth_role() = 'admin', false) $$;
create function is_active_resident() returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from profiles p join homeowners h on h.id = p.homeowner_id
       where p.id = auth.uid() and p.role = 'resident' and h.status = 'active' and h.archived_at is null
       and exists (select 1 from auth.users u where u.id = p.id and u.email_confirmed_at is not null)) $$;
```

## 4. RLS policies

| Table | Policy |
| --- | --- |
| `homeowners` | **select:** `is_admin() or id = auth_homeowner_id()`. **update:** `is_admin()`. Residents edit their own contact through `update_my_profile()` (column allow-list). |
| `profiles` | **select:** `is_admin() or id = auth.uid()`. **update:** own `photo_path` only, via `update_my_photo()`. |
| `household_members` | **select / insert / delete:** `is_admin() or (homeowner_id = auth_homeowner_id() and is_active_resident())` |
| `applications` | **select:** `is_admin() or user_id = auth.uid()`. **insert:** `user_id = auth.uid()` while pending. No update except through `approve_application()`. |
| `payments` | **select:** `is_admin() or (homeowner_id = auth_homeowner_id() and is_active_resident())`. Writes only through functions; residents toggle `resident_archived_at` via `set_my_receipt_archived(id, bool)`. |
| `reservations` | **select:** `is_admin() or homeowner_id = auth_homeowner_id()`. Writes via functions. |
| `equipment_bookings`, `equipment_booking_items` | Same pattern as reservations. |
| `facilities`, `facility_rates`, `equipment` | **select:** any authenticated user with `is_active_resident() or is_admin()`. **write:** `is_admin()` (equipment through `set_equipment()`). |
| `announcements` | **select:** `is_admin() or (archived_at is null and is_active_resident())`. **write:** `is_admin()` |
| `feedback`, `feedback_photos` | **select:** `is_admin() or homeowner_id = auth_homeowner_id()`. **insert:** own, active. **update:** admin (status, reply, archive) or own `resident_archived_at` via a function. |
| `notification_reads` | own row only (`user_id = auth.uid()`) |
| `activity_log` | **select:** `is_admin()`. Inserts only from `security definer` functions. |
| `payment_attempts`, `webhook_events`, `payment_challenges`, `login_attempts`, `email_log`, `receipt_counters`, `app_settings` (write) | No policies for `authenticated`, so only the service role and functions touch them. `app_settings` select is allowed for everyone authenticated. |

## 5. Postgres functions (RPC)

All are `security definer`, `set search_path = public`, and begin with an explicit permission check. Errors use `raise exception using errcode = 'P0001', message = '<code>'`, and the app maps the code to the prototype's copy.

| Function | Caller | Checks / locks | Effect |
| --- | --- | --- | --- |
| `approve_application(p_homeowner bigint)` | admin | homeowner pending, email confirmed | status → active, `dues_start` = first of the current month, stamps the application review, activity |
| `record_admin_payment(p_homeowner, p_period, p_paid_on, p_method, p_reference, p_notes)` | admin | lock homeowner; period ≤ current month; remaining > 0; `paid_on ≤ today` | insert `ADM-` receipt, amount = remaining; activity |
| `edit_payment(p_id, p_period, p_paid_on, p_amount, p_method, p_notes)` | admin | not `PM-`; not archived; 0.01–100 000 pesos | update with the diff stored in activity |
| `set_monthly_dues(p_changes jsonb)` | admin | every value ≥ 0 | batch update + one activity row per change ("… from December 2026"); the new rate starts next month (D26) |
| `set_homeowner_status(p_id, p_status)` / `archive_homeowner(p_id, p_archive bool)` | admin | — | status and prev_status. Reactivating with `set_homeowner_status` moves `dues_start` to the current month (prototype rule); archive and restore are visibility only and never touch `dues_start` (migration 0600). The app also bans or unbans the Auth user |
| `create_reservation(p_facility, p_start timestamptz, p_end timestamptz, p_purpose)` | active resident | whole hours, 06:00–22:00 Manila, not in the past | priced from `facility_rates`; pending unpaid row; returns id and total |
| `approve_reservation(p_id)` / `reject_reservation(p_id)` | admin | exclusion constraint | status change; conflict error → `slot_taken` |
| `book_equipment(p_items jsonb, p_start date, p_end date)` | active resident | lock the `equipment` rows (`for update`); available = stock − peak daily commitment (overdue `checked_out` holds indefinitely) | insert booking and items; free → `confirmed`/`free`, otherwise `pending_payment`/`unpaid` |
| `equipment_transition(p_id, p_action text)` | admin or owner | state machine (payments.md §5) | `pickup` (within dates), `return`, `cancel`, `request_cancel`, `mark_refunded(amount)` |
| `set_equipment(p_id, …)` | admin | stock ≥ peak committed; enable requires stock > 0 and a rate | upsert |
| `settle_payment_attempt(p_attempt bigint, p_provider jsonb)` | service role | lock the attempt; idempotent on status `paid` | dues → `PM-` receipt (≤ remaining); facility → paid, then approved or conflict; equipment → paid, then confirmed or `payment_review` |
| `expire_stale_attempts(p_older_than interval)` | service role | — | `created` → `expired`; release `pending_payment` equipment holds |
| `next_ref(p_prefix text)` | internal | locks `receipt_counters` | `ADM-2026-0001`, `IR-2026-0001`, `EQ-2026-0001`, `RSV-…` |

## 6. Storage

Buckets, all private:

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
 ('id-documents','id-documents', false, 5242880, array['image/jpeg','image/png','image/webp']),
 ('incident-photos','incident-photos', false, 5242880, array['image/jpeg','image/png','image/webp']),
 ('avatars','avatars', false, 2097152, array['image/jpeg','image/png','image/webp']);
```

Policies on `storage.objects`. The path prefix is the owner key: `(storage.foldername(name))[1]`.

| Bucket | select | insert | delete |
| --- | --- | --- | --- |
| `id-documents` | `is_admin() or (storage.foldername(name))[1] = auth.uid()::text` | owner while pending (signed upload URLs are issued by the server anyway) | admin (retention job, decision O5) |
| `incident-photos` | `is_admin() or (storage.foldername(name))[1] = auth_homeowner_id()::text` | owner, active | admin |
| `avatars` | authenticated | `name = auth.uid()::text || '.' || ext` | owner |

## 7. Data the UI derives (no tables)

| UI | Source |
| --- | --- |
| Dues standing, streak, month tiles, street board | `lib/domain.ts` `bills()` / `standing()` over `homeowners` + `v_period_paid` |
| Reports A25–A30 | `lib/analytics.ts` over date-filtered `payments`, `reservations`, `equipment_bookings`, `feedback` |
| Notifications | union query per role ordered by time, plus `notification_reads.read_until` |
| Command palette search | admin-only Server Action: `homeowners` (name, street, house, username, email), `payments.receipt_no`, `feedback.ref` |

-- pgTAP: RLS, constraints and the atomic functions (todo P4.2–P4.6).
-- Runs against the seeded local stack: `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

create temp table ids as
select
  (select id from public.profiles where username = 'mcsantos') as maria_uid,
  (select homeowner_id from public.profiles where username = 'mcsantos') as maria_hid,
  (select id from public.profiles where username = 'rodelocampo92') as other_uid,
  (select homeowner_id from public.profiles where username = 'rodelocampo92') as other_hid;
grant select on ids to authenticated, anon;

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

/* ---------- anon ---------- */
set local role anon;
select throws_ok('select count(*) from public.payments', '42501', null, 'anon cannot read payments');
reset role;

/* ---------- resident isolation ---------- */
select pg_temp.act_as((select maria_uid from ids));
select is((select count(*) from public.payments where homeowner_id <> (select maria_hid from ids))::int, 0, 'Maria sees no other household''s payments');
select ok((select count(*) from public.payments) > 0, 'Maria sees her own payments');
select is((select count(*) from public.homeowners)::int, 1, 'Maria sees only her own homeowner row');
select is((select count(*) from public.activity_log where type <> 'reminder')::int, 0, 'residents never see officer activity');
select throws_ok('update public.payments set amount_centavos = 1', '42501', null, 'residents cannot update payments directly');
select throws_ok($$select public.approve_application(1)$$, '42501', 'forbidden', 'residents cannot approve applications');
select throws_ok($$select public.edit_payment(1, '2026-01-01', '2026-01-02', 100, 'gcash', 'x', null)$$, '42501', 'forbidden', 'residents cannot edit payments');

/* ---------- facility occupancy (P4.3) ---------- */
select lives_ok($$select public.create_reservation('court', public.manila_today() + 30, 8, 10, 'test', 'gcash')$$, 'an active resident can request a free slot');
select lives_ok($$select public.create_reservation('tennis', public.manila_today() + 30, 9, 11, 'test', 'maya')$$, 'unpaid requests do not hold the venue, so an overlapping request is allowed');
reset role;
select throws_ok(
  $$update public.reservations set status = 'approved' where purpose = 'test' and homeowner_id = (select maria_hid from ids)$$,
  '23P01', null, 'two occupying rows on the shared court venue are rejected');

/* ---------- equipment: last unit and overdue holds (P4.6, P8.6) ---------- */
select pg_temp.act_as((select maria_uid from ids));
select throws_ok($$select public.book_equipment('[{"id":4,"qty":1}]', public.manila_today() + 40, public.manila_today() + 41)$$, 'P0001', 'not_enough_stock', 'an overdue sound system keeps holding its only unit for future dates');
select lives_ok($$select public.book_equipment('[{"id":3,"qty":4}]', public.manila_today() + 40, public.manila_today() + 41)$$, 'all four tents can be booked once');
select throws_ok($$select public.book_equipment('[{"id":3,"qty":1}]', public.manila_today() + 41, public.manila_today() + 42)$$, 'P0001', 'not_enough_stock', 'a booking overlapping the last unit fails');
reset role;

/* ---------- ledger integrity (P4.2) ---------- */
select throws_ok(
  $$insert into public.webhook_events (provider_event_id, type, mode, payload) values ('evt_dup', 't', 'test', '{}'), ('evt_dup', 't', 'test', '{}')$$,
  '23505', null, 'a duplicate provider_event_id is rejected');
select throws_ok(
  $$insert into public.payments (homeowner_id, period, amount_centavos, method, source, status, paid_at, receipt_no) select maria_hid, '2026-11-01', 100, 'gcash', 'admin', 'paid', now(), 'ADM-2025-0001' from ids$$,
  '23505', null, 'receipt numbers are unique');
select is(public.next_ref('IR', 2031), 'IR-2031-0001', 'a new year restarts the IR sequence at 0001');

/* ---------- officer functions (P4.6, P6.3, P6.5, P7.6, A20) ---------- */
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000ad', 'authenticated', 'authenticated', 'officer@test.local', '', now(), '{}', '{}', now(), now(), '', '', '', '');
update public.profiles set role = 'admin', display_name = 'Test Officer' where id = '00000000-0000-4000-a000-0000000000ad';
select pg_temp.act_as('00000000-0000-4000-a000-0000000000ad');
select lives_ok(
  $$select public.admin_save_homeowner(1, '{"first_name":"Joy","last_name":"Robles","street":"Duhat","house":"2","contact":"0917 000 0000","email":"joy@example.com","monthly_due_centavos":30000,"status":"active"}')$$,
  'an officer can edit a homeowner');
select is((select text from public.activity_log where homeowner_id = 1 order by id desc limit 1), 'Updated contact, email, monthly due ₱250 → ₱300', 'the edit is logged with the changed fields');
select lives_ok($$select public.edit_payment((select id from public.payments where receipt_no like 'ADM-%' order by id limit 1), '2025-01-01', '2025-01-05', 12345, 'maya', 'REF-1234', 'corrected')$$, 'an officer can edit an ADM receipt');
select throws_ok($$select public.edit_payment((select id from public.payments where receipt_no like 'PM-%' order by id limit 1), '2025-01-01', '2025-01-05', 100, 'gcash', 'x', null)$$, 'P0001', 'locked_paymongo', 'PayMongo receipts cannot be edited');
select lives_ok($$select public.archive_homeowner(1, true)$$, 'an officer can archive a household');
reset role;
select lives_ok($$select public.record_equipment_refund((select id from public.equipment_bookings where finance = 'paid' and total_centavos > 0 order by id limit 1), 100)$$, 'a partial provider refund is recorded');

select * from finish();
rollback;

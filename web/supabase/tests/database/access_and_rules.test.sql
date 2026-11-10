-- pgTAP: RLS, constraints and the atomic functions (todo P4.2–P4.6).
-- Runs against the seeded local stack: `supabase test db`.
begin;
create extension if not exists pgtap with schema extensions;
select plan(49);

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
select is((select text from public.activity_log where homeowner_id = 1 order by id desc limit 1),
          'Updated contact, email, monthly due ₱250 → ₱300 from ' || to_char(public.current_period() + interval '1 month', 'FMMonth YYYY'),
          'the edit is logged with the changed fields and when the new rate starts');
select lives_ok($$select public.edit_payment((select id from public.payments where receipt_no like 'ADM-%' order by id limit 1), '2025-01-01', '2025-01-05', 12345, 'maya', 'REF-1234', 'corrected')$$, 'an officer can edit an ADM receipt');
select throws_ok($$select public.edit_payment((select id from public.payments where receipt_no like 'PM-%' order by id limit 1), '2025-01-01', '2025-01-05', 100, 'gcash', 'x', null)$$, 'P0001', 'locked_paymongo', 'PayMongo receipts cannot be edited');
select lives_ok($$select public.archive_homeowner(1, true)$$, 'an officer can archive a household');
create temp table before_restore as select dues_start, prev_status from public.homeowners where id = 1;
select lives_ok($$select public.archive_homeowner(1, false)$$, 'an officer can restore it');
select is((select h.status::text || ' ' || h.dues_start::text from public.homeowners h where h.id = 1),
          (select b.prev_status::text || ' ' || b.dues_start::text from before_restore b), 'restoring brings back the status and keeps dues_start (archive is visibility only)');
select lives_ok($$select public.archive_homeowner(1, true)$$, 'archived again for the tests below');
select lives_ok($$select public.record_admin_payment((select maria_hid from ids), '2026-10-01', public.manila_today(), 'gcash', '9012 345 678901', null)$$, 'an officer records Maria''s open October');
select throws_ok($$select public.record_admin_payment((select maria_hid from ids), '2026-10-01', public.manila_today(), 'maya', '1111 222 333444', null)$$, 'P0001', 'already_settled', 'a second officer recording the same month gets "already settled" (P7.6)');
reset role;
select lives_ok($$select public.record_equipment_refund((select id from public.equipment_bookings where finance = 'paid' and total_centavos > 0 order by id limit 1), 100)$$, 'a partial provider refund is recorded');

/* ---------- settlement (P4.6, P7.3, P8.2): overlapping paid requests, idempotency, already paid ---------- */
create temp table s as
select
  (select id from public.profiles where username = 'mcsantos') as uid_a,
  (select p.id from public.profiles p join public.homeowners h on h.id = p.homeowner_id where h.status = 'active' and h.archived_at is null and p.username <> 'mcsantos' order by h.id limit 1) as uid_b;
insert into public.reservations (ref, homeowner_id, resident_name_snapshot, facility_id, venue, slot, total_centavos, method, status, purpose)
select 'RSV-T001', (select homeowner_id from public.profiles where id = uid_a), 'A', 'court', 'court',
       tstzrange(public.manila_ts(public.manila_today() + 50, 10), public.manila_ts(public.manila_today() + 50, 12)), 40000, 'gcash', 'pending', 'pgtap'
from s;
insert into public.reservations (ref, homeowner_id, resident_name_snapshot, facility_id, venue, slot, total_centavos, method, status, purpose)
select 'RSV-T002', (select homeowner_id from public.profiles where id = uid_b), 'B', 'tennis', 'court',
       tstzrange(public.manila_ts(public.manila_today() + 50, 11), public.manila_ts(public.manila_today() + 50, 13)), 40000, 'maya', 'pending', 'pgtap'
from s;
insert into public.payment_attempts (purpose, target_id, homeowner_id, amount_centavos, method, mode, checkout_id, created_by)
select 'facility', r.id, r.homeowner_id, r.total_centavos, r.method, 'test', 'cs_pgtap_' || r.ref, p.id
from public.reservations r join public.profiles p on p.homeowner_id = r.homeowner_id where r.ref in ('RSV-T001', 'RSV-T002');
select is(public.settle_payment_attempt((select id from public.payment_attempts where checkout_id = 'cs_pgtap_RSV-T001'), '{"payment_id":"pay_a","method":"gcash"}')->>'outcome', 'approved', 'the first paid request takes the slot');
select is(public.settle_payment_attempt((select id from public.payment_attempts where checkout_id = 'cs_pgtap_RSV-T002'), '{"payment_id":"pay_b","method":"maya"}')->>'outcome', 'conflict', 'an overlapping paid request on the shared court venue becomes a conflict');
select is((select review || '/' || paid_centavos::text || '/' || holds_slot::text from public.reservations where ref = 'RSV-T002'), 'conflict/40000/false', 'the conflict keeps the money on record without holding the slot');
select is(public.settle_payment_attempt((select id from public.payment_attempts where checkout_id = 'cs_pgtap_RSV-T001'), '{"payment_id":"pay_a"}')->>'outcome', 'already_settled', 'settling the same attempt twice changes nothing');
insert into public.payment_attempts (purpose, target_id, homeowner_id, amount_centavos, method, mode, checkout_id, created_by)
select 'dues', 202610, (select homeowner_id from public.profiles where id = uid_a), 25000, 'gcash', 'test', 'cs_pgtap_dues', uid_a from s;
select is(public.settle_payment_attempt((select id from public.payment_attempts where checkout_id = 'cs_pgtap_dues'), '{"payment_id":"pay_c","method":"gcash"}')->>'reason', 'already_paid', 'a dues payment for a month the officer already settled goes to review, not the ledger');
select is((select count(*)::int from public.payments where attempt_id = (select id from public.payment_attempts where checkout_id = 'cs_pgtap_dues')), 0, 'no receipt is created for the duplicate dues payment');

/* ---------- signup trigger (P4.1) and a pending applicant (P4.5) ---------- */
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000a1', 'authenticated', 'authenticated', 'applicant@test.local', '', now(), '{}',
  '{"application": true, "username": "new.applicant", "first_name": "Nora", "last_name": "Applicant", "street": "Duhat", "house": "9", "contact": "0917 123 4567"}', now(), now(), '', '', '', '');
select is((select p.role::text || '/' || h.status::text from public.profiles p join public.homeowners h on h.id = p.homeowner_id where p.id = '00000000-0000-4000-a000-0000000000a1'),
  'resident/pending', 'a self-registration creates a resident profile and a pending homeowner');
insert into public.applications (homeowner_id, user_id, id_front_path, id_back_path, terms_version, terms_accepted_at)
select homeowner_id, id, id || '/front.png', id || '/back.png', 'test', now() from public.profiles where id = '00000000-0000-4000-a000-0000000000a1';
select pg_temp.act_as('00000000-0000-4000-a000-0000000000a1');
select is((select count(*)::int from public.applications), 1, 'a pending applicant sees only their own application');
select is((select count(*)::int from public.payments) + (select count(*)::int from public.announcements) + (select count(*)::int from public.equipment), 0,
  'a pending applicant sees no payments, announcements or equipment');
reset role;

/* ---------- RLS matrix (P4.5) ---------- */
select is((select count(*)::int from information_schema.role_table_grants where grantee = 'anon' and table_schema = 'public'), 0, 'anon holds no privilege on any public table');
select is((select count(*)::int from pg_policies where schemaname = 'public' and (coalesce(qual, '') || coalesce(with_check, '')) ilike '%user_metadata%'), 0, 'no policy reads user_metadata');

create or replace function pg_temp.foreign_rows(p_hid bigint) returns int language plpgsql as $$
declare t text; n int; total int := 0;
begin
  for t in select table_name from information_schema.columns where table_schema = 'public' and column_name = 'homeowner_id' loop
    execute format('select count(*) from public.%I where homeowner_id is distinct from $1', t) into n using p_hid;
    total := total + n;
  end loop;
  return total;
end $$;
select pg_temp.act_as((select maria_uid from ids));
select is(pg_temp.foreign_rows((select maria_hid from ids)), 0, 'Maria sees no other household''s rows in any table that has a homeowner_id');
reset role;

select pg_temp.act_as((select other_uid from ids)); -- rodelocampo92: inactive household
select is((select count(*)::int from public.payments) + (select count(*)::int from public.reservations) + (select count(*)::int from public.announcements), 0,
  'an inactive household sees no payments, bookings or announcements');
select throws_ok($$select public.create_reservation('court', public.manila_today() + 31, 8, 9, 'x', 'gcash')$$, '42501', 'not_active_resident', 'an inactive household cannot book');
reset role;
update public.homeowners set archived_at = now() where id = (select homeowner_id from public.profiles where id = (select uid_b from s));
select pg_temp.act_as((select uid_b from s));
select is((select count(*)::int from public.payments) + (select count(*)::int from public.announcements), 0, 'an archived household sees no payments or announcements');
reset role;

create temp table expected as
select table_name::text as t, 0 as n from information_schema.role_table_grants
where grantee = 'authenticated' and table_schema = 'public' and privilege_type = 'SELECT' and table_name <> 'notification_reads';
do $$ declare r record; c int; begin
  for r in select t from expected loop execute format('select count(*) from public.%I', r.t) into c; update expected set n = c where t = r.t; end loop;
end $$;
grant select on expected to authenticated;
create or replace function pg_temp.officer_gaps() returns text language plpgsql as $$
declare r record; c int; gaps text := '';
begin
  for r in select t, n from expected order by t loop
    execute format('select count(*) from public.%I', r.t) into c;
    if c <> r.n then gaps := gaps || r.t || ' '; end if;
  end loop;
  return gaps;
end $$;
select pg_temp.act_as('00000000-0000-4000-a000-0000000000ad');
select is(pg_temp.officer_gaps(), '', 'an officer reads every row of every table granted to authenticated');

/* ---------- append-only ledger (P4.2) ---------- */
select throws_ok('delete from public.payments', '42501', null, 'even an officer cannot delete payments directly');
select throws_ok('update public.activity_log set text = text', '42501', null, 'activity_log cannot be updated');
select throws_ok('delete from public.activity_log', '42501', null, 'activity_log rows cannot be deleted');
reset role;

/* ---------- a rejected booking never holds the venue (P4.3); IR numbering (P4.4) ---------- */
select lives_ok($$
  insert into public.reservations (ref, homeowner_id, resident_name_snapshot, facility_id, venue, slot, total_centavos, paid_centavos, method, status, purpose)
  select 'RSV-T003', (select maria_hid from ids), 'C', 'tennis', 'court', (select slot from public.reservations where ref = 'RSV-T001'), 40000, 40000, 'gcash', 'rejected', 'pgtap'
$$, 'a rejected (even paid) booking never blocks the slot');
select is(public.next_ref('IR', 2031), 'IR-2031-0002', 'IR references increase within a year');

select * from finish();
rollback;

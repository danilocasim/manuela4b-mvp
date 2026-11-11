-- pgTAP: every function `authenticated` can call, with allowed, refused and invalid-input cases (todo P4.6).
-- The race cases (two sessions) are in scripts/concurrency-check.sh.
begin;
create extension if not exists pgtap with schema extensions;
select plan(85);

create temp table f as
select
  (select id from public.profiles where username = 'mcsantos') as maria_uid,
  (select homeowner_id from public.profiles where username = 'mcsantos') as maria_hid,
  (select min(id) from public.homeowners where status = 'active' and id <> (select homeowner_id from public.profiles where username = 'mcsantos')) as other_hid,
  (select min(h.id) from public.homeowners h join public.profiles p on p.homeowner_id = h.id join auth.users u on u.id = p.id
    where h.status = 'pending' and u.email_confirmed_at is not null) as pending_hid,
  (select max(h.id) from public.homeowners h where h.status = 'pending') as pending_hid2,
  (select min(id) from public.reservations where status = 'pending' and review is null and paid_centavos = 0 and lower(slot) > now()) as res_a,
  (select max(id) from public.reservations where status = 'pending' and review is null and paid_centavos = 0 and lower(slot) > now()) as res_b,
  (select min(id) from public.feedback where homeowner_id = (select homeowner_id from public.profiles where username = 'mcsantos')) as fb_mine,
  (select min(id) from public.payments where status = 'paid' and homeowner_id = (select homeowner_id from public.profiles where username = 'mcsantos')) as pay_mine,
  (select min(id) from public.payments where status = 'paid' and source = 'admin' and archived_at is null
    and homeowner_id <> (select homeowner_id from public.profiles where username = 'mcsantos')) as pay_other,
  (select min(id) from public.equipment_bookings) as booking;
grant select on f to authenticated;

create or replace function pg_temp.act_as(uid uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true),
         set_config('role', 'authenticated', true);
$$;

-- Runs one statement and reports how it ended: 'ok', 'refused', the P0001 code, or 'check:<constraint>'.
create or replace function pg_temp.outcome(p_sql text) returns text language plpgsql as $$
declare c text;
begin
  execute p_sql;
  return 'ok';
exception when others then
  get stacked diagnostics c = constraint_name;
  return case
    when sqlstate = '42501' or sqlerrm in ('forbidden', 'not_active_resident') then 'refused'
    when sqlstate = 'P0001' then sqlerrm
    when sqlstate = '23514' then 'check:' || c
    else sqlstate || ' ' || sqlerrm end;
end $$;

-- Calls from the list that were NOT refused (empty = every call refused).
create or replace function pg_temp.not_refused(p_calls text[]) returns text[] language plpgsql as $$
declare c text; r text; misses text[] := '{}';
begin
  foreach c in array p_calls loop
    r := pg_temp.outcome('select ' || c);
    if r <> 'refused' then misses := misses || (c || ' -> ' || r); end if;
  end loop;
  return misses;
end $$;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change)
values ('00000000-0000-0000-0000-000000000000', '00000000-0000-4000-a000-0000000000ad', 'authenticated', 'authenticated', 'officer@test.local', '', now(), '{}', '{}', now(), now(), '', '', '', '');
update public.profiles set role = 'admin', display_name = 'Test Officer' where id = '00000000-0000-4000-a000-0000000000ad';

/* ---------- who may call what ---------- */
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')), 0, 'anon can execute no public function');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute')
             and p.proname in ('create_payment_attempt', 'settle_payment_attempt', 'mark_attempt', 'expire_stale_attempts', 'record_equipment_refund',
                               'next_ref', 'resolve_login_email', 'account_state', 'remaining_due', 'eq_committed', 'handle_new_user', 'due_for', '_track_dues_rate',
                               'unfinished_checkouts', 'delete_unfinished_checkout')), 0,
          'payment settlement, refunds, numbering and login lookups are service-role only');

select pg_temp.act_as((select maria_uid from f));
select is(pg_temp.not_refused(array[
  format('public.admin_save_homeowner(%s, ''{}'')', (select other_hid from f)),
  format('public.admin_update_feedback(%s, ''resolved'', ''x'')', (select fb_mine from f)),
  format('public.approve_application(%s)', (select pending_hid from f)),
  format('public.approve_reservation(%s)', (select res_a from f)),
  format('public.reject_reservation(%s)', (select res_a from f)),
  format('public.archive_homeowner(%s, true)', (select other_hid from f)),
  format('public.edit_payment(%s, ''2026-01-01'', ''2026-01-01'', 100, ''gcash'', ''x'', null)', (select pay_other from f)),
  format('public.equipment_transition(%s, ''pickup'')', (select booking from f)),
  format('public.log_id_view(%s)', (select other_hid from f)),
  format('public.log_password_reset(%s)', (select other_hid from f)),
  format('public.log_reminder(%s, ''x'')', (select other_hid from f)),
  format('public.open_bills(%s)', (select other_hid from f)),
  'public.post_announcement(''Title here'', ''A body that is long enough'')',
  format('public.record_admin_payment(%s, ''2026-10-01'', public.manila_today(), ''gcash'', ''ref-1234'', null)', (select other_hid from f)),
  'public.set_announcement_archived(1, true)',
  'public.set_equipment(null, ''New item'', ''Misc'', 1, 0, null, true)',
  format('public.set_feedback_archived(%s, true)', (select fb_mine from f)),
  format('public.set_homeowner_status(%s, ''inactive'')', (select other_hid from f)),
  format('public.set_monthly_dues(''[{"id":%s,"centavos":0}]'')', (select other_hid from f)),
  format('public.set_payment_archived(%s, true)', (select pay_other from f)),
  format('public.set_reservation_archived(%s, true)', (select res_a from f)),
  format('public.save_household(%s, ''Owner'', null, ''[]'')', (select other_hid from f)),
  'public.set_my_photo(''someone-else.png'')'
]), '{}', 'a resident is refused every officer function and every other household');
reset role;

select pg_temp.act_as('00000000-0000-4000-a000-0000000000ad');
select is(pg_temp.not_refused(array[
  'public.book_equipment(''[{"id":1,"qty":1}]'', public.manila_today() + 5, public.manila_today() + 5)',
  'public.create_reservation(''court'', public.manila_today() + 5, 8, 9, ''x'', ''gcash'')',
  'public.submit_feedback(''suggestion'', ''Subject'', ''A message body'', null, null, null, null)',
  'public.update_my_profile(''A'', ''B'', ''09171234567'', ''Duhat'', ''1'')',
  format('public.set_my_receipt_archived(%s, true)', (select pay_mine from f)),
  format('public.set_my_feedback_archived(%s, true)', (select fb_mine from f))
]), '{}', 'an officer (no household) is refused the resident-only functions');

/* ---------- officer: allowed and invalid input ---------- */
select is(pg_temp.outcome(format('select public.approve_application(%s)', (select pending_hid from f))), 'ok', 'approve_application: allowed');
select is(pg_temp.outcome(format('select public.approve_application(%s)', (select pending_hid from f))), 'not_pending', 'approve_application: a second approval is refused');
select is(pg_temp.outcome('select public.approve_application(999999)'), 'not_found', 'approve_application: unknown household');

select is(pg_temp.outcome(format('select public.set_homeowner_status(%s, ''inactive'')', (select other_hid from f))), 'ok', 'set_homeowner_status: allowed');
select is(pg_temp.outcome(format('select public.set_homeowner_status(%s, ''pending'')', (select other_hid from f))), 'invalid_status', 'set_homeowner_status: pending is not a target');
select is(pg_temp.outcome(format('select public.set_homeowner_status(%s, ''active'')', (select pending_hid2 from f))), 'pending_use_applications', 'set_homeowner_status: applicants go through Applications');

select is(pg_temp.outcome(format('select public.admin_save_homeowner(%s, ''{"first_name":"Joy","last_name":"Robles","street":"Duhat","house":"2A","monthly_due_centavos":25000,"status":"active"}'')', (select other_hid from f))), 'ok', 'admin_save_homeowner: allowed');
select is(pg_temp.outcome(format('select public.admin_save_homeowner(%s, ''{"first_name":"Joy","last_name":"Robles","street":"Duhat","house":"2A","monthly_due_centavos":-1,"status":"active"}'')', (select other_hid from f))), 'invalid_due', 'admin_save_homeowner: negative due');
select is(pg_temp.outcome(format('select public.admin_save_homeowner(%s, ''{"first_name":"Joy","last_name":"Robles","street":"Duhat","house":"Lot 2","monthly_due_centavos":25000,"status":"active"}'')', (select other_hid from f))), 'check:homeowners_house_check', 'admin_save_homeowner: bad house number');

select is(pg_temp.outcome(format('select public.set_monthly_dues(''[{"id":%s,"centavos":30000}]'')', (select other_hid from f))), 'ok', 'set_monthly_dues: allowed');
select is(pg_temp.outcome(format('select public.set_monthly_dues(''[{"id":%s,"centavos":-5}]'')', (select other_hid from f))), 'invalid_due', 'set_monthly_dues: negative due');
select is(pg_temp.outcome('select public.set_monthly_dues(''[{"id":999999,"centavos":100}]'')'), 'not_found', 'set_monthly_dues: unknown household');

select is(pg_temp.outcome(format('select public.record_admin_payment(%s, ''2026-11-01'', public.manila_today(), ''cash'', ''ref-1234'', null)', (select other_hid from f))), 'invalid_method', 'record_admin_payment: only GCash and Maya');
select is(pg_temp.outcome(format('select public.record_admin_payment(%s, ''2026-11-01'', public.manila_today(), ''gcash'', ''ab'', null)', (select other_hid from f))), 'reference_required', 'record_admin_payment: reference required');
select is(pg_temp.outcome(format('select public.record_admin_payment(%s, ''2026-11-01'', public.manila_today() + 1, ''gcash'', ''ref-1234'', null)', (select other_hid from f))), 'future_date', 'record_admin_payment: no future dates');

select is(pg_temp.outcome(format('select public.edit_payment(%s, ''2026-01-01'', ''2026-01-01'', 0, ''gcash'', ''ref-1234'', null)', (select pay_other from f))), 'invalid_amount', 'edit_payment: amount must be positive');
select is(pg_temp.outcome(format('select public.edit_payment(%s, ''2026-01-15'', ''2026-01-01'', 100, ''gcash'', ''ref-1234'', null)', (select pay_other from f))), 'invalid_period', 'edit_payment: period is a month');
select is(pg_temp.outcome(format('select public.set_payment_archived(%s, true)', (select pay_other from f))), 'ok', 'set_payment_archived: allowed');
select is(pg_temp.outcome(format('select public.edit_payment(%s, ''2026-01-01'', ''2026-01-01'', 100, ''gcash'', ''ref-1234'', null)', (select pay_other from f))), 'archived', 'edit_payment: archived receipts are read-only');
select is(pg_temp.outcome('select public.set_payment_archived(999999, true)'), 'not_found', 'set_payment_archived: unknown receipt');

select is(pg_temp.outcome(format('select public.approve_reservation(%s)', (select res_a from f))), 'ok', 'approve_reservation: allowed');
select is(pg_temp.outcome(format('select public.reject_reservation(%s)', (select res_b from f))), 'ok', 'reject_reservation: allowed');
select is(pg_temp.outcome('select public.approve_reservation(999999)'), 'not_found', 'approve_reservation: unknown booking');
select is(pg_temp.outcome(format('select public.set_reservation_archived(%s, true)', (select res_b from f))), 'ok', 'set_reservation_archived: allowed');

select is(pg_temp.outcome('select public.post_announcement(''Water interruption'', ''No water on Saturday from 9 to 4.'')'), 'ok', 'post_announcement: allowed');
select is(pg_temp.outcome('select public.post_announcement(''Hi'', ''No water on Saturday from 9 to 4.'')'), 'check:announcements_title_check', 'post_announcement: title too short');
select is(pg_temp.outcome('select public.set_announcement_archived(999999, true)'), 'not_found', 'set_announcement_archived: unknown post');

select is(pg_temp.outcome(format('select public.admin_update_feedback(%s, ''in_review'', ''Thanks, we are on it.'')', (select fb_mine from f))), 'ok', 'admin_update_feedback: allowed');
select is(pg_temp.outcome(format('select public.admin_update_feedback(%s, ''resolved'', repeat(''x'', 5001))', (select fb_mine from f))), 'reply_too_long', 'admin_update_feedback: reply over 5000 characters');
select is(pg_temp.outcome(format('select public.set_feedback_archived(%s, true)', (select fb_mine from f))), 'ok', 'set_feedback_archived: allowed');

select is(pg_temp.outcome('select public.set_equipment(null, ''Folding fan'', ''Comfort'', 3, 0, null, true)'), 'ok', 'set_equipment: create allowed');
select is(pg_temp.outcome('select public.set_equipment(null, ''X'', ''Comfort'', 3, 0, null, true)'), 'invalid_name', 'set_equipment: name too short');
select is(pg_temp.outcome('select public.set_equipment(null, ''Folding fan'', ''Comfort'', -1, 0, null, true)'), 'invalid_stock', 'set_equipment: negative stock');
select is(pg_temp.outcome('select public.set_equipment(null, ''Folding fan'', ''Comfort'', 3, -100, null, true)'), 'invalid_rate', 'set_equipment: negative rate');
select is(pg_temp.outcome('select public.set_equipment(4, ''Sound system'', ''Audio'', 0, 150000, null, false)'), 'stock_below_peak', 'set_equipment: stock below what is committed');
select is(pg_temp.outcome('select public.set_equipment(null, ''Folding fan'', ''Comfort'', 3, null, null, true)'), 'rate_required', 'set_equipment: an item without a rate cannot be enabled');
select is(pg_temp.outcome(format('select public.equipment_transition(%s, ''explode'')', (select booking from f))), 'invalid_action', 'equipment_transition: unknown action');

select is(pg_temp.outcome(format('select public.save_household(%s, ''Owner'', null, (select jsonb_agg(jsonb_build_object(''name'', ''M'' || g)) from generate_series(1, 13) g))', (select other_hid from f))), 'too_many_members', 'save_household: at most 12 members');
select is(pg_temp.outcome(format('select public.log_id_view(%s)', (select other_hid from f))) || pg_temp.outcome(format('select public.log_password_reset(%s)', (select other_hid from f)))
          || pg_temp.outcome(format('select public.log_reminder(%s, ''Reminder sent'')', (select other_hid from f))) || pg_temp.outcome(format('select public.open_bills(%s)', (select other_hid from f))),
          'okokokok', 'officer logging and open_bills: allowed');
reset role;

/* ---------- rate history (D26): a changed rate starts next month ---------- */
select is(public.due_for((select other_hid from f), public.current_period()), 25000::bigint, 'set_monthly_dues keeps this month at the rate it was billed at');
select is(public.due_for((select other_hid from f), (public.current_period() + interval '1 month')::date), 30000::bigint, 'set_monthly_dues: the new rate starts next month');
select is((select count(*)::int from public.open_bills((select other_hid from f)) where due_centavos <> 25000), 0, 'open months keep their billed rate');
select ok((select text from public.activity_log where homeowner_id = (select other_hid from f) and type = 'rate' order by id desc limit 1) like '% from %', 'the rate log says when the change starts');
update public.homeowners set monthly_due_centavos = 20000 where id = (select pending_hid2 from f);
select is((select string_agg(effective_from::text || '=' || monthly_due_centavos, ',') from public.dues_rates where homeowner_id = (select pending_hid2 from f)),
          '1900-01-01=20000', 'a household with no bills yet simply takes the new rate');
update public.homeowners set monthly_due_centavos = 25000 where id = (select other_hid from f);
select is((select count(*)::int from public.dues_rates where homeowner_id = (select other_hid from f) and effective_from > public.current_period()), 0,
          'setting the rate back cancels the pending change');

/* ---------- resident: allowed and invalid input ---------- */
select pg_temp.act_as((select maria_uid from f));
select is(pg_temp.outcome('select public.update_my_profile(''Maria Clara'', ''Santos'', ''0917 555 0101'', ''Granada'', ''13'')'), 'ok', 'update_my_profile: allowed');
select is(pg_temp.outcome('select public.update_my_profile(''Maria Clara'', '' '', ''0917 555 0101'', ''Granada'', ''13'')'), 'check:homeowners_last_name_check', 'update_my_profile: blank last name');
select is(pg_temp.outcome('select public.update_my_profile(''Maria Clara'', ''Santos'', ''0917 555 0101'', ''Granada'', ''Block 7'')'), 'check:homeowners_house_check', 'update_my_profile: bad house number');
select is(pg_temp.outcome(format('select public.save_household(%s, ''Tenant'', ''{"name":"Jose","phone":"0917","relation":"Spouse"}'', ''[{"name":"Ana","relation":"Daughter"}]'')', (select maria_hid from f))), 'ok', 'save_household: own household allowed');
select is(pg_temp.outcome(format('select public.set_my_receipt_archived(%s, true)', (select pay_mine from f))), 'ok', 'set_my_receipt_archived: allowed');
select is(pg_temp.outcome(format('select public.set_my_receipt_archived(%s, true)', (select pay_other from f))), 'not_found', 'set_my_receipt_archived: another household''s receipt');
select is(pg_temp.outcome('select public.submit_feedback(''suggestion'', ''More benches'', ''Please add benches near the court.'', null, null, null, null)'), 'ok', 'submit_feedback: allowed');
select is(pg_temp.outcome('select public.submit_feedback(''incident'', ''Broken lamp'', ''The lamp post is broken.'', ''Lighting'', ''x'', public.manila_today(), ''low'')'), 'location_required', 'submit_feedback: incident needs a location');
select is(pg_temp.outcome('select public.submit_feedback(''incident'', ''Broken lamp'', ''The lamp post is broken.'', ''Lighting'', ''Gate 2'', public.manila_today() + 1, ''low'')'), 'invalid_incident_date', 'submit_feedback: incident date in the future');
select is(pg_temp.outcome('select public.submit_feedback(''incident'', ''Broken lamp'', ''The lamp post is broken.'', ''Lighting'', ''Gate 2'', public.manila_today(), null)'), 'incident_fields_required', 'submit_feedback: incident needs an urgency');
select is(pg_temp.outcome('select public.submit_feedback(''concern'', ''Hi'', ''Please fix the gate latch.'', null, null, null, null)'), 'check:feedback_subject_check', 'submit_feedback: subject too short');
select is(pg_temp.outcome(format('select public.set_my_feedback_archived(%s, true)', (select fb_mine from f))), 'ok', 'set_my_feedback_archived: allowed');
select is(pg_temp.outcome('select public.mark_notifications_read(null)') || pg_temp.outcome('select public.get_occupancy(public.manila_today(), public.manila_today() + 7)')
          || pg_temp.outcome('select public.get_equipment_commitments()') || pg_temp.outcome(format('select public.open_bills(%s)', (select maria_hid from f))),
          'okokokok', 'resident reads: notifications cursor, occupancy, equipment commitments and own open bills');
select is(pg_temp.outcome('select public.set_my_photo(null)'), 'ok', 'set_my_photo: clearing the photo is allowed');

select is(pg_temp.outcome('select public.create_reservation(''pool'', public.manila_today() + 5, 8, 9, ''x'', ''gcash'')'), 'invalid_facility', 'create_reservation: unknown facility');
select is(pg_temp.outcome('select public.create_reservation(''court'', public.manila_today() + 5, 5, 7, ''x'', ''gcash'')'), 'invalid_hours', 'create_reservation: outside 6:00–22:00');
select is(pg_temp.outcome('select public.create_reservation(''court'', public.manila_today() + 5, 8, 9, ''x'', ''cash'')'), 'invalid_method', 'create_reservation: only GCash and Maya');
select is(pg_temp.outcome('select public.create_reservation(''court'', public.manila_today() - 1, 8, 9, ''x'', ''gcash'')'), 'past_slot', 'create_reservation: past date');
select is(pg_temp.outcome('select public.create_reservation(''court'', public.manila_today() + 200, 8, 9, ''x'', ''gcash'')'), 'too_far', 'create_reservation: more than 180 days ahead');

select is(pg_temp.outcome('select public.book_equipment(''[{"id":3,"qty":1}]'', public.manila_today() - 1, public.manila_today())'), 'past_date', 'book_equipment: past start');
select is(pg_temp.outcome('select public.book_equipment(''[{"id":3,"qty":1}]'', public.manila_today() + 5, public.manila_today() + 4)'), 'invalid_range', 'book_equipment: end before start');
select is(pg_temp.outcome('select public.book_equipment(''[{"id":3,"qty":1}]'', public.manila_today() + 5, public.manila_today() + 19)'), 'too_long', 'book_equipment: over 14 days');
select is(pg_temp.outcome('select public.book_equipment(''[]'', public.manila_today() + 5, public.manila_today() + 5)'), 'empty_cart', 'book_equipment: empty cart');
select is(pg_temp.outcome('select public.book_equipment(''[{"id":3,"qty":0}]'', public.manila_today() + 5, public.manila_today() + 5)'), 'invalid_qty', 'book_equipment: zero quantity');
reset role;

/* ---------- service role: a verified code pays for exactly one checkout (P7.1) ---------- */
insert into public.payment_challenges (user_id, code_hash, expires_at, attempts, sends, last_sent_at, verified_at)
select maria_uid, 'test-hash', now() + interval '10 minutes', 0, 1, now(), now() from f;
insert into public.reservations (ref, homeowner_id, resident_name_snapshot, facility_id, venue, slot, total_centavos, method, status, purpose)
select 'RSV-STEPUP', maria_hid, 'Maria', 'court', 'court',
       tstzrange(public.manila_ts(public.manila_today() + 70, 9), public.manila_ts(public.manila_today() + 70, 10)), 20000, 'gcash', 'pending', 'pgtap' from f;
select is(pg_temp.outcome(format('select public.create_payment_attempt(%L, ''facility'', %s, ''gcash'', ''test'')', (select maria_uid from f),
          (select id from public.reservations where ref = 'RSV-STEPUP'))),
          'ok', 'create_payment_attempt: a verified code starts one checkout');
select is((select (consumed_at is not null)::text || '/' || (attempt_id is not null)::text from public.payment_challenges where user_id = (select maria_uid from f) order by id desc limit 1),
          'true/true', 'the code is consumed by that attempt');
select is(pg_temp.outcome(format('select public.create_payment_attempt(%L, ''facility'', %s, ''gcash'', ''test'')', (select maria_uid from f),
          (select id from public.reservations where ref = 'RSV-STEPUP'))),
          'step_up_required', 'create_payment_attempt: the same code cannot start a second checkout');

/* ---------- community (P9.1, P9.2, P9.4) ---------- */
insert into public.feedback_photos (feedback_id, path) select fb_mine, 'p/' || g || '.jpg' from f, generate_series(1, 5 - (select count(*)::int from public.feedback_photos where feedback_id = (select fb_mine from f))) g;
select is(pg_temp.outcome(format('insert into public.feedback_photos (feedback_id, path) values (%s, ''p/6.jpg'')', (select fb_mine from f))), 'too_many_photos', 'a 6th incident photo is refused');
insert into public.notification_reads (user_id, read_until) values ('00000000-0000-4000-a000-0000000000ad', '2026-01-01T00:00:00+08:00')
  on conflict (user_id) do update set read_until = excluded.read_until;
select pg_temp.act_as((select maria_uid from f));
select is(pg_temp.outcome('insert into public.announcements (title, body, posted_by_name) values (''Fake notice'', ''Residents cannot post this.'', ''x'')'), 'refused', 'a resident cannot insert an announcement');
select is(pg_temp.outcome('select public.mark_notifications_read(null)'), 'ok', 'Maria marks her notifications read');
reset role;
select is((select string_agg((user_id = '00000000-0000-4000-a000-0000000000ad')::text || ':' || (read_until > now() - interval '1 minute')::text, ',' order by user_id = '00000000-0000-4000-a000-0000000000ad')
           from public.notification_reads where user_id in ((select maria_uid from f), '00000000-0000-4000-a000-0000000000ad')),
          'false:true,true:false', 'marking read moves only the caller''s cursor');

/* ---------- unfinished checkouts (D28): only never-paid bookings are removed ---------- */
select is((select count(*)::int from public.unfinished_checkouts(0) u
           left join public.reservations r on u.purpose = 'facility' and r.id = u.target_id
           left join public.equipment_bookings b on u.purpose = 'equipment' and b.id = u.target_id
           where coalesce(r.paid_centavos, 0) > 0 or b.finance not in ('unpaid')), 0, 'unfinished_checkouts lists no paid booking');
select is(public.delete_unfinished_checkout('facility', (select min(id) from public.reservations where paid_centavos > 0)), false, 'a paid reservation is never deleted');
select is(public.delete_unfinished_checkout('equipment', (select min(id) from public.equipment_bookings where finance = 'paid')), false, 'a paid equipment booking is never deleted');
create temp table unfinished as
  select min(r.id) as id from public.reservations r where r.status = 'pending' and r.paid_centavos = 0
    and not exists (select 1 from public.payment_attempts a where a.purpose = 'facility' and a.target_id = r.id and a.status in ('created', 'paid', 'review'));
select is(public.delete_unfinished_checkout('facility', (select id from unfinished)), true, 'an unpaid request with no live checkout is deleted');
select is((select count(*)::int from public.reservations where id = (select id from unfinished)), 0, 'the deleted request is gone');

select * from finish();
rollback;

-- Business functions. Each is SECURITY DEFINER, sets its search_path, checks the
-- caller first, and raises P0001 with a short code that the app maps to copy.

/* ---------- Internal helpers ---------- */

create function public._fail(p_code text) returns void
language plpgsql as $$
begin
  raise exception using errcode = 'P0001', message = p_code;
end $$;

create function public._peso(c bigint) returns text
language sql immutable set search_path = '' as $$
  select '₱' || case when c % 100 = 0 then to_char(c / 100, 'FM999,999,999,990') else to_char(c / 100.0, 'FM999,999,999,990.00') end
$$;

create function public._month_label(p date) returns text
language sql immutable set search_path = '' as $$ select to_char(p, 'FMMonth YYYY') $$;

create function public._actor_name() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select coalesce(nullif(p.display_name, ''), h.first_name || ' ' || h.last_name, 'Resident')
    from public.profiles p left join public.homeowners h on h.id = p.homeowner_id
    where p.id = auth.uid()
  ), 'System')
$$;

create function public._log(p_homeowner bigint, p_type text, p_text text, p_diff jsonb default null) returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_log (homeowner_id, type, text, diff, actor_id, actor_name)
  values (p_homeowner, p_type, p_text, p_diff, auth.uid(), public._actor_name())
$$;

create function public._require_admin() returns void
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_admin() then
    raise exception using errcode = '42501', message = 'forbidden';
  end if;
end $$;

create function public._require_active_resident() returns bigint
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not public.is_active_resident() then
    raise exception using errcode = '42501', message = 'not_active_resident';
  end if;
  return public.auth_homeowner_id();
end $$;

create function public.normalize_ph_mobile(p text) returns text
language sql immutable set search_path = '' as $$
  select case
    when d ~ '^09[0-9]{9}$' then '+63' || substr(d, 2)
    when d ~ '^639[0-9]{9}$' then '+' || d
    when d ~ '^9[0-9]{9}$' then '+63' || d
    else null end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as d) x
$$;

create function public.next_ref(p_prefix text, p_year int default null) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  y int := coalesce(p_year, extract(year from public.manila_today())::int);
  n int;
begin
  insert into public.receipt_counters as rc (prefix, year, last) values (p_prefix, y, 1)
  on conflict (prefix, year) do update set last = rc.last + 1
  returning last into n;
  return p_prefix || '-' || y || '-' || lpad(n::text, 4, '0');
end $$;

create function public.remaining_due(p_homeowner bigint, p_period date) returns bigint
language sql stable security definer set search_path = '' as $$
  select greatest(0, h.monthly_due_centavos - coalesce((
    select sum(p.amount_centavos) from public.payments p
    where p.homeowner_id = h.id and p.period = p_period and p.status = 'paid'
  ), 0))::bigint
  from public.homeowners h where h.id = p_homeowner
$$;

/* ---------- Auth hooks ---------- */

-- New auth user: always role resident. A self-registration carries
-- application metadata and becomes a pending homeowner.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  hid bigint;
begin
  if m ? 'application' then
    if coalesce(m->>'username', '') !~ '^[A-Za-z0-9._]{3,30}$' then perform public._fail('invalid_username'); end if;
    if length(btrim(coalesce(m->>'first_name', ''))) = 0 or length(btrim(coalesce(m->>'last_name', ''))) = 0 then perform public._fail('invalid_name'); end if;
    insert into public.homeowners (first_name, last_name, street, house, email, contact, status, ownership, monthly_due_centavos)
    values (
      btrim(m->>'first_name'), btrim(m->>'last_name'), (m->>'street')::public.street, btrim(m->>'house'),
      new.email, nullif(btrim(coalesce(m->>'contact', '')), ''), 'pending',
      coalesce(nullif(m->>'ownership', '')::public.ownership, 'Owner'),
      (select default_due_centavos from public.app_settings)
    )
    returning id into hid;
    insert into public.profiles (id, role, homeowner_id, username, phone_e164)
    values (new.id, 'resident', hid, m->>'username', public.normalize_ph_mobile(m->>'contact'));
    insert into public.activity_log (homeowner_id, type, text, actor_id, actor_name)
    values (hid, 'created', 'Submitted an account application', new.id, 'Self-registration');
  else
    insert into public.profiles (id, role) values (new.id, 'resident') on conflict (id) do nothing;
  end if;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Confirmed email changes flow back to the homeowner record.
create function public.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.homeowners h set email = new.email
  from public.profiles p
  where p.id = new.id and h.id = p.homeowner_id and h.email is distinct from new.email;
  return new;
end $$;

create trigger on_auth_user_email_changed after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function public.handle_user_email_change();

-- Service role: username / PH mobile / email -> account email.
create function public.resolve_login_email(p_identifier text) returns text
language sql stable security definer set search_path = public, extensions, pg_temp as $$
  select u.email from auth.users u
  left join public.profiles p on p.id = u.id
  where (p.username is not null and p.username = btrim(p_identifier)::citext)
     or (public.normalize_ph_mobile(p_identifier) is not null and p.phone_e164 = public.normalize_ph_mobile(p_identifier))
     or lower(u.email) = lower(btrim(p_identifier))
  order by (p.username = btrim(p_identifier)::citext) desc nulls last
  limit 1
$$;

-- Account standing for the sign-in guard (service role).
create function public.account_state(p_user uuid) returns jsonb
language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'role', p.role,
    'homeowner_id', p.homeowner_id,
    'status', h.status,
    'archived', h.archived_at is not null,
    'email_confirmed', u.email_confirmed_at is not null
  )
  from public.profiles p join auth.users u on u.id = p.id
  left join public.homeowners h on h.id = p.homeowner_id
  where p.id = p_user
$$;

/* ---------- Homeowners (A04–A10, C07) ---------- */

create function public.approve_application(p_homeowner bigint) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h public.homeowners;
  confirmed boolean;
  uid uuid;
begin
  perform public._require_admin();
  select * into h from public.homeowners where id = p_homeowner for update;
  if not found then perform public._fail('not_found'); end if;
  if h.status <> 'pending' or h.archived_at is not null then perform public._fail('not_pending'); end if;
  select p.id, u.email_confirmed_at is not null into uid, confirmed
  from public.profiles p join auth.users u on u.id = p.id where p.homeowner_id = h.id;
  if uid is not null and not confirmed then perform public._fail('email_unconfirmed'); end if;
  update public.homeowners set status = 'active', dues_start = public.current_period() where id = h.id;
  update public.applications set reviewed_by = auth.uid(), reviewed_at = now() where homeowner_id = h.id;
  perform public._log(h.id, 'approved', 'Application verified — account activated');
  return jsonb_build_object('email', h.email, 'first_name', h.first_name, 'dues_start', public.current_period(), 'user_id', uid);
end $$;

create function public.admin_save_homeowner(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.homeowners;
  new_id bigint;
  st public.homeowner_status := coalesce(nullif(p->>'status', ''), 'active')::public.homeowner_status;
  due bigint := (p->>'monthly_due_centavos')::bigint;
  changed text[] := '{}';
begin
  perform public._require_admin();
  if st not in ('active', 'inactive') then perform public._fail('invalid_status'); end if;
  if due is null or due < 0 then perform public._fail('invalid_due'); end if;
  if p_id is null then
    insert into public.homeowners (first_name, last_name, street, house, email, contact, monthly_due_centavos, status, dues_start)
    values (btrim(p->>'first_name'), btrim(p->>'last_name'), (p->>'street')::public.street, btrim(p->>'house'),
            nullif(btrim(coalesce(p->>'email', '')), ''), nullif(btrim(coalesce(p->>'contact', '')), ''), due, st, public.current_period())
    returning id into new_id;
    perform public._log(new_id, 'created', 'Homeowner record created');
    return new_id;
  end if;

  select * into old from public.homeowners where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if old.status = 'pending' then perform public._fail('pending_use_applications'); end if;
  if old.first_name || ' ' || old.last_name <> btrim(p->>'first_name') || ' ' || btrim(p->>'last_name') then changed := changed || 'name'; end if;
  if old.street::text <> p->>'street' or old.house <> btrim(p->>'house') then changed := changed || 'address'; end if;
  if coalesce(old.contact, '') <> coalesce(btrim(p->>'contact'), '') then changed := changed || 'contact'; end if;
  if coalesce(old.email::text, '') <> coalesce(btrim(p->>'email'), '') then changed := changed || 'email'; end if;
  if old.monthly_due_centavos <> due then changed := changed || ('monthly due ' || public._peso(old.monthly_due_centavos) || ' → ' || public._peso(due)); end if;
  if old.status <> st then changed := changed || ('status ' || old.status || ' → ' || st); end if;
  update public.homeowners set
    first_name = btrim(p->>'first_name'), last_name = btrim(p->>'last_name'),
    street = (p->>'street')::public.street, house = btrim(p->>'house'),
    email = nullif(btrim(coalesce(p->>'email', '')), ''), contact = nullif(btrim(coalesce(p->>'contact', '')), ''),
    monthly_due_centavos = due, status = st,
    dues_start = case when old.status = 'inactive' and st = 'active'
                      then greatest(coalesce(old.dues_start, public.current_period()), public.current_period())
                      else old.dues_start end
  where id = p_id;
  update public.profiles set phone_e164 = public.normalize_ph_mobile(p->>'contact') where homeowner_id = p_id;
  perform public._log(p_id, 'profile', case when cardinality(changed) > 0 then 'Updated ' || array_to_string(changed, ', ') else 'Saved without changes' end);
  return p_id;
end $$;

create function public.set_homeowner_status(p_id bigint, p_status public.homeowner_status) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.homeowners;
begin
  perform public._require_admin();
  if p_status not in ('active', 'inactive') then perform public._fail('invalid_status'); end if;
  select * into old from public.homeowners where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if old.status = 'pending' then perform public._fail('pending_use_applications'); end if;
  update public.homeowners set status = p_status,
    dues_start = case when p_status = 'active' and (dues_start is null or dues_start < public.current_period()) then public.current_period() else dues_start end
  where id = p_id;
  perform public._log(p_id, 'status', 'Status set to ' || p_status);
  return (select id from public.profiles where homeowner_id = p_id);
end $$;

create function public.archive_homeowner(p_id bigint, p_archive boolean) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.homeowners;
begin
  perform public._require_admin();
  select * into old from public.homeowners where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if p_archive then
    if old.archived_at is not null then return (select id from public.profiles where homeowner_id = p_id); end if;
    update public.homeowners set archived_at = now(), prev_status = status,
      status = case when status = 'pending' then 'pending' else 'inactive' end
    where id = p_id;
    perform public._log(p_id, 'archived', 'Record archived');
  else
    if old.archived_at is null then return (select id from public.profiles where homeowner_id = p_id); end if;
    update public.homeowners set archived_at = null, status = coalesce(prev_status, status), prev_status = null,
      dues_start = case when coalesce(prev_status, status) = 'active' and dues_start < public.current_period() then public.current_period() else dues_start end
    where id = p_id;
    perform public._log(p_id, 'restored', 'Record restored');
  end if;
  return (select id from public.profiles where homeowner_id = p_id);
end $$;

create function public.save_household(p_homeowner bigint, p_ownership public.ownership, p_emergency jsonb, p_members jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  m jsonb;
begin
  if not public.is_admin() then
    if public._require_active_resident() is distinct from p_homeowner then perform public._fail('forbidden'); end if;
  end if;
  if jsonb_array_length(coalesce(p_members, '[]'::jsonb)) > 12 then perform public._fail('too_many_members'); end if;
  update public.homeowners set ownership = p_ownership,
    emergency_name = nullif(btrim(coalesce(p_emergency->>'name', '')), ''),
    emergency_phone = nullif(btrim(coalesce(p_emergency->>'phone', '')), ''),
    emergency_relation = nullif(btrim(coalesce(p_emergency->>'relation', '')), '')
  where id = p_homeowner;
  if not found then perform public._fail('not_found'); end if;
  delete from public.household_members where homeowner_id = p_homeowner;
  for m in select * from jsonb_array_elements(coalesce(p_members, '[]'::jsonb)) loop
    if length(btrim(coalesce(m->>'name', ''))) > 0 then
      insert into public.household_members (homeowner_id, name, relation)
      values (p_homeowner, btrim(m->>'name'), coalesce(nullif(btrim(m->>'relation'), ''), 'Relative'));
    end if;
  end loop;
  perform public._log(p_homeowner, 'profile', 'Updated household and emergency contact');
end $$;

create function public.update_my_profile(p_first text, p_last text, p_contact text, p_street public.street, p_house text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hid bigint := public._require_active_resident();
  old public.homeowners;
  changed text[] := '{}';
begin
  select * into old from public.homeowners where id = hid for update;
  if old.first_name <> btrim(p_first) or old.last_name <> btrim(p_last) then changed := changed || 'name'; end if;
  if coalesce(old.contact, '') <> coalesce(btrim(p_contact), '') then changed := changed || 'contact number'; end if;
  if old.street <> p_street or old.house <> btrim(p_house) then changed := changed || 'address'; end if;
  if cardinality(changed) = 0 then return; end if;
  update public.homeowners set first_name = btrim(p_first), last_name = btrim(p_last),
    contact = nullif(btrim(coalesce(p_contact, '')), ''), street = p_street, house = btrim(p_house)
  where id = hid;
  update public.profiles set phone_e164 = public.normalize_ph_mobile(p_contact) where id = auth.uid();
  perform public._log(hid, 'profile', 'Updated ' || array_to_string(changed, ', '));
end $$;

create function public.set_my_photo(p_path text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then perform public._fail('forbidden'); end if;
  if p_path is not null and split_part(p_path, '.', 1) <> auth.uid()::text then perform public._fail('forbidden'); end if;
  update public.profiles set photo_path = p_path where id = auth.uid();
end $$;

/* ---------- Dues and payments (A12–A17, C12) ---------- */

create function public.record_admin_payment(p_homeowner bigint, p_period date, p_paid_on date, p_method public.pay_method, p_reference text, p_notes text)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  h public.homeowners;
  remaining bigint;
  receipt text;
  pid bigint;
  paid_ts timestamptz;
begin
  perform public._require_admin();
  if p_method not in ('gcash', 'maya') then perform public._fail('invalid_method'); end if;
  if length(btrim(coalesce(p_reference, ''))) < 4 then perform public._fail('reference_required'); end if;
  if p_paid_on > public.manila_today() then perform public._fail('future_date'); end if;
  select * into h from public.homeowners where id = p_homeowner for update;
  if not found then perform public._fail('not_found'); end if;
  if h.dues_start is null or p_period < h.dues_start or p_period > public.current_period() or extract(day from p_period) <> 1 then
    perform public._fail('invalid_period');
  end if;
  remaining := public.remaining_due(h.id, p_period);
  if remaining <= 0 then perform public._fail('already_settled'); end if;
  receipt := public.next_ref('ADM', extract(year from p_paid_on)::int);
  paid_ts := case when p_paid_on = public.manila_today() then now() else public.manila_ts(p_paid_on, 12) end;
  insert into public.payments (homeowner_id, period, amount_centavos, method, source, status, paid_at, receipt_no, reference, notes, collector_id, collector_name)
  values (h.id, p_period, remaining, p_method, 'admin', 'paid', paid_ts, receipt, btrim(p_reference), nullif(btrim(coalesce(p_notes, '')), ''), auth.uid(), public._actor_name())
  returning id into pid;
  perform public._log(h.id, 'payment_recorded',
    'Recorded ' || public._peso(remaining) || ' for ' || public._month_label(p_period) || ' (' || case p_method when 'gcash' then 'GCash' else 'Maya' end || ')');
  return jsonb_build_object('id', pid, 'receipt', receipt, 'amount_centavos', remaining);
end $$;

create function public.edit_payment(p_id bigint, p_period date, p_paid_on date, p_amount_centavos bigint, p_method public.pay_method, p_reference text, p_notes text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.payments;
  changed text[] := '{}';
begin
  perform public._require_admin();
  select * into old from public.payments where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if old.source = 'paymongo' then perform public._fail('locked_paymongo'); end if;
  if old.archived_at is not null then perform public._fail('archived'); end if;
  if p_amount_centavos is null or p_amount_centavos < 1 or p_amount_centavos > 10000000 then perform public._fail('invalid_amount'); end if;
  if p_paid_on > public.manila_today() then perform public._fail('future_date'); end if;
  if extract(day from p_period) <> 1 then perform public._fail('invalid_period'); end if;
  if old.period <> p_period then changed := changed || ('period ' || public._month_label(old.period) || ' → ' || public._month_label(p_period)); end if;
  if old.amount_centavos <> p_amount_centavos then changed := changed || ('amount ' || public._peso(old.amount_centavos) || ' → ' || public._peso(p_amount_centavos)); end if;
  if old.method <> p_method then changed := changed || ('method ' || old.method || ' → ' || p_method); end if;
  if (old.paid_at at time zone 'Asia/Manila')::date <> p_paid_on then changed := changed || 'payment date'; end if;
  if coalesce(old.reference, '') <> coalesce(btrim(p_reference), '') then changed := changed || 'reference'; end if;
  if coalesce(old.notes, '') <> coalesce(btrim(p_notes), '') then changed := changed || 'notes'; end if;
  update public.payments set period = p_period, amount_centavos = p_amount_centavos, method = p_method,
    paid_at = case when (old.paid_at at time zone 'Asia/Manila')::date = p_paid_on then old.paid_at else public.manila_ts(p_paid_on, 12) end,
    reference = nullif(btrim(coalesce(p_reference, '')), ''), notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_id;
  perform public._log(old.homeowner_id, 'payment_edited',
    'Edited receipt ' || old.receipt_no || case when cardinality(changed) > 0 then ': ' || array_to_string(changed, ', ') else ' (no changes)' end,
    jsonb_build_object('before', to_jsonb(old)));
end $$;

create function public.set_payment_archived(p_id bigint, p_archived boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.payments;
begin
  perform public._require_admin();
  select * into old from public.payments where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  update public.payments set archived_at = case when p_archived then coalesce(archived_at, now()) else null end where id = p_id;
  perform public._log(old.homeowner_id, case when p_archived then 'archived' else 'restored' end,
    (case when p_archived then 'Archived' else 'Restored' end) || ' receipt ' || coalesce(old.receipt_no, '(unconfirmed checkout)'));
end $$;

create function public.set_my_receipt_archived(p_id bigint, p_archived boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hid bigint := public._require_active_resident();
begin
  update public.payments set resident_archived_at = case when p_archived then coalesce(resident_archived_at, now()) else null end
  where id = p_id and homeowner_id = hid;
  if not found then perform public._fail('not_found'); end if;
end $$;

create function public.set_monthly_dues(p_changes jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c jsonb;
  old bigint;
  n int := 0;
begin
  perform public._require_admin();
  for c in select * from jsonb_array_elements(p_changes) loop
    if (c->>'centavos')::bigint is null or (c->>'centavos')::bigint < 0 or (c->>'centavos')::bigint > 10000000 then
      perform public._fail('invalid_due');
    end if;
    select monthly_due_centavos into old from public.homeowners where id = (c->>'id')::bigint for update;
    if not found then perform public._fail('not_found'); end if;
    if old = (c->>'centavos')::bigint then continue; end if;
    update public.homeowners set monthly_due_centavos = (c->>'centavos')::bigint where id = (c->>'id')::bigint;
    perform public._log((c->>'id')::bigint, 'rate', 'Monthly due changed ' || public._peso(old) || ' → ' || public._peso((c->>'centavos')::bigint));
    n := n + 1;
  end loop;
  return n;
end $$;

create function public.log_reminder(p_homeowner bigint, p_text text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  perform public._log(p_homeowner, 'reminder', p_text);
end $$;

create function public.log_password_reset(p_homeowner bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  perform public._log(p_homeowner, 'password_reset', 'Portal password reset to a temporary password');
end $$;

create function public.log_id_view(p_homeowner bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  perform public._log(p_homeowner, 'id_viewed', 'Viewed the uploaded ID');
end $$;

/* ---------- Facilities (C14–C16, A18) ---------- */

create function public.reservation_price(p_start int, p_end int) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum((select r.rate_centavos from public.facility_rates r where r.from_hour <= h order by r.from_hour desc limit 1)), 0)::bigint
  from generate_series(p_start, p_end - 1) h
$$;

create function public.create_reservation(p_facility text, p_date date, p_start int, p_end int, p_purpose text, p_method public.pay_method)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hid bigint := public._require_active_resident();
  f public.facilities;
  rid bigint;
  total bigint;
  v_ref text;
  v_slot tstzrange;
begin
  select * into f from public.facilities where id = p_facility and active;
  if not found then perform public._fail('invalid_facility'); end if;
  if p_start < 6 or p_end > 22 or p_start >= p_end then perform public._fail('invalid_hours'); end if;
  if p_method not in ('gcash', 'maya') then perform public._fail('invalid_method'); end if;
  if p_date < public.manila_today() or (p_date = public.manila_today() and p_start <= extract(hour from now() at time zone 'Asia/Manila')) then
    perform public._fail('past_slot');
  end if;
  if p_date > public.manila_today() + 180 then perform public._fail('too_far'); end if;
  v_slot := tstzrange(public.manila_ts(p_date, p_start), public.manila_ts(p_date, p_end), '[)');
  if exists (select 1 from public.reservations r where r.venue = f.venue and r.holds_slot and r.slot && v_slot) then
    perform public._fail('slot_taken');
  end if;
  total := public.reservation_price(p_start, p_end);
  insert into public.reservations (ref, homeowner_id, resident_name_snapshot, facility_id, venue, slot, total_centavos, method, status, purpose)
  select 'RSV-' || lpad((1000 + nextval('public.reservation_ref_seq'))::text, 4, '0'),
         hid, h.first_name || ' ' || h.last_name, f.id, f.venue, v_slot, total, p_method, 'pending',
         coalesce(nullif(btrim(coalesce(p_purpose, '')), ''), 'Private use')
  from public.homeowners h where h.id = hid
  returning id, reservations.ref into rid, v_ref;
  return jsonb_build_object('id', rid, 'ref', v_ref, 'total_centavos', total);
end $$;

create function public.approve_reservation(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  begin
    update public.reservations set status = 'approved', review = null where id = p_id and status <> 'rejected';
    if not found then perform public._fail('not_found'); end if;
  exception when exclusion_violation then
    perform public._fail('slot_taken');
  end;
end $$;

create function public.reject_reservation(p_id bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  update public.reservations set status = 'rejected', review = null where id = p_id;
  if not found then perform public._fail('not_found'); end if;
end $$;

create function public.set_reservation_archived(p_id bigint, p_archived boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  update public.reservations set archived_at = case when p_archived then coalesce(archived_at, now()) else null end where id = p_id;
  if not found then perform public._fail('not_found'); end if;
end $$;

-- Anonymous occupancy so residents see busy hours without other residents' details.
create function public.get_occupancy(p_from date, p_to date)
returns table (id bigint, facility_id text, slot_date date, start_hour int, end_hour int, status public.reservation_status, paid boolean, review text)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (public.is_admin() or public.is_active_resident()) then perform public._fail('forbidden'); end if;
  return query
  select r.id, r.facility_id, (lower(r.slot) at time zone 'Asia/Manila')::date,
         extract(hour from lower(r.slot) at time zone 'Asia/Manila')::int,
         extract(hour from upper(r.slot) at time zone 'Asia/Manila')::int
           + case when (upper(r.slot) at time zone 'Asia/Manila')::date > (lower(r.slot) at time zone 'Asia/Manila')::date then 24 else 0 end,
         r.status, r.paid_centavos > 0, r.review
  from public.reservations r
  where r.holds_slot and lower(r.slot) < public.manila_ts(p_to + 1, 0) and upper(r.slot) > public.manila_ts(p_from, 0);
end $$;

/* ---------- Equipment (C17–C19, A19–A20) ---------- */

create function public.eq_committed(p_eq bigint, p_from date, p_to date, p_exclude bigint default null) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(max(q), 0)::int from (
    select d::date as day, sum(i.qty) as q
    from generate_series(p_from, p_to, interval '1 day') d
    join public.equipment_bookings b
      on b.state in ('pending_payment', 'confirmed', 'checked_out', 'payment_review', 'cancel_requested')
     and (p_exclude is null or b.id <> p_exclude)
     and d::date >= b.start_date
     and d::date <= case when b.state = 'checked_out' and b.end_date < public.manila_today() then 'infinity'::date else b.end_date end
    join public.equipment_booking_items i on i.booking_id = b.id and i.equipment_id = p_eq
    group by d
  ) t
$$;

create function public.eq_peak_committed(p_eq bigint) returns int
language sql stable security definer set search_path = public, pg_temp as $$
  select public.eq_committed(p_eq, public.manila_today(), greatest(public.manila_today(), coalesce((
    select max(b.end_date) from public.equipment_bookings b
    where b.state in ('pending_payment', 'confirmed', 'checked_out', 'payment_review', 'cancel_requested')
  ), public.manila_today())))
$$;

create function public.book_equipment(p_items jsonb, p_start date, p_end date) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hid bigint := public._require_active_resident();
  it jsonb;
  e public.equipment;
  q int;
  total bigint := 0;
  days int := p_end - p_start + 1;
  bid bigint;
  ref text;
  ids bigint[];
begin
  if p_start < public.manila_today() then perform public._fail('past_date'); end if;
  if p_end < p_start then perform public._fail('invalid_range'); end if;
  if days > 14 then perform public._fail('too_long'); end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then perform public._fail('empty_cart'); end if;
  select array_agg((x->>'id')::bigint order by (x->>'id')::bigint) into ids from jsonb_array_elements(p_items) x;
  -- Serialize bookings that touch the same items.
  perform 1 from public.equipment where id = any(ids) order by id for update;
  for it in select * from jsonb_array_elements(p_items) loop
    q := (it->>'qty')::int;
    select * into e from public.equipment where id = (it->>'id')::bigint;
    if not found or not e.enabled or e.rate_centavos is null then perform public._fail('item_unavailable'); end if;
    if q is null or q < 1 then perform public._fail('invalid_qty'); end if;
    if e.stock - public.eq_committed(e.id, p_start, p_end) < q then perform public._fail('not_enough_stock'); end if;
    total := total + q * e.rate_centavos * days;
  end loop;
  ref := public.next_ref('EQ', extract(year from public.manila_today())::int);
  insert into public.equipment_bookings (ref, homeowner_id, start_date, end_date, total_centavos, state, finance)
  values (ref, hid, p_start, p_end, total,
          case when total = 0 then 'confirmed' else 'pending_payment' end::public.eq_state,
          case when total = 0 then 'free' else 'unpaid' end::public.eq_finance)
  returning id into bid;
  insert into public.equipment_booking_items (booking_id, equipment_id, name_snapshot, qty, rate_centavos_snapshot)
  select bid, e2.id, e2.name, (x->>'qty')::int, e2.rate_centavos
  from jsonb_array_elements(p_items) x join public.equipment e2 on e2.id = (x->>'id')::bigint;
  return jsonb_build_object('id', bid, 'ref', ref, 'total_centavos', total, 'free', total = 0);
end $$;

create function public.equipment_transition(p_id bigint, p_action text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  b public.equipment_bookings;
  admin boolean := public.is_admin();
  ok boolean;
begin
  select * into b from public.equipment_bookings where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if not admin and (p_action <> 'resident_cancel' or b.homeowner_id is distinct from public._require_active_resident()) then
    perform public._fail('forbidden');
  end if;
  case p_action
    when 'pickup' then
      if b.state <> 'confirmed' then perform public._fail('invalid_state'); end if;
      if public.manila_today() < b.start_date or public.manila_today() > b.end_date then perform public._fail('outside_dates'); end if;
      update public.equipment_bookings set state = 'checked_out', picked_up_at = now() where id = p_id;
    when 'return' then
      if b.state <> 'checked_out' then perform public._fail('invalid_state'); end if;
      update public.equipment_bookings set state = 'returned', returned_at = now() where id = p_id;
    when 'cancel' then
      if b.state not in ('pending_payment', 'confirmed', 'cancel_requested', 'payment_review') then perform public._fail('invalid_state'); end if;
      update public.equipment_bookings set state = 'cancelled',
        finance = case when finance = 'paid' then 'refund_due' else finance end
      where id = p_id;
    when 'resident_cancel' then
      if b.state not in ('pending_payment', 'confirmed') then perform public._fail('invalid_state'); end if;
      update public.equipment_bookings set state = case when finance = 'paid' then 'cancel_requested' else 'cancelled' end::public.eq_state
      where id = p_id;
    when 'review' then
      if b.state <> 'payment_review' then perform public._fail('invalid_state'); end if;
      perform 1 from public.equipment e
      where e.id in (select equipment_id from public.equipment_booking_items where booking_id = p_id) order by e.id for update;
      select bool_and(e.stock - public.eq_committed(e.id, b.start_date, b.end_date, b.id) >= i.qty) into ok
      from public.equipment_booking_items i join public.equipment e on e.id = i.equipment_id where i.booking_id = p_id;
      if ok then
        update public.equipment_bookings set state = 'confirmed' where id = p_id;
      else
        update public.equipment_bookings set state = 'cancelled', finance = 'refund_due' where id = p_id;
      end if;
    else
      perform public._fail('invalid_action');
  end case;
  select * into b from public.equipment_bookings where id = p_id;
  return jsonb_build_object('state', b.state, 'finance', b.finance);
end $$;

-- Service role: record a provider-confirmed refund total.
create function public.record_equipment_refund(p_id bigint, p_refunded_centavos bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  b public.equipment_bookings;
begin
  select * into b from public.equipment_bookings where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if p_refunded_centavos <= b.refunded_centavos then return; end if;
  update public.equipment_bookings set refunded_centavos = least(p_refunded_centavos, total_centavos),
    finance = case when p_refunded_centavos >= total_centavos then 'refunded' else 'partially_refunded' end
  where id = p_id;
end $$;

create function public.set_equipment(p_id bigint, p_name text, p_category text, p_stock int, p_rate_centavos bigint, p_notes text, p_enabled boolean)
returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  eid bigint;
  peak int;
  en boolean := coalesce(p_enabled, false);
begin
  perform public._require_admin();
  if length(btrim(coalesce(p_name, ''))) < 2 then perform public._fail('invalid_name'); end if;
  if p_stock is null or p_stock < 0 then perform public._fail('invalid_stock'); end if;
  if p_rate_centavos is not null and p_rate_centavos < 0 then perform public._fail('invalid_rate'); end if;
  if en and (p_stock <= 0 or p_rate_centavos is null) then
    perform public._fail(case when p_rate_centavos is null then 'rate_required' else 'stock_required' end);
  end if;
  if p_id is null then
    insert into public.equipment (name, category, stock, rate_centavos, enabled, notes)
    values (btrim(p_name), coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'General'), p_stock, p_rate_centavos, false, btrim(coalesce(p_notes, '')))
    returning id into eid;
    return eid;
  end if;
  perform 1 from public.equipment where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  peak := public.eq_peak_committed(p_id);
  if p_stock < peak then perform public._fail('stock_below_peak'); end if;
  update public.equipment set name = btrim(p_name), category = coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'General'),
    stock = p_stock, rate_centavos = p_rate_centavos, notes = btrim(coalesce(p_notes, '')),
    enabled = en and p_stock > 0 and p_rate_centavos is not null
  where id = p_id;
  return p_id;
end $$;

-- Anonymous holds so residents see availability without other residents' details.
create function public.get_equipment_commitments()
returns table (id bigint, start_date date, end_date date, state public.eq_state, items jsonb)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not (public.is_admin() or public.is_active_resident()) then perform public._fail('forbidden'); end if;
  return query
  select b.id, b.start_date, b.end_date, b.state,
         coalesce((select jsonb_agg(jsonb_build_object('equipment_id', i.equipment_id, 'qty', i.qty)) from public.equipment_booking_items i where i.booking_id = b.id), '[]'::jsonb)
  from public.equipment_bookings b
  where b.state in ('pending_payment', 'confirmed', 'checked_out', 'payment_review', 'cancel_requested')
    and (b.end_date >= public.manila_today() - 30 or b.state = 'checked_out');
end $$;

/* ---------- Community (A21–A22, C09, C20–C22) ---------- */

create function public.post_announcement(p_title text, p_body text) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  aid bigint;
begin
  perform public._require_admin();
  insert into public.announcements (title, body, posted_by, posted_by_name)
  values (btrim(p_title), btrim(p_body), auth.uid(), public._actor_name())
  returning id into aid;
  return aid;
end $$;

create function public.set_announcement_archived(p_id bigint, p_archived boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  update public.announcements set archived_at = case when p_archived then coalesce(archived_at, now()) else null end where id = p_id;
  if not found then perform public._fail('not_found'); end if;
end $$;

create function public.submit_feedback(p_type public.feedback_type, p_subject text, p_message text, p_category text, p_location text, p_incident_date date, p_urgency public.urgency)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hid bigint := public._require_active_resident();
  fid bigint;
  ref text;
begin
  if p_type = 'incident' then
    if p_incident_date is null or p_incident_date > public.manila_today() then perform public._fail('invalid_incident_date'); end if;
    if length(btrim(coalesce(p_location, ''))) < 3 then perform public._fail('location_required'); end if;
    if length(btrim(coalesce(p_category, ''))) = 0 or p_urgency is null then perform public._fail('incident_fields_required'); end if;
    ref := public.next_ref('IR', extract(year from public.manila_today())::int);
  end if;
  insert into public.feedback (homeowner_id, type, subject, message, ref, category, location, incident_date, urgency)
  values (hid, p_type, btrim(p_subject), btrim(p_message), ref,
          case when p_type = 'incident' then btrim(p_category) end,
          case when p_type = 'incident' then btrim(p_location) end,
          case when p_type = 'incident' then p_incident_date end,
          case when p_type = 'incident' then p_urgency end)
  returning id into fid;
  return jsonb_build_object('id', fid, 'ref', ref);
end $$;

create function public.admin_update_feedback(p_id bigint, p_status public.feedback_status, p_reply text) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.feedback;
  reply_changed boolean;
begin
  perform public._require_admin();
  select * into old from public.feedback where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if length(coalesce(p_reply, '')) > 5000 then perform public._fail('reply_too_long'); end if;
  reply_changed := coalesce(old.reply, '') <> coalesce(btrim(p_reply), '') and length(btrim(coalesce(p_reply, ''))) > 0;
  update public.feedback set status = p_status,
    reply = nullif(btrim(coalesce(p_reply, '')), ''),
    replied_at = case when reply_changed then now() else replied_at end,
    replied_by = case when reply_changed then auth.uid() else replied_by end
  where id = p_id;
  return jsonb_build_object('reply_changed', reply_changed, 'homeowner_id', old.homeowner_id, 'subject', old.subject);
end $$;

create function public.set_feedback_archived(p_id bigint, p_archived boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform public._require_admin();
  update public.feedback set archived_at = case when p_archived then coalesce(archived_at, now()) else null end where id = p_id;
  if not found then perform public._fail('not_found'); end if;
end $$;

create function public.set_my_feedback_archived(p_id bigint, p_archived boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hid bigint := public._require_active_resident();
begin
  update public.feedback set resident_archived_at = case when p_archived then coalesce(resident_archived_at, now()) else null end
  where id = p_id and homeowner_id = hid;
  if not found then perform public._fail('not_found'); end if;
end $$;

-- p_until: newest notification the user saw (some feed items carry a scheduled time
-- later today); capped at one day ahead.
create function public.mark_notifications_read(p_until timestamptz default null) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  t timestamptz := least(greatest(now(), coalesce(p_until, now())), now() + interval '1 day');
begin
  if auth.uid() is null then perform public._fail('forbidden'); end if;
  insert into public.notification_reads (user_id, read_until) values (auth.uid(), t)
  on conflict (user_id) do update set read_until = greatest(public.notification_reads.read_until, excluded.read_until);
  return t;
end $$;

/* ---------- Payments: attempts and settlement (service role) ---------- */

-- Persist the attempt before any provider call. The amount always comes from the DB.
create function public.create_payment_attempt(p_user uuid, p_purpose public.attempt_purpose, p_target bigint, p_method public.pay_method, p_mode public.pay_mode)
returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  prof public.profiles;
  h public.homeowners;
  amount bigint;
  label text;
  aid bigint;
  ch public.payment_challenges;
  r public.reservations;
  b public.equipment_bookings;
begin
  select * into prof from public.profiles where id = p_user;
  select * into h from public.homeowners where id = prof.homeowner_id for update;
  if prof.role <> 'resident' or h.id is null or h.status <> 'active' or h.archived_at is not null then perform public._fail('not_active_resident'); end if;
  if p_method not in ('gcash', 'maya') then perform public._fail('invalid_method'); end if;

  if p_purpose = 'dues' then
    if not exists (select 1 from public.homeowners x where x.id = h.id and x.dues_start <= make_date(p_target::int / 100, p_target::int % 100, 1)) then
      perform public._fail('invalid_period');
    end if;
    if make_date(p_target::int / 100, p_target::int % 100, 1) > public.current_period() then perform public._fail('invalid_period'); end if;
    amount := public.remaining_due(h.id, make_date(p_target::int / 100, p_target::int % 100, 1));
    label := 'Monthly dues — ' || public._month_label(make_date(p_target::int / 100, p_target::int % 100, 1));
  elsif p_purpose = 'facility' then
    select * into r from public.reservations where id = p_target and homeowner_id = h.id for update;
    if not found or r.status = 'rejected' or r.paid_centavos > 0 then perform public._fail('not_payable'); end if;
    if lower(r.slot) <= now() then perform public._fail('past_slot'); end if;
    amount := r.total_centavos;
    label := (select f.name from public.facilities f where f.id = r.facility_id) || ' — ' ||
             to_char(lower(r.slot) at time zone 'Asia/Manila', 'Mon FMDD, YYYY HH24:MI') || '–' || to_char(upper(r.slot) at time zone 'Asia/Manila', 'HH24:MI');
    update public.reservations set method = p_method where id = r.id;
  else
    select * into b from public.equipment_bookings where id = p_target and homeowner_id = h.id for update;
    if not found or b.state <> 'pending_payment' or b.finance <> 'unpaid' then perform public._fail('not_payable'); end if;
    amount := b.total_centavos;
    label := 'Equipment ' || b.ref || ' (' || b.days || ' day' || case when b.days = 1 then '' else 's' end || ')';
  end if;
  if amount <= 0 then perform public._fail('nothing_due'); end if;

  -- Step-up: one verified, unconsumed code (10 minutes) per checkout.
  select * into ch from public.payment_challenges
  where user_id = p_user and verified_at is not null and consumed_at is null and verified_at > now() - interval '10 minutes'
  order by verified_at desc limit 1 for update;
  if not found then perform public._fail('step_up_required'); end if;

  insert into public.payment_attempts (purpose, target_id, homeowner_id, amount_centavos, method, mode, created_by)
  values (p_purpose, p_target, h.id, amount, p_method, p_mode, p_user)
  returning id into aid;
  update public.payment_challenges set consumed_at = now(), attempt_id = aid where id = ch.id;
  return jsonb_build_object('id', aid, 'amount_centavos', amount, 'label', label, 'email', h.email, 'name', h.first_name || ' ' || h.last_name);
end $$;

create function public.settle_payment_attempt(p_attempt bigint, p_provider jsonb) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  a public.payment_attempts;
  receipt text;
  remaining bigint;
  per date;
  pid bigint;
  paid_ts timestamptz := coalesce((p_provider->>'paid_at')::timestamptz, now());
  pm public.pay_method;
  b public.equipment_bookings;
  ok boolean;
  outcome text;
begin
  select * into a from public.payment_attempts where id = p_attempt for update;
  if not found then perform public._fail('not_found'); end if;
  if a.status = 'paid' then return jsonb_build_object('outcome', 'already_settled'); end if;
  if a.status = 'review' then return jsonb_build_object('outcome', 'in_review'); end if;
  pm := coalesce(nullif(p_provider->>'method', ''), a.method::text)::public.pay_method;
  receipt := 'PM-' || upper(right(coalesce(a.checkout_id, p_provider->>'checkout_id'), 8));

  if a.purpose = 'dues' then
    per := make_date(a.target_id::int / 100, a.target_id::int % 100, 1);
    perform 1 from public.homeowners where id = a.homeowner_id for update;
    remaining := public.remaining_due(a.homeowner_id, per);
    if remaining <= 0 then
      update public.payment_attempts set status = 'review', review_reason = 'already_paid', settled_at = now(),
        provider_payment_id = p_provider->>'payment_id' where id = a.id;
      return jsonb_build_object('outcome', 'review', 'reason', 'already_paid');
    end if;
    insert into public.payments (homeowner_id, period, amount_centavos, method, source, status, paid_at, receipt_no, reference, attempt_id, mode, notes)
    values (a.homeowner_id, per, least(a.amount_centavos, remaining), pm, 'paymongo', 'paid', paid_ts, receipt,
            coalesce(a.checkout_id, p_provider->>'checkout_id'), a.id, a.mode,
            case when a.amount_centavos > remaining then 'Overpaid by ' || public._peso(a.amount_centavos - remaining) || ' — refund due' end)
    returning id into pid;
    outcome := 'paid';
  elsif a.purpose = 'facility' then
    begin
      update public.reservations set paid_centavos = total_centavos, paid_at = paid_ts, method = pm, receipt_no = receipt,
        mode = a.mode, status = 'approved', review = null
      where id = a.target_id and status <> 'rejected';
      outcome := case when found then 'approved' else 'rejected_paid' end;
    exception when exclusion_violation then
      update public.reservations set paid_centavos = total_centavos, paid_at = paid_ts, method = pm, receipt_no = receipt,
        mode = a.mode, review = 'conflict'
      where id = a.target_id;
      outcome := 'conflict';
    end;
    if outcome = 'rejected_paid' then
      update public.reservations set paid_centavos = total_centavos, paid_at = paid_ts, method = pm, receipt_no = receipt, mode = a.mode
      where id = a.target_id;
    end if;
  else
    select * into b from public.equipment_bookings where id = a.target_id for update;
    perform 1 from public.equipment e
    where e.id in (select equipment_id from public.equipment_booking_items where booking_id = b.id) order by e.id for update;
    select bool_and(e.stock - public.eq_committed(e.id, b.start_date, b.end_date, b.id) >= i.qty) into ok
    from public.equipment_booking_items i join public.equipment e on e.id = i.equipment_id where i.booking_id = b.id;
    update public.equipment_bookings set finance = 'paid', paid_at = paid_ts, mode = a.mode,
      checkout_ref = coalesce(a.checkout_id, p_provider->>'checkout_id'),
      state = case when b.state = 'pending_payment' and ok then 'confirmed'
                   when b.state = 'pending_payment' then 'payment_review'
                   when b.state = 'cancelled' then 'payment_review'
                   else b.state end
    where id = b.id;
    outcome := case when b.state = 'pending_payment' and ok then 'confirmed' else 'payment_review' end;
  end if;

  update public.payment_attempts set status = 'paid', settled_at = now(), method = pm,
    provider_payment_id = p_provider->>'payment_id',
    checkout_id = coalesce(checkout_id, p_provider->>'checkout_id')
  where id = a.id;
  return jsonb_build_object('outcome', outcome, 'receipt', receipt, 'payment_id', pid, 'purpose', a.purpose, 'target_id', a.target_id);
end $$;

create function public.mark_attempt(p_attempt bigint, p_status public.attempt_status, p_reason text default null) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.payment_attempts set status = p_status, review_reason = coalesce(p_reason, review_reason), last_checked_at = now()
  where id = p_attempt and status in ('created', 'expired', 'failed');
end $$;

-- Release equipment holds whose checkout never completed.
create function public.expire_stale_attempts(p_minutes int default 60) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  n_attempts int;
  n_bookings int;
begin
  update public.payment_attempts set status = 'expired', last_checked_at = now()
  where status = 'created' and created_at < now() - make_interval(mins => p_minutes);
  get diagnostics n_attempts = row_count;
  update public.equipment_bookings b set state = 'cancelled'
  where b.state = 'pending_payment' and b.finance = 'unpaid'
    and b.created_at < now() - make_interval(mins => p_minutes)
    and not exists (select 1 from public.payment_attempts a where a.purpose = 'equipment' and a.target_id = b.id and a.status in ('created', 'paid', 'review'));
  get diagnostics n_bookings = row_count;
  return jsonb_build_object('attempts_expired', n_attempts, 'bookings_released', n_bookings);
end $$;

/* ---------- Standing (reminders, receipts) ---------- */

-- Open months for a household: admin, the household itself, or the service role.
create function public.open_bills(p_homeowner bigint)
returns table (period date, due_centavos bigint, paid_centavos bigint, remaining_centavos bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_admin() and public.auth_homeowner_id() is distinct from p_homeowner then
    perform public._fail('forbidden');
  end if;
  return query
  select p::date, h.monthly_due_centavos,
         coalesce(v.paid_centavos, 0)::bigint,
         greatest(0, h.monthly_due_centavos - coalesce(v.paid_centavos, 0))::bigint
  from public.homeowners h
  cross join generate_series(h.dues_start, public.current_period(), interval '1 month') p
  left join public.v_period_paid v on v.homeowner_id = h.id and v.period = p::date
  where h.id = p_homeowner and h.dues_start is not null and h.status <> 'pending'
    and h.monthly_due_centavos - coalesce(v.paid_centavos, 0) > 0
  order by 1;
end $$;

/* ---------- Grants ---------- */

revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on all functions in schema public to service_role;

grant execute on function
  public.auth_role(), public.auth_homeowner_id(), public.is_admin(), public.is_active_resident(),
  public.manila_today(), public.current_period(), public.manila_ts(date, int),
  public.approve_application(bigint), public.admin_save_homeowner(bigint, jsonb),
  public.set_homeowner_status(bigint, public.homeowner_status), public.archive_homeowner(bigint, boolean),
  public.save_household(bigint, public.ownership, jsonb, jsonb), public.update_my_profile(text, text, text, public.street, text),
  public.set_my_photo(text),
  public.record_admin_payment(bigint, date, date, public.pay_method, text, text),
  public.edit_payment(bigint, date, date, bigint, public.pay_method, text, text),
  public.set_payment_archived(bigint, boolean), public.set_my_receipt_archived(bigint, boolean),
  public.set_monthly_dues(jsonb), public.log_reminder(bigint, text), public.log_password_reset(bigint), public.log_id_view(bigint),
  public.reservation_price(int, int),
  public.create_reservation(text, date, int, int, text, public.pay_method),
  public.approve_reservation(bigint), public.reject_reservation(bigint), public.set_reservation_archived(bigint, boolean),
  public.get_occupancy(date, date),
  public.eq_peak_committed(bigint),
  public.book_equipment(jsonb, date, date), public.equipment_transition(bigint, text),
  public.set_equipment(bigint, text, text, int, bigint, text, boolean), public.get_equipment_commitments(),
  public.post_announcement(text, text), public.set_announcement_archived(bigint, boolean),
  public.submit_feedback(public.feedback_type, text, text, text, text, date, public.urgency),
  public.admin_update_feedback(bigint, public.feedback_status, text), public.set_feedback_archived(bigint, boolean),
  public.set_my_feedback_archived(bigint, boolean), public.mark_notifications_read(timestamptz), public.open_bills(bigint)
to authenticated;

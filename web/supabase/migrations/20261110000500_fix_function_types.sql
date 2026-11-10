-- Fixes found by `supabase db lint` (plpgsql_check):
--   * `text[] || 'literal'` parses the literal as an array ("malformed array literal") → array_append
--   * CASE branches made only of string literals are text, not the enum column type → explicit casts

create or replace function public.admin_save_homeowner(p_id bigint, p jsonb) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.homeowners;
  new_id bigint;
  st public.homeowner_status := coalesce(nullif(p->>'status', ''), 'active')::public.homeowner_status;
  due bigint := (p->>'monthly_due_centavos')::bigint;
  changed text[] := array[]::text[];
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
  if old.first_name || ' ' || old.last_name <> btrim(p->>'first_name') || ' ' || btrim(p->>'last_name') then changed := array_append(changed, 'name'); end if;
  if old.street::text <> p->>'street' or old.house <> btrim(p->>'house') then changed := array_append(changed, 'address'); end if;
  if coalesce(old.contact, '') <> coalesce(btrim(p->>'contact'), '') then changed := array_append(changed, 'contact'); end if;
  if coalesce(old.email::text, '') <> coalesce(btrim(p->>'email'), '') then changed := array_append(changed, 'email'); end if;
  if old.monthly_due_centavos <> due then changed := array_append(changed, 'monthly due ' || public._peso(old.monthly_due_centavos) || ' → ' || public._peso(due)); end if;
  if old.status <> st then changed := array_append(changed, 'status ' || old.status::text || ' → ' || st::text); end if;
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

create or replace function public.archive_homeowner(p_id bigint, p_archive boolean) returns uuid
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
      status = case when status = 'pending' then 'pending' else 'inactive' end::public.homeowner_status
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

create or replace function public.update_my_profile(p_first text, p_last text, p_contact text, p_street public.street, p_house text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  hid bigint := public._require_active_resident();
  old public.homeowners;
  changed text[] := array[]::text[];
begin
  select * into old from public.homeowners where id = hid for update;
  if old.first_name <> btrim(p_first) or old.last_name <> btrim(p_last) then changed := array_append(changed, 'name'); end if;
  if coalesce(old.contact, '') <> coalesce(btrim(p_contact), '') then changed := array_append(changed, 'contact number'); end if;
  if old.street <> p_street or old.house <> btrim(p_house) then changed := array_append(changed, 'address'); end if;
  if cardinality(changed) = 0 then return; end if;
  update public.homeowners set first_name = btrim(p_first), last_name = btrim(p_last),
    contact = nullif(btrim(coalesce(p_contact, '')), ''), street = p_street, house = btrim(p_house)
  where id = hid;
  update public.profiles set phone_e164 = public.normalize_ph_mobile(p_contact) where id = auth.uid();
  perform public._log(hid, 'profile', 'Updated ' || array_to_string(changed, ', '));
end $$;

create or replace function public.edit_payment(p_id bigint, p_period date, p_paid_on date, p_amount_centavos bigint, p_method public.pay_method, p_reference text, p_notes text)
returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.payments;
  changed text[] := array[]::text[];
begin
  perform public._require_admin();
  select * into old from public.payments where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if old.source = 'paymongo' then perform public._fail('locked_paymongo'); end if;
  if old.archived_at is not null then perform public._fail('archived'); end if;
  if p_amount_centavos is null or p_amount_centavos < 1 or p_amount_centavos > 10000000 then perform public._fail('invalid_amount'); end if;
  if p_paid_on > public.manila_today() then perform public._fail('future_date'); end if;
  if extract(day from p_period) <> 1 then perform public._fail('invalid_period'); end if;
  if old.period <> p_period then changed := array_append(changed, 'period ' || public._month_label(old.period) || ' → ' || public._month_label(p_period)); end if;
  if old.amount_centavos <> p_amount_centavos then changed := array_append(changed, 'amount ' || public._peso(old.amount_centavos) || ' → ' || public._peso(p_amount_centavos)); end if;
  if old.method <> p_method then changed := array_append(changed, 'method ' || old.method::text || ' → ' || p_method::text); end if;
  if (old.paid_at at time zone 'Asia/Manila')::date <> p_paid_on then changed := array_append(changed, 'payment date'); end if;
  if coalesce(old.reference, '') <> coalesce(btrim(p_reference), '') then changed := array_append(changed, 'reference'); end if;
  if coalesce(old.notes, '') <> coalesce(btrim(p_notes), '') then changed := array_append(changed, 'notes'); end if;
  update public.payments set period = p_period, amount_centavos = p_amount_centavos, method = p_method,
    paid_at = case when (old.paid_at at time zone 'Asia/Manila')::date = p_paid_on then old.paid_at else public.manila_ts(p_paid_on, 12) end,
    reference = nullif(btrim(coalesce(p_reference, '')), ''), notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_id;
  perform public._log(old.homeowner_id, 'payment_edited',
    'Edited receipt ' || old.receipt_no || case when cardinality(changed) > 0 then ': ' || array_to_string(changed, ', ') else ' (no changes)' end,
    jsonb_build_object('before', to_jsonb(old)));
end $$;

create or replace function public.record_equipment_refund(p_id bigint, p_refunded_centavos bigint) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  b public.equipment_bookings;
begin
  select * into b from public.equipment_bookings where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if p_refunded_centavos <= b.refunded_centavos then return; end if;
  update public.equipment_bookings set refunded_centavos = least(p_refunded_centavos, total_centavos),
    finance = case when p_refunded_centavos >= total_centavos then 'refunded' else 'partially_refunded' end::public.eq_finance
  where id = p_id;
end $$;

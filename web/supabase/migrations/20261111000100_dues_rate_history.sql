-- Rate history (owner decision D26): a changed monthly due starts next month.
-- Months already billed keep the rate they were billed at, so raising a rate
-- never re-opens paid months. homeowners.monthly_due_centavos stays the
-- configured (latest) rate; public.due_for() gives the rate of one month.
create table public.dues_rates (
  homeowner_id bigint not null references public.homeowners (id) on delete cascade,
  effective_from date not null check (effective_from = date_trunc('month', effective_from)::date),
  monthly_due_centavos bigint not null check (monthly_due_centavos >= 0 and monthly_due_centavos <= 10000000),
  created_at timestamptz not null default now(),
  primary key (homeowner_id, effective_from)
);

-- The open-ended first row covers every month before any change.
insert into public.dues_rates (homeowner_id, effective_from, monthly_due_centavos)
select id, '1900-01-01', monthly_due_centavos from public.homeowners;

create function public.due_for(p_homeowner bigint, p_period date) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select r.monthly_due_centavos from public.dues_rates r
     where r.homeowner_id = p_homeowner and r.effective_from <= p_period
     order by r.effective_from desc limit 1),
    (select h.monthly_due_centavos from public.homeowners h where h.id = p_homeowner))
$$;

create function public._track_dues_rate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.dues_start is null or new.dues_start > public.current_period() then
    -- Nothing billed yet: the rate applies from the first bill.
    delete from public.dues_rates where homeowner_id = new.id;
    insert into public.dues_rates (homeowner_id, effective_from, monthly_due_centavos)
    values (new.id, '1900-01-01', new.monthly_due_centavos);
  else
    insert into public.dues_rates (homeowner_id, effective_from, monthly_due_centavos)
    values (new.id, (public.current_period() + interval '1 month')::date, new.monthly_due_centavos)
    on conflict (homeowner_id, effective_from)
    do update set monthly_due_centavos = excluded.monthly_due_centavos, created_at = now();
  end if;
  return null;
end $$;

create trigger homeowners_dues_rate_insert after insert on public.homeowners
  for each row execute function public._track_dues_rate();
create trigger homeowners_dues_rate_update after update of monthly_due_centavos on public.homeowners
  for each row when (old.monthly_due_centavos is distinct from new.monthly_due_centavos)
  execute function public._track_dues_rate();

create or replace function public.remaining_due(p_homeowner bigint, p_period date) returns bigint
language sql stable security definer set search_path = '' as $$
  select greatest(0, public.due_for(h.id, p_period) - coalesce((
    select sum(p.amount_centavos) from public.payments p
    where p.homeowner_id = h.id and p.period = p_period and p.status = 'paid'
  ), 0))::bigint
  from public.homeowners h where h.id = p_homeowner
$$;

create or replace function public.open_bills(p_homeowner bigint)
returns table (period date, due_centavos bigint, paid_centavos bigint, remaining_centavos bigint)
language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is not null and not public.is_admin() and public.auth_homeowner_id() is distinct from p_homeowner then
    perform public._fail('forbidden');
  end if;
  return query
  select b.period, b.due, b.paid, greatest(0, b.due - b.paid)::bigint
  from (
    select p::date as period, public.due_for(h.id, p::date) as due, coalesce(v.paid_centavos, 0)::bigint as paid
    from public.homeowners h
    cross join generate_series(h.dues_start, public.current_period(), interval '1 month') p
    left join public.v_period_paid v on v.homeowner_id = h.id and v.period = p::date
    where h.id = p_homeowner and h.dues_start is not null and h.status <> 'pending'
  ) b
  where b.due - b.paid > 0
  order by 1;
end $$;

-- " from December 2026" when a change waits for next month; '' when nothing was billed yet.
create function public._rate_start_note(p_dues_start date) returns text
language sql stable set search_path = '' as $$
  select case when p_dues_start is null or p_dues_start > public.current_period() then ''
              else ' from ' || public._month_label((public.current_period() + interval '1 month')::date) end
$$;

-- The log says when the new rate starts.
create or replace function public.set_monthly_dues(p_changes jsonb) returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  c jsonb;
  old public.homeowners;
  n int := 0;
begin
  perform public._require_admin();
  for c in select * from jsonb_array_elements(p_changes) loop
    if (c->>'centavos')::bigint is null or (c->>'centavos')::bigint < 0 or (c->>'centavos')::bigint > 10000000 then
      perform public._fail('invalid_due');
    end if;
    select * into old from public.homeowners where id = (c->>'id')::bigint for update;
    if not found then perform public._fail('not_found'); end if;
    if old.monthly_due_centavos = (c->>'centavos')::bigint then continue; end if;
    update public.homeowners set monthly_due_centavos = (c->>'centavos')::bigint where id = old.id;
    perform public._log(old.id, 'rate', 'Monthly due changed ' || public._peso(old.monthly_due_centavos) || ' → ' || public._peso((c->>'centavos')::bigint) || public._rate_start_note(old.dues_start));
    n := n + 1;
  end loop;
  return n;
end $$;

-- The profile edit log also says when a new rate starts (otherwise as in 20261110000500).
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
  if old.monthly_due_centavos <> due then changed := array_append(changed, 'monthly due ' || public._peso(old.monthly_due_centavos) || ' → ' || public._peso(due) || public._rate_start_note(old.dues_start)); end if;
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

revoke all on public.dues_rates from anon, authenticated;
grant select on public.dues_rates to authenticated;
grant all on public.dues_rates to service_role;
alter table public.dues_rates enable row level security;
create policy dues_rates_select on public.dues_rates for select to authenticated
  using ((select public.is_admin()) or homeowner_id = (select public.auth_homeowner_id()));

revoke execute on function public.due_for(bigint, date), public._track_dues_rate(), public._rate_start_note(date) from public, anon, authenticated;
grant execute on function public.due_for(bigint, date), public._rate_start_note(date) to service_role;

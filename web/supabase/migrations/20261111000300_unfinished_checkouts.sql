-- D28: a booking exists once it is paid. Booking creates the row first so PayMongo has something to
-- settle; a row that never gets paid is an unfinished checkout. The app hides them, and the expire-holds
-- job closes their PayMongo checkouts, confirms nothing was paid, then deletes them here.
-- Paid rows (slot conflicts, payment review, refunds) are never touched.

-- Unfinished checkouts older than p_minutes with no open, paid or in-review attempt.
create function public.unfinished_checkouts(p_minutes int default 120)
returns table (purpose public.attempt_purpose, target_id bigint, checkout_ids text[])
language sql stable security definer set search_path = public, pg_temp as $$
  select 'facility'::public.attempt_purpose, r.id,
         coalesce(array_agg(a.checkout_id) filter (where a.checkout_id is not null), '{}')
  from public.reservations r
  left join public.payment_attempts a on a.purpose = 'facility' and a.target_id = r.id
  where r.status = 'pending' and r.paid_centavos = 0
    and r.created_at < now() - make_interval(mins => p_minutes)
  group by r.id
  having bool_and(a.status is null or a.status in ('expired', 'failed'))
  union all
  select 'equipment'::public.attempt_purpose, b.id,
         coalesce(array_agg(a.checkout_id) filter (where a.checkout_id is not null), '{}')
  from public.equipment_bookings b
  left join public.payment_attempts a on a.purpose = 'equipment' and a.target_id = b.id
  where b.finance = 'unpaid' and b.state in ('pending_payment', 'cancelled')
    and b.created_at < now() - make_interval(mins => p_minutes)
  group by b.id
  having bool_and(a.status is null or a.status in ('expired', 'failed'))
$$;

-- Deletes one unfinished checkout if it is still unpaid with no live attempt. Returns whether it did.
create function public.delete_unfinished_checkout(p_purpose public.attempt_purpose, p_id bigint) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.payment_attempts a where a.purpose = p_purpose and a.target_id = p_id and a.status in ('created', 'paid', 'review')) then
    return false;
  end if;
  if p_purpose = 'facility' then
    delete from public.reservations where id = p_id and status = 'pending' and paid_centavos = 0;
  elsif p_purpose = 'equipment' then
    delete from public.equipment_bookings where id = p_id and finance = 'unpaid' and state in ('pending_payment', 'cancelled');
  else
    return false;
  end if;
  return found;
end $$;

revoke execute on function public.unfinished_checkouts(int), public.delete_unfinished_checkout(public.attempt_purpose, bigint) from public, anon, authenticated;
grant execute on function public.unfinished_checkouts(int), public.delete_unfinished_checkout(public.attempt_purpose, bigint) to service_role;

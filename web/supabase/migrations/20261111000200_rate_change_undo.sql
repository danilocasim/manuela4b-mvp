-- Setting a household's rate back to the one in effect this month cancels the
-- pending change instead of storing a no-op row for next month (D26).
create or replace function public._track_dues_rate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.dues_start is null or new.dues_start > public.current_period() then
    -- Nothing billed yet: the rate applies from the first bill.
    delete from public.dues_rates where homeowner_id = new.id;
    insert into public.dues_rates (homeowner_id, effective_from, monthly_due_centavos)
    values (new.id, '1900-01-01', new.monthly_due_centavos);
  elsif new.monthly_due_centavos = public.due_for(new.id, public.current_period()) then
    delete from public.dues_rates where homeowner_id = new.id and effective_from > public.current_period();
  else
    insert into public.dues_rates (homeowner_id, effective_from, monthly_due_centavos)
    values (new.id, (public.current_period() + interval '1 month')::date, new.monthly_due_centavos)
    on conflict (homeowner_id, effective_from)
    do update set monthly_due_centavos = excluded.monthly_due_centavos, created_at = now();
  end if;
  return null;
end $$;

revoke execute on function public._track_dues_rate() from public, anon, authenticated;

-- Archive is visibility only (A10): restoring a record must not move dues_start,
-- otherwise "Archive → Undo" erases the household's arrears. Log text matches the prototype.
create or replace function public.archive_homeowner(p_id bigint, p_archive boolean) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  old public.homeowners;
  restored public.homeowner_status;
begin
  perform public._require_admin();
  select * into old from public.homeowners where id = p_id for update;
  if not found then perform public._fail('not_found'); end if;
  if p_archive then
    if old.archived_at is not null then return (select id from public.profiles where homeowner_id = p_id); end if;
    update public.homeowners set archived_at = now(), prev_status = status,
      status = case when status = 'pending' then 'pending' else 'inactive' end::public.homeowner_status
    where id = p_id;
    perform public._log(p_id, 'archived', case when old.status = 'pending' then 'Record archived' else 'Record archived — account set to inactive' end);
  else
    if old.archived_at is null then return (select id from public.profiles where homeowner_id = p_id); end if;
    restored := coalesce(old.prev_status, old.status);
    update public.homeowners set archived_at = null, status = restored, prev_status = null where id = p_id;
    perform public._log(p_id, 'restored', 'Record restored as ' || restored::text);
  end if;
  return (select id from public.profiles where homeowner_id = p_id);
end $$;

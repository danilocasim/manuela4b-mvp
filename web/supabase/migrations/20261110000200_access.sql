-- Access control: helper functions, grants and row level security.
-- Every write goes through a security definer function or the service role,
-- so authenticated users only receive SELECT on tables, filtered by RLS.

create function public.auth_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

create function public.auth_homeowner_id() returns bigint
language sql stable security definer set search_path = '' as $$
  select p.homeowner_id from public.profiles p where p.id = auth.uid()
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles p join auth.users u on u.id = p.id
    where p.id = auth.uid() and p.role = 'admin'
      and (u.banned_until is null or u.banned_until < now())
  )
$$;

create function public.is_active_resident() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.profiles p
    join public.homeowners h on h.id = p.homeowner_id
    join auth.users u on u.id = p.id
    where p.id = auth.uid() and p.role = 'resident'
      and h.status = 'active' and h.archived_at is null
      and u.email_confirmed_at is not null
      and (u.banned_until is null or u.banned_until < now())
  )
$$;

/* ---------- Grants ---------- */

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

grant execute on function public.auth_role(), public.auth_homeowner_id(), public.is_admin(), public.is_active_resident(),
  public.manila_today(), public.current_period(), public.manila_ts(date, int) to authenticated;

grant select on
  public.homeowners, public.profiles, public.household_members, public.applications, public.app_settings,
  public.payments, public.v_period_paid, public.facilities, public.facility_rates, public.reservations,
  public.equipment, public.equipment_bookings, public.equipment_booking_items, public.announcements,
  public.feedback, public.feedback_photos, public.notification_reads, public.activity_log, public.payment_attempts
to authenticated;

/* ---------- Row level security ---------- */

alter table public.homeowners enable row level security;
alter table public.profiles enable row level security;
alter table public.household_members enable row level security;
alter table public.applications enable row level security;
alter table public.app_settings enable row level security;
alter table public.payment_attempts enable row level security;
alter table public.webhook_events enable row level security;
alter table public.payment_challenges enable row level security;
alter table public.login_attempts enable row level security;
alter table public.email_log enable row level security;
alter table public.activity_log enable row level security;
alter table public.receipt_counters enable row level security;
alter table public.payments enable row level security;
alter table public.facilities enable row level security;
alter table public.facility_rates enable row level security;
alter table public.reservations enable row level security;
alter table public.equipment enable row level security;
alter table public.equipment_bookings enable row level security;
alter table public.equipment_booking_items enable row level security;
alter table public.announcements enable row level security;
alter table public.feedback enable row level security;
alter table public.feedback_photos enable row level security;
alter table public.notification_reads enable row level security;

create policy homeowners_select on public.homeowners for select to authenticated
  using ((select public.is_admin()) or id = (select public.auth_homeowner_id()));

create policy profiles_select on public.profiles for select to authenticated
  using ((select public.is_admin()) or id = (select auth.uid()));

create policy household_select on public.household_members for select to authenticated
  using ((select public.is_admin()) or homeowner_id = (select public.auth_homeowner_id()));

create policy applications_select on public.applications for select to authenticated
  using ((select public.is_admin()) or user_id = (select auth.uid()));

create policy app_settings_select on public.app_settings for select to authenticated using (true);

create policy payments_select on public.payments for select to authenticated
  using ((select public.is_admin()) or (homeowner_id = (select public.auth_homeowner_id()) and (select public.is_active_resident())));

create policy facilities_select on public.facilities for select to authenticated using (true);
create policy facility_rates_select on public.facility_rates for select to authenticated using (true);

create policy reservations_select on public.reservations for select to authenticated
  using ((select public.is_admin()) or (homeowner_id = (select public.auth_homeowner_id()) and (select public.is_active_resident())));

create policy equipment_select on public.equipment for select to authenticated
  using ((select public.is_admin()) or (select public.is_active_resident()));

create policy eq_bookings_select on public.equipment_bookings for select to authenticated
  using ((select public.is_admin()) or (homeowner_id = (select public.auth_homeowner_id()) and (select public.is_active_resident())));

create policy eq_items_select on public.equipment_booking_items for select to authenticated
  using ((select public.is_admin()) or exists (
    select 1 from public.equipment_bookings b
    where b.id = booking_id and b.homeowner_id = (select public.auth_homeowner_id())
  ));

create policy announcements_select on public.announcements for select to authenticated
  using ((select public.is_admin()) or (archived_at is null and (select public.is_active_resident())));

create policy feedback_select on public.feedback for select to authenticated
  using ((select public.is_admin()) or (homeowner_id = (select public.auth_homeowner_id()) and (select public.is_active_resident())));

create policy feedback_photos_select on public.feedback_photos for select to authenticated
  using ((select public.is_admin()) or exists (
    select 1 from public.feedback f
    where f.id = feedback_id and f.homeowner_id = (select public.auth_homeowner_id())
  ));

create policy notification_reads_select on public.notification_reads for select to authenticated
  using (user_id = (select auth.uid()));

create policy activity_select on public.activity_log for select to authenticated
  using ((select public.is_admin()) or (homeowner_id = (select public.auth_homeowner_id()) and type = 'reminder' and (select public.is_active_resident())));

create policy attempts_select on public.payment_attempts for select to authenticated
  using ((select public.is_admin()) or homeowner_id = (select public.auth_homeowner_id()));

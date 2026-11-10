-- Officer dashboard KPIs computed straight from the tables (todo P6.1).
-- Read-only; run it against any environment and compare with /admin:
--   local:   docker exec -i supabase_db_manuela4b psql -U postgres < supabase/checks/report_checks.sql
--   staging: POST <Kong URL>/pg/query with the service key, body {"query": "<this file>"}
with t as (
  select public.manila_today() as today, public.current_period() as cur
), active as (
  select * from public.homeowners where status = 'active' and archived_at is null
), billable as (
  select a.*, public.due_for(a.id, t.cur) as cur_due from active a cross join t
  where a.dues_start is not null and public.due_for(a.id, t.cur) > 0
), cur_open as (
  select b.id, b.cur_due - coalesce(v.paid_centavos, 0) as remaining
  from billable b cross join t
  left join public.v_period_paid v on v.homeowner_id = b.id and v.period = t.cur
  where b.dues_start <= t.cur and b.cur_due > coalesce(v.paid_centavos, 0)
), paid as (
  select amount_centavos, (paid_at at time zone 'Asia/Manila')::date as d
  from public.payments where status = 'paid' and paid_at is not null
), win as (
  select today, cur,
         (cur - interval '1 month')::date as prev_start,
         least((cur - interval '1 month')::date + (today - cur), (cur - interval '1 day')::date) as prev_end
  from t
)
select
  (select count(*) from active) as homeowners_active,
  (select count(*) from public.homeowners where status = 'pending') as pending,
  (select count(*) from public.homeowners where status = 'inactive' and archived_at is null) as inactive,
  (select coalesce(sum(amount_centavos), 0) from paid, win where d between win.cur and win.today) as collected_mtd_centavos,
  (select coalesce(sum(amount_centavos), 0) from paid, win where d between win.prev_start and win.prev_end) as collected_same_days_last_month_centavos,
  (select coalesce(sum(remaining), 0) from cur_open) as unpaid_current_month_centavos,
  (select count(*) from cur_open) as unpaid_accounts,
  (select count(*) from billable) as billable_households,
  round(100.0 * ((select count(*) from billable) - (select count(*) from cur_open)) / nullif((select count(*) from billable), 0)) as coverage_pct,
  (select coalesce(sum(amount_centavos), 0) from paid, t where d >= date_trunc('year', t.today)::date and d <= t.today) as collected_ytd_centavos;

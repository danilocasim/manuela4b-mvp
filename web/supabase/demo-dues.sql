-- Local/staging only. Add one late partial payment without changing existing history.
do $$
declare
  demo_homeowner bigint;
  demo_month date;
begin
  select h.id into demo_homeowner
  from public.profiles p
  join public.homeowners h on h.id = p.homeowner_id
  where p.id = '50d6da2e-eef9-4744-a587-febad8ba27fe'
    and p.username = 'mcsantos' and p.role = 'resident'
    and h.email = 'delivered+maria@resend.dev' and h.status = 'active'
    and h.archived_at is null
  for update of h;

  if demo_homeowner is null or exists (
    select 1 from public.payments where receipt_no = 'DEMO-DUES-PARTIAL'
  ) then return;
  end if;

  select b.period into demo_month
  from public.open_bills(demo_homeowner) b
  where b.period >= date '2026-10-01' and b.period + 12 <= public.manila_today()
    and b.due_centavos = 25000 and b.remaining_centavos = 25000
    and not exists (
      select 1 from public.payments p where p.homeowner_id = demo_homeowner and p.period = b.period
    )
    and not exists (
      select 1 from public.payment_attempts a
      where a.homeowner_id = demo_homeowner and a.purpose = 'dues'
        and a.target_id = to_char(b.period, 'YYYYMM')::bigint
    )
  order by b.period limit 1;

  if demo_month is not null then
    insert into public.payments (
      homeowner_id, period, amount_centavos, method, source, status,
      paid_at, receipt_no, reference, notes, collector_name, mode
    ) values (
      demo_homeowner, demo_month, 10000, 'gcash', 'admin', 'paid',
      public.manila_ts(demo_month + 12, 10), 'DEMO-DUES-PARTIAL', 'SAMPLE-ONLY',
      'Sample partial payment recorded after the 10th. No late fee was added.', 'HOA demo', 'test'
    ) on conflict (receipt_no) do nothing;
  end if;
end $$;

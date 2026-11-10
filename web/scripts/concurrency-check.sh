#!/usr/bin/env bash
# Two-session race checks against the LOCAL Supabase database (todo P4.6).
#   1. Two residents book the last unit of an item at the same time: exactly one succeeds.
#   2. Two paid requests for overlapping court/tennis hours settle at the same time:
#      one is approved, the other becomes review = 'conflict'.
# Each race holds the first transaction open for 3 s, so the second really waits on it.
# Fixtures are created and removed by this script. Usage: bash scripts/concurrency-check.sh
set -euo pipefail

DB_CONTAINER="${DB_CONTAINER:-supabase_db_manuela4b}"
psql_() { docker exec -i "$DB_CONTAINER" psql -U postgres -d postgres -v ON_ERROR_STOP=1 -qAt "$@"; }

read -r UID_A UID_B < <(psql_ -F ' ' -c "
  select (select id from public.profiles where username = 'mcsantos'),
         (select p.id from public.profiles p join public.homeowners h on h.id = p.homeowner_id join auth.users u on u.id = p.id
          where h.status = 'active' and h.archived_at is null and u.email_confirmed_at is not null and p.role = 'resident'
            and p.username <> 'mcsantos' order by h.id limit 1)")

ITEM=$(psql_ -c "insert into public.equipment (name, category, stock, rate_centavos, enabled, notes)
                 values ('Concurrency probe', 'Test', 1, 0, true, 'concurrency-check') returning id")
DAY=$(psql_ -c "select public.manila_today() + 60")

as_user() { # uid, sql — runs inside one transaction as that authenticated user
  printf "begin;\nselect set_config('request.jwt.claims', json_build_object('sub', '%s', 'role', 'authenticated')::text, true);\nset local role authenticated;\n%s\ncommit;\n" "$1" "$2"
}

cleanup() {
  psql_ -c "delete from public.equipment_booking_items where equipment_id = $ITEM;
            delete from public.equipment_bookings b where not exists (select 1 from public.equipment_booking_items i where i.booking_id = b.id) and b.created_at > now() - interval '10 minutes';
            delete from public.equipment where id = $ITEM;
            delete from public.payment_attempts where checkout_id like 'cs_race_%';
            delete from public.reservations where purpose = 'concurrency-check';" >/dev/null
}
trap cleanup EXIT

echo "1. last unit"
as_user "$UID_A" "select public.book_equipment('[{\"id\":$ITEM,\"qty\":1}]', '$DAY', '$DAY'); select pg_sleep(3);" | psql_ >/tmp/race-a.out 2>&1 &
sleep 1
as_user "$UID_B" "select public.book_equipment('[{\"id\":$ITEM,\"qty\":1}]', '$DAY', '$DAY');" | psql_ >/tmp/race-b.out 2>&1 || true
wait
BOOKED=$(psql_ -c "select count(*) from public.equipment_booking_items where equipment_id = $ITEM")
if [[ "$BOOKED" == 1 ]] && grep -q not_enough_stock /tmp/race-b.out; then
  echo "   PASS: one booking; the second session got not_enough_stock"
else
  echo "   FAIL: $BOOKED bookings"; cat /tmp/race-a.out /tmp/race-b.out; exit 1
fi

echo "2. overlapping paid court/tennis requests"
read -r ATT_A ATT_B < <(psql_ -F ' ' -c "
  with r as (
    insert into public.reservations (ref, homeowner_id, resident_name_snapshot, facility_id, venue, slot, total_centavos, method, status, purpose)
    select x.ref, p.homeowner_id, 'race', x.fac, 'court',
           tstzrange(public.manila_ts('$DAY'::date, x.s), public.manila_ts('$DAY'::date, x.e)), 40000, 'gcash', 'pending', 'concurrency-check'
    from (values ('RSV-RACE-A', '$UID_A'::uuid, 'court', 10, 12), ('RSV-RACE-B', '$UID_B'::uuid, 'tennis', 11, 13)) x(ref, uid, fac, s, e)
    join public.profiles p on p.id = x.uid
    returning id, ref, homeowner_id, total_centavos
  ), a as (
    insert into public.payment_attempts (purpose, target_id, homeowner_id, amount_centavos, method, mode, checkout_id, created_by)
    select 'facility', r.id, r.homeowner_id, r.total_centavos, 'gcash', 'test', 'cs_race_' || r.ref, '$UID_A'::uuid from r
    returning id, checkout_id
  )
  select (select id from a where checkout_id = 'cs_race_RSV-RACE-A'), (select id from a where checkout_id = 'cs_race_RSV-RACE-B')")
printf "begin;\nselect public.settle_payment_attempt(%s, '{\"payment_id\":\"pay_race_a\",\"method\":\"gcash\"}');\nselect pg_sleep(3);\ncommit;\n" "$ATT_A" | psql_ >/tmp/race-a.out 2>&1 &
sleep 1
printf "select public.settle_payment_attempt(%s, '{\"payment_id\":\"pay_race_b\",\"method\":\"gcash\"}')->>'outcome';\n" "$ATT_B" | psql_ >/tmp/race-b.out 2>&1
wait
STATES=$(psql_ -c "select string_agg(ref || '=' || status || '/' || coalesce(review, '-'), ' ' order by ref) from public.reservations where purpose = 'concurrency-check'")
if [[ "$STATES" == "RSV-RACE-A=approved/- RSV-RACE-B=pending/conflict" ]]; then
  echo "   PASS: $STATES"
else
  echo "   FAIL: $STATES"; cat /tmp/race-a.out /tmp/race-b.out; exit 1
fi

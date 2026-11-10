/**
 * Report calculations (A25–A32). One settlement definition feeds every view:
 * a bill is settled on the date cumulative payments first reach its due; it is
 * late when that date is after day 10. Later extra payments never move it.
 */
import { CUR, DUE_DAY, TODAY, addDays, addMonths, datesBetween, diffDays, lastDay, maxStr, minStr, monthsBetween, pad, weekStart } from './dates';
import { bills, dueFor, facility, paidPayments, standing, sum } from './domain';
import { METHOD_LABEL, fmtDateShort, fmtPeriod } from './format';
import type { Db, EqBooking, FacilityId, FeedbackType, Homeowner, Street } from './types';
import { STREETS } from './types';

export interface ReportFilters {
  from: string;
  to: string;
  street: Street | 'all';
}

export interface Bucket {
  key: string;
  label: string;
  amount: number;
  count: number;
  partial: boolean;
}

export interface SettlementRow {
  h: Homeowner;
  period: string;
  settledAt: string | null;
  delay: number | null;
  late: boolean;
}

function settlements(db: Db, hs: Homeowner[], fromPeriod: string, toPeriod: string): SettlementRow[] {
  const rows: SettlementRow[] = [];
  for (const h of hs) {
    if (!h.duesStart) continue;
    const pays = paidPayments(db, h.id)
      .filter((p) => p.paidAt)
      .sort((a, b) => (a.paidAt! + a.time).localeCompare(b.paidAt! + b.time));
    for (const period of monthsBetween(maxStr(h.duesStart, fromPeriod), toPeriod)) {
      const due = dueFor(h, period);
      if (due <= 0) continue;
      let cum = 0;
      let settledAt: string | null = null;
      for (const p of pays) {
        if (p.period !== period) continue;
        cum += p.amount;
        if (cum >= due) {
          settledAt = p.paidAt;
          break;
        }
      }
      const delay = settledAt ? diffDays(`${period}-${pad(DUE_DAY)}`, settledAt) : null;
      rows.push({ h, period, settledAt, delay, late: delay !== null && delay > 0 });
    }
  }
  return rows;
}

const eqMoney = (b: EqBooking) => (['paid', 'partially_refunded', 'refund_due', 'refunded'].includes(b.finance) ? b.total : 0);

export interface Report {
  filters: ReportFilters;
  span: number;
  total: number;
  count: number;
  change: number | null;
  prevTotal: number;
  byMonth: Bucket[];
  byWeek: Bucket[];
  byDay: Bucket[];
  weekday: { label: string; amount: number; count: number }[];
  methods: { label: string; amount: number; count: number }[];
  timing: {
    settled: number;
    late: number;
    onTime: number;
    buckets: { label: string; count: number }[];
    leaders: { h: Homeowner; count: number; total: number; max: number; avg: number }[];
    streets: { street: Street; settled: number; late: number; share: number }[];
    open: number;
  };
  unpaid: {
    total: number;
    groups: { label: string; households: number; amount: number }[];
    households: { h: Homeowner; balance: number; open: string[] }[];
    fourPlus: number;
    coverage: number;
    curPaid: number;
    billable: number;
  };
  reservations: {
    all: number;
    approved: number;
    trend: { label: string; values: number[] }[];
    useWeeks: boolean;
    facilityShare: { label: string; value: number }[];
    status: { label: string; requests: number; approved: number; pending: number; rejected: number }[];
    venueMoney: number;
    eqQty: { label: string; value: number }[];
    eqStates: { state: string; count: number }[];
    eqGross: number;
    eqRefunded: number;
    eqNet: number;
    eqTest: number;
    eqCount: number;
  };
  feedback: {
    total: number;
    open: number;
    incidents: number;
    monthly: { label: string; values: number[] }[];
    status: { status: 'new' | 'in_review' | 'resolved'; count: number }[];
    resolutionRate: number;
  };
  forecast: {
    hist: { m: string; amount: number }[];
    backtest: { m: string; actual: number; est: number; err: number; pctErr: number | null }[];
    mae: number;
    mape: number;
    projection: { m: string; est: number; low: number; high: number }[];
    insufficient: boolean;
    next1: number;
    next3: number;
    next6: number;
  };
}

export function buildReport(db: Db, f: ReportFilters): Report {
  const inStreet = (h: Homeowner | undefined) => !!h && (f.street === 'all' || h.street === f.street);
  const hs = db.homeowners.filter((h) => h.status !== 'pending' && !h.archived && inStreet(h));
  const ids = new Set(hs.map((h) => h.id));
  const hmap = new Map(db.homeowners.map((h) => [h.id, h]));
  const allPays = db.payments.filter((p) => p.status === 'paid' && p.paidAt && ids.has(p.homeownerId));
  const pays = allPays.filter((p) => p.paidAt! >= f.from && p.paidAt! <= f.to);
  const p0 = f.from.slice(0, 7);
  const p1 = f.to.slice(0, 7);
  const months = monthsBetween(p0, p1);
  const total = sum(pays, (p) => p.amount);

  /* Collections */
  const byMonth: Bucket[] = months.map((m) => {
    const xs = pays.filter((p) => p.paidAt!.startsWith(m));
    return { key: m, label: fmtPeriod(m), amount: sum(xs, (p) => p.amount), count: xs.length, partial: (m === p0 && f.from.slice(8) !== '01') || (m === p1 && f.to < lastDay(m)) };
  });
  const weekKeys: string[] = [];
  for (let w = weekStart(f.from); w <= f.to; w = addDays(w, 7)) weekKeys.push(w);
  const byWeek: Bucket[] = weekKeys.map((w) => {
    const end = addDays(w, 6);
    const xs = pays.filter((p) => p.paidAt! >= w && p.paidAt! <= end);
    return { key: w, label: fmtDateShort(maxStr(w, f.from)), amount: sum(xs, (p) => p.amount), count: xs.length, partial: w < f.from || end > f.to };
  });
  const dayFrom = maxStr(f.from, addDays(f.to, -29));
  const byDay: Bucket[] = datesBetween(dayFrom, f.to).map((d) => {
    const xs = pays.filter((p) => p.paidAt === d);
    return { key: d, label: fmtDateShort(d), amount: sum(xs, (p) => p.amount), count: xs.length, partial: d === TODAY };
  });
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => {
    const xs = pays.filter((p) => (new Date(p.paidAt! + 'T12:00').getDay() + 6) % 7 === i);
    return { label, amount: sum(xs, (p) => p.amount), count: xs.length };
  });
  const methodMap = new Map<string, { label: string; amount: number; count: number }>();
  for (const p of pays) {
    const m = methodMap.get(p.method) ?? { label: METHOD_LABEL[p.method], amount: 0, count: 0 };
    m.amount += p.amount;
    m.count++;
    methodMap.set(p.method, m);
  }
  const methods = [...methodMap.values()].sort((a, b) => b.amount - a.amount);

  /* Previous equal-length period for change */
  const span = diffDays(f.from, f.to) + 1;
  const prevTo = addDays(f.from, -1);
  const prevFrom = addDays(prevTo, -(span - 1));
  const prevTotal = sum(allPays.filter((p) => p.paidAt! >= prevFrom && p.paidAt! <= prevTo), (p) => p.amount);
  const change = prevTotal ? ((total - prevTotal) / prevTotal) * 100 : null;

  /* Settlement timing */
  const toBill = minStr(p1, CUR);
  const sets = settlements(db, hs, p0, toBill);
  const settled = sets.filter((s) => s.settledAt);
  const late = settled.filter((s) => s.late);
  const bucketDefs: [string, (d: number) => boolean][] = [
    ['On time', (d) => d <= 0],
    ['1–5 days', (d) => d >= 1 && d <= 5],
    ['6–10 days', (d) => d >= 6 && d <= 10],
    ['11–20 days', (d) => d >= 11 && d <= 20],
    ['21+ days', (d) => d >= 21],
  ];
  const timingBuckets = bucketDefs.map(([label, test]) => ({ label, count: settled.filter((s) => test(s.delay!)).length }));
  const leaderMap = new Map<number, { h: Homeowner; count: number; total: number; max: number }>();
  for (const s of late) {
    const l = leaderMap.get(s.h.id) ?? { h: s.h, count: 0, total: 0, max: 0 };
    l.count++;
    l.total += s.delay!;
    l.max = Math.max(l.max, s.delay!);
    leaderMap.set(s.h.id, l);
  }
  const lateLeaders = [...leaderMap.values()]
    .map((l) => ({ ...l, avg: l.total / l.count }))
    .sort((a, b) => b.count - a.count || b.avg - a.avg)
    .slice(0, 10);
  const streetLate = STREETS.filter((s) => f.street === 'all' || s === f.street).map((street) => {
    const xs = settled.filter((s) => s.h.street === street);
    const l = xs.filter((s) => s.late).length;
    return { street, settled: xs.length, late: l, share: xs.length ? (l / xs.length) * 100 : 0 };
  });

  /* Unpaid standing (as of today, active roster) */
  const activeHs = hs.filter((h) => h.status === 'active');
  const balances = activeHs
    .map((h) => {
      const s = standing(db, h);
      return { h, balance: s.balance, open: s.open.map((b) => b.period) };
    })
    .filter((x) => x.balance > 0)
    .sort((a, b) => b.balance - a.balance);
  const unpaidGroups = [
    { label: '1 bill', test: (n: number) => n === 1 },
    { label: '2–3 bills', test: (n: number) => n >= 2 && n <= 3 },
    { label: '4+ bills', test: (n: number) => n >= 4 },
  ].map((g) => {
    const xs = balances.filter((b) => g.test(b.open.length));
    return { label: g.label, households: xs.length, amount: sum(xs, (x) => x.balance) };
  });
  const unpaidTotal = sum(balances, (b) => b.balance);
  const billable = activeHs.filter((h) => h.duesStart && h.duesStart <= CUR && dueFor(h, CUR) > 0);
  const curPaid = billable.filter((h) => (bills(db, h).find((b) => b.period === CUR)?.remaining ?? 1) === 0).length;
  const coverage = billable.length ? (curPaid / billable.length) * 100 : 0;
  const fourPlus = balances.filter((b) => b.open.filter((p) => p !== CUR).length >= 4).length;

  /* Reservations */
  const res = db.reservations.filter((r) => r.date >= f.from && r.date <= f.to && inStreet(hmap.get(r.homeownerId)));
  const approved = res.filter((r) => r.status === 'approved');
  const useWeeks = span <= 84;
  const resBuckets = useWeeks ? weekKeys.map((w) => ({ key: w, label: fmtDateShort(maxStr(w, f.from)), from: w, to: addDays(w, 6) })) : months.map((m) => ({ key: m, label: fmtPeriod(m), from: `${m}-01`, to: lastDay(m) }));
  const facilityIds: FacilityId[] = ['court', 'tennis', 'clubhouse'];
  const resTrend = resBuckets.map((b) => ({
    label: b.label,
    values: facilityIds.map((id) => approved.filter((r) => r.facility === id && r.date >= b.from && r.date <= b.to).length),
  }));
  const facilityShare = facilityIds.map((id) => ({ label: facility(id).name, value: approved.filter((r) => r.facility === id).length }));
  const resStatus = months.map((m) => {
    const xs = res.filter((r) => r.date.startsWith(m));
    return { label: fmtPeriod(m), requests: xs.length, approved: xs.filter((r) => r.status === 'approved').length, pending: xs.filter((r) => r.status === 'pending').length, rejected: xs.filter((r) => r.status === 'rejected').length };
  });
  const venueMoney = sum(approved, (r) => r.paid);
  const eq = db.eqBookings.filter((b) => b.start >= f.from && b.start <= f.to && inStreet(hmap.get(b.homeownerId)));
  const eqQty = db.equipment.map((e) => ({ label: e.name, value: sum(eq.filter((b) => b.state !== 'cancelled'), (b) => sum(b.items.filter((i) => i.eqId === e.id), (i) => i.qty)) })).filter((x) => x.value > 0);
  const eqStates = ['pending_payment', 'confirmed', 'checked_out', 'returned', 'cancel_requested', 'cancelled', 'payment_review'].map((s) => ({ state: s, count: eq.filter((b) => b.state === s).length }));
  const live = eq.filter((b) => b.mode === 'live');
  const test = eq.filter((b) => b.mode === 'test');
  const eqGross = sum(live, eqMoney);
  const eqRefunded = sum(live, (b) => b.refunded);

  /* Feedback */
  const fbs = db.feedback.filter((x) => x.createdAt.slice(0, 10) >= f.from && x.createdAt.slice(0, 10) <= f.to && inStreet(hmap.get(x.homeownerId)));
  const types: FeedbackType[] = ['suggestion', 'concern', 'incident'];
  const fbMonthly = months.map((m) => ({ label: fmtPeriod(m), values: types.map((t) => fbs.filter((x) => x.type === t && x.createdAt.startsWith(m)).length) }));
  const fbStatus = (['new', 'in_review', 'resolved'] as const).map((s) => ({ status: s, count: fbs.filter((x) => x.status === s).length }));
  const resolved = fbStatus[2].count;

  /* Forecast — 3-month moving average over completed months */
  const lastCompleted = addMonths(CUR, -1);
  const histMonths = monthsBetween('2025-01', minStr(lastCompleted, p1 >= CUR ? lastCompleted : p1));
  const hist = histMonths.map((m) => ({ m, amount: sum(allPays.filter((p) => p.paidAt!.startsWith(m)), (p) => p.amount) }));
  const backtest: { m: string; actual: number; est: number; err: number; pctErr: number | null }[] = [];
  for (let i = 3; i < hist.length; i++) {
    const est = (hist[i - 1].amount + hist[i - 2].amount + hist[i - 3].amount) / 3;
    const err = hist[i].amount - est;
    backtest.push({ m: hist[i].m, actual: hist[i].amount, est, err, pctErr: hist[i].amount ? (Math.abs(err) / hist[i].amount) * 100 : null });
  }
  const mae = backtest.length ? sum(backtest, (b) => Math.abs(b.err)) / backtest.length : 0;
  const pctRows = backtest.filter((b) => b.pctErr !== null);
  const mape = pctRows.length ? sum(pctRows, (b) => b.pctErr!) / pctRows.length : 0;
  const series = hist.map((h) => h.amount);
  const lastHist = hist.length ? hist[hist.length - 1].m : lastCompleted;
  const projection = [1, 2, 3, 4, 5, 6].map((k) => {
    const est = (series[series.length - 1] + series[series.length - 2] + series[series.length - 3]) / 3;
    series.push(est);
    return { m: addMonths(lastHist, k), est, low: Math.max(0, est - mae), high: est + mae };
  });
  const insufficient = hist.length < 4;

  return {
    filters: f,
    span,
    total,
    count: pays.length,
    change,
    prevTotal,
    byMonth,
    byWeek,
    byDay,
    weekday,
    methods,
    timing: { settled: settled.length, late: late.length, onTime: settled.length - late.length, buckets: timingBuckets, leaders: lateLeaders, streets: streetLate, open: sets.length - settled.length },
    unpaid: { total: unpaidTotal, groups: unpaidGroups, households: balances, fourPlus, coverage, curPaid, billable: billable.length },
    reservations: { all: res.length, approved: approved.length, trend: resTrend, useWeeks, facilityShare, status: resStatus, venueMoney, eqQty, eqStates, eqGross, eqRefunded, eqNet: eqGross - eqRefunded, eqTest: sum(test, eqMoney), eqCount: eq.length },
    feedback: { total: fbs.length, open: fbs.length - resolved, incidents: fbs.filter((x) => x.type === 'incident').length, monthly: fbMonthly, status: fbStatus, resolutionRate: fbs.length ? (resolved / fbs.length) * 100 : 0 },
    forecast: { hist, backtest, mae, mape, projection, insufficient, next1: projection[0]?.est ?? 0, next3: sum(projection.slice(0, 3), (p) => p.est), next6: sum(projection, (p) => p.est) },
  };
}

export const REPORT_PRESETS = {
  get ytd() {
    return { label: 'This year', from: `${TODAY.slice(0, 4)}-01-01`, to: TODAY };
  },
  get last12() {
    return { label: 'Last 12 months', from: `${addMonths(CUR, -11)}-01`, to: TODAY };
  },
  get last6() {
    return { label: 'Last 6 months', from: `${addMonths(CUR, -5)}-01`, to: TODAY };
  },
  get last12w() {
    return { label: 'Last 12 weeks', from: addDays(TODAY, -83), to: TODAY };
  },
  get last30() {
    return { label: 'Last 30 days', from: addDays(TODAY, -29), to: TODAY };
  },
};
export type PresetKey = keyof typeof REPORT_PRESETS | 'custom';

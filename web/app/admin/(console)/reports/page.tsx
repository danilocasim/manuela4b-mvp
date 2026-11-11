'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Bars, Donut, HBars, LineChart } from '@/components/charts';
import { Icon, type IconName } from '@/components/icons';
import { useToast } from '@/components/toast';
import { Delta, Empty, Exact, Kpi, Notice, PageHead, Segmented, Tabs, downloadCsv } from '@/components/ui';
import { REPORT_PRESETS, buildReport, type PresetKey, type Report, type ReportFilters } from '@/lib/analytics';
import { TODAY } from '@/lib/dates';
import { fmtDate, fmtPeriod, num, pct, peso, plural } from '@/lib/format';
import { useData } from '@/lib/data/provider';
import { STREETS, type Street } from '@/lib/types';

type View = 'overview' | 'collections' | 'timing' | 'reservations' | 'feedback' | 'forecast';
const VIEWS: { value: View; label: string }[] = [
  { value: 'overview', label: 'Overview' },
  { value: 'collections', label: 'Collections' },
  { value: 'timing', label: 'Payment timing' },
  { value: 'reservations', label: 'Reservations' },
  { value: 'feedback', label: 'Feedback' },
  { value: 'forecast', label: 'Forecast' },
];

function presetFilters(key: Exclude<PresetKey, 'custom'>, street: Street | 'all'): ReportFilters {
  return { from: REPORT_PRESETS[key].from, to: REPORT_PRESETS[key].to, street };
}

/** A25–A31 — six report views sharing one filter bar, exact tables, CSV and print. */
export default function Reports() {
  const { db } = useData();
  const toast = useToast();
  const params = useSearchParams();
  const initialView = (params.get('view') as View) || 'overview';
  const defaultPreset = (v: View): Exclude<PresetKey, 'custom'> => (v === 'reservations' ? 'last12w' : 'ytd');
  const [view, setView] = useState<View>(initialView);
  const [touched, setTouched] = useState(false);
  const [preset, setPreset] = useState<PresetKey>(defaultPreset(initialView));
  const [from, setFrom] = useState<string>(REPORT_PRESETS[defaultPreset(initialView)].from);
  const [to, setTo] = useState<string>(TODAY);
  const [street, setStreet] = useState<Street | 'all'>('all');
  const [applied, setApplied] = useState<ReportFilters>(presetFilters(defaultPreset(initialView), 'all'));
  const [appliedLabel, setAppliedLabel] = useState<string>(REPORT_PRESETS[defaultPreset(initialView)].label);
  const [status, setStatus] = useState<'ready' | 'loading'>('ready');
  const [attempt, setAttempt] = useState(0);
  const [rangeError, setRangeError] = useState<string | null>(null);
  const report = useMemo(() => {
    try {
      return buildReport(db, applied);
    } catch (e) {
      console.error('[reports] build failed', e);
      return null;
    }
    // `attempt` re-runs the build when the officer presses Retry.
  }, [db, applied, attempt]);

  const run = (f: ReportFilters, label: string) => {
    setStatus('loading');
    setTimeout(() => {
      setApplied(f);
      setAppliedLabel(label);
      setStatus('ready');
    }, 0);
  };
  const apply = () => {
    if (!from || !to || from > to) return setRangeError('Start date must be on or before the end date.');
    if (to > TODAY) return setRangeError('End date cannot be after today.');
    setRangeError(null);
    setTouched(true);
    run({ from, to, street }, preset === 'custom' ? 'Custom range' : REPORT_PRESETS[preset].label);
  };
  const reset = () => {
    const k = defaultPreset(view);
    setPreset(k);
    setFrom(REPORT_PRESETS[k].from);
    setTo(REPORT_PRESETS[k].to);
    setStreet('all');
    setTouched(false);
    setRangeError(null);
    run(presetFilters(k, 'all'), REPORT_PRESETS[k].label);
  };
  const switchView = (v: View) => {
    setView(v);
    if (!touched && defaultPreset(v) !== defaultPreset(view)) {
      const k = defaultPreset(v);
      setPreset(k);
      setFrom(REPORT_PRESETS[k].from);
      setTo(REPORT_PRESETS[k].to);
      run(presetFilters(k, street), REPORT_PRESETS[k].label);
    }
  };

  const exportCsv = () => {
    if (!report) return;
    const name = `report-${view}-${applied.from}-to-${applied.to}${applied.street !== 'all' ? '-' + applied.street.toLowerCase() : ''}.csv`;
    const r = report;
    const rows: (string | number)[][] =
      view === 'collections'
        ? [['Month', 'Amount', 'Payments', 'Partial period'], ...r.byMonth.map((b) => [b.label, b.amount, b.count, b.partial ? 'yes' : 'no'])]
        : view === 'timing'
          ? [['Homeowner', 'Street', 'Late bills', 'Average delay (days)', 'Max delay (days)'], ...r.timing.leaders.map((l) => [l.h.name, l.h.street, l.count, l.avg.toFixed(1), l.max])]
          : view === 'reservations'
            ? [['Month', 'Requests', 'Approved', 'Pending', 'Rejected'], ...r.reservations.status.map((s) => [s.label, s.requests, s.approved, s.pending, s.rejected])]
            : view === 'feedback'
              ? [['Month', 'Suggestions', 'Concerns', 'Incidents'], ...r.feedback.monthly.map((m) => [m.label, ...m.values])]
              : view === 'forecast'
                ? [['Month', 'Actual', 'Estimate', 'Error'], ...r.forecast.backtest.map((b) => [fmtPeriod(b.m), b.actual, Math.round(b.est), Math.round(b.err)]), ...r.forecast.projection.map((p) => [fmtPeriod(p.m), '', Math.round(p.est), ''])]
                : [
                    ['Metric', 'Value'],
                    ['Dues received', r.total],
                    ['Current-month coverage %', r.unpaid.coverage.toFixed(1)],
                    ['All unpaid dues', r.unpaid.total],
                    ['Bills fully paid late', r.timing.late],
                    ['Approved venue bookings', r.reservations.approved],
                    ['Feedback items', r.feedback.total],
                  ];
    downloadCsv(name, rows);
    toast(`Exported ${VIEWS.find((v) => v.value === view)!.label} CSV`);
  };

  return (
    <div className="page">
      <PageHead
        eyebrow="Money"
        title="Reports"
        lede="Dues, timing, bookings and feedback. Charts always come with the exact figures."
        actions={
          <>
            <Link href="/admin/reports/summary" className="btn btn-ghost">
              <Icon name="file" /> Community summary
            </Link>
            <button type="button" className="btn btn-secondary" onClick={exportCsv} disabled={status !== 'ready' || !report}>
              <Icon name="download" /> CSV
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => window.print()} disabled={status !== 'ready' || !report}>
              <Icon name="printer" /> Print / PDF
            </button>
          </>
        }
      />
      <Tabs label="Report views" value={view} onChange={switchView} items={VIEWS} />
      {/* Tabs don't print, so name the view and who printed it. */}
      <p className="print-only eyebrow" style={{ marginBottom: 12 }}>
        {VIEWS.find((v) => v.value === view)!.label} report · printed {fmtDate(TODAY)} by {db.admin.name}
      </p>

      <section className="card" style={{ marginBottom: 20 }}>
        <div className="filters-panel">
          <div className="field">
            <label className="field-label" htmlFor="r-preset">
              Period
            </label>
            <select
              id="r-preset"
              className="select"
              value={preset}
              onChange={(e) => {
                const k = e.target.value as PresetKey;
                setPreset(k);
                if (k !== 'custom') {
                  setFrom(REPORT_PRESETS[k].from);
                  setTo(REPORT_PRESETS[k].to);
                }
              }}
            >
              {Object.entries(REPORT_PRESETS).map(([k, p]) => (
                <option key={k} value={k}>
                  {p.label}
                </option>
              ))}
              <option value="custom">Custom range…</option>
            </select>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="r-from">
              From
            </label>
            <input id="r-from" className="input" type="date" max={TODAY} value={from} onChange={(e) => (setFrom(e.target.value), setPreset('custom'))} aria-invalid={!!rangeError || undefined} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="r-to">
              To
            </label>
            <input id="r-to" className="input" type="date" max={TODAY} value={to} onChange={(e) => (setTo(e.target.value), setPreset('custom'))} aria-invalid={!!rangeError || undefined} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="r-street">
              Street
            </label>
            <select id="r-street" className="select" value={street} onChange={(e) => setStreet(e.target.value as Street | 'all')}>
              <option value="all">All streets</option>
              {STREETS.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={apply}>
              Apply
            </button>
            <button type="button" className="btn btn-ghost" onClick={reset}>
              Reset
            </button>
          </div>
        </div>
        {rangeError && (
          <div style={{ padding: '0 20px 14px' }}>
            <span className="field-error" role="alert">
              <Icon name="alert" />
              {rangeError}
            </span>
          </div>
        )}
        <div className="applied" aria-live="polite">
          <Icon name="filter" />
          <span>
            <strong>{appliedLabel}</strong> · {fmtDate(applied.from)} – {fmtDate(applied.to)} · {applied.street === 'all' ? 'All streets' : `${applied.street} St.`}
          </span>
          {status === 'loading' && <span className="tag">Updating…</span>}
        </div>
      </section>

      {status === 'loading' && <Skeleton />}
      {status === 'ready' && !report && (
        <section className="card">
          <Empty
            icon="alert"
            title="Couldn't load this report"
            action={
              <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
                <Icon name="refresh" /> Retry
              </button>
            }
          >
            The figures shown before are unchanged. Check your connection and try again.
          </Empty>
        </section>
      )}
      {status === 'ready' && report && (
        <>
          {view === 'overview' && <Overview r={report} />}
          {view === 'collections' && <Collections r={report} />}
          {view === 'timing' && <Timing r={report} />}
          {view === 'reservations' && <Reservations r={report} />}
          {view === 'feedback' && <FeedbackView r={report} />}
          {view === 'forecast' && <Forecast r={report} />}
        </>
      )}
    </div>
  );
}

function Skeleton() {
  return (
    <div className="stack-lg" aria-busy="true" aria-label="Loading report">
      <div className="kpis" style={{ padding: 20, gap: 20 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skel" style={{ height: 60 }} />
        ))}
      </div>
      <div className="card card-body">
        <div className="skel" style={{ height: 240 }} />
      </div>
    </div>
  );
}

function Card({ title, sub, children, action, flush }: { title: string; sub?: string; children: React.ReactNode; action?: React.ReactNode; flush?: boolean }) {
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2 className="card-title">{title}</h2>
          {sub && <p className="card-sub">{sub}</p>}
        </div>
        {action}
      </div>
      {flush ? children : <div className="card-body">{children}</div>}
    </section>
  );
}

/* ---------- Overview (A25) ---------- */
function Overview({ r }: { r: Report }) {
  const topMethod = r.methods[0];
  const topFacility = [...r.reservations.facilityShare].sort((a, b) => b.value - a.value)[0];
  const worstStreet = [...r.timing.streets].sort((a, b) => b.share - a.share)[0];
  const insights: { icon: IconName; text: React.ReactNode }[] = [
    { icon: r.change !== null && r.change < 0 ? 'trendDown' : 'trendUp', text: r.change === null ? 'No earlier period to compare with.' : <>Collections are <strong>{r.change >= 0 ? 'up' : 'down'} {Math.abs(r.change).toFixed(0)}%</strong> against the previous {r.span} days ({peso(r.prevTotal)}).</> },
    { icon: 'alert', text: <><strong>{plural(r.unpaid.fourPlus, 'household')}</strong> have four or more earlier months unpaid.</> },
    worstStreet && { icon: 'pin', text: <>{worstStreet.street} has the highest late-payment share at <strong>{pct(worstStreet.share)}</strong> of settled bills.</> },
    topMethod && { icon: 'wallet', text: <>{topMethod.label} carries <strong>{pct((topMethod.amount / Math.max(1, r.total)) * 100)}</strong> of money received.</> },
    topFacility && { icon: 'calendar', text: <>{topFacility.label} is the most booked venue ({plural(topFacility.value, 'approved booking')}).</> },
    { icon: 'message', text: <><strong>{r.feedback.open}</strong> feedback items are still open, including {plural(r.feedback.incidents, 'incident report')} this period.</> },
  ].filter(Boolean) as { icon: IconName; text: React.ReactNode }[];
  return (
    <div className="stack-lg">
      <section className="kpis kpis--3">
        <Kpi label="Dues received" value={peso(r.total)} meta={<><Delta value={r.change} /> vs previous period</>} />
        <Kpi label="This month's bill coverage" value={pct(r.unpaid.coverage)} meta={`${r.unpaid.curPaid} of ${r.unpaid.billable} households`} />
        <Kpi label="All unpaid dues" value={peso(r.unpaid.total)} meta={`${plural(r.unpaid.households.length, 'household')} · as of today`} />
      </section>
      <section className="kpis kpis--3" style={{ marginTop: -8 }}>
        <Kpi label="Bills fully paid late" value={num(r.timing.late)} meta={`of ${num(r.timing.settled)} settled bills`} />
        <Kpi label="Approved venue bookings" value={num(r.reservations.approved)} meta={`${num(r.reservations.all)} requests`} />
        <Kpi label="Feedback" value={num(r.feedback.total)} meta={`${r.feedback.open} open · ${r.feedback.incidents} incidents`} />
      </section>
      <div className="split-7-5">
        <Card title="Dues received by month" sub="Striped bars are partial periods">
          <Bars data={r.byMonth.map((b) => ({ label: b.label.split(' ')[0], values: [b.amount], partial: b.partial }))} series={[{ name: 'Received', color: 'var(--c1)' }]} label="Dues received by month" tipFormat={peso} labelEvery={r.byMonth.length > 12 ? 2 : 1} />
          <Exact>
            <BucketTable rows={r.byMonth} />
          </Exact>
        </Card>
        <Card title="What stands out">
          <ul className="insights">
            {insights.map((i, k) => (
              <li key={k}>
                <span className="li-icon li-icon--brand">
                  <Icon name={i.icon} />
                </span>
                <span>{i.text}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

function BucketTable({ rows }: { rows: { label: string; amount: number; count: number; partial: boolean }[] }) {
  return (
    <table className="table table--compact">
      <thead>
        <tr>
          <th>Period</th>
          <th className="t-num">Payments</th>
          <th className="t-num">Amount</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((b) => (
          <tr key={b.label}>
            <td>
              {b.label} {b.partial && <span className="tag">partial</span>}
            </td>
            <td className="t-num">{b.count}</td>
            <td className="t-num">{peso(b.amount)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/* ---------- Collections (A26) ---------- */
function Collections({ r }: { r: Report }) {
  const [grain, setGrain] = useState<'days' | 'weeks' | 'months'>('months');
  const buckets = grain === 'days' ? r.byDay : grain === 'weeks' ? r.byWeek : r.byMonth;
  const colors = ['var(--c1)', 'var(--c4)', 'var(--c2)', 'var(--c5)'];
  return (
    <div className="stack-lg">
      <Card
        title="Receipts over time"
        sub={grain === 'days' ? 'Last 30 days of the selected range' : 'Striped = partial period inside the range'}
        action={
          <Segmented
            name="grain"
            label="Granularity"
            value={grain}
            onChange={setGrain}
            options={[
              { value: 'days', label: 'Days' },
              { value: 'weeks', label: 'Weeks' },
              { value: 'months', label: 'Months' },
            ]}
          />
        }
      >
        {buckets.every((b) => b.amount === 0) ? (
          <Empty icon="chart" title="No payments in this range" />
        ) : (
          <Bars
            data={buckets.map((b) => ({ label: grain === 'months' ? b.label.split(' ')[0] : b.label, values: [b.amount], partial: b.partial }))}
            series={[{ name: 'Received', color: 'var(--c1)' }]}
            label={`Receipts by ${grain}`}
            tipFormat={peso}
            labelEvery={Math.ceil(buckets.length / 12)}
            labelSnap={grain === 'days' ? 7 : 1}
          />
        )}
        <Exact>
          <BucketTable rows={buckets} />
        </Exact>
      </Card>
      <div className="grid-2">
        <Card title="By weekday" sub="When residents actually pay">
          <Bars data={r.weekday.map((w) => ({ label: w.label, values: [w.amount] }))} series={[{ name: 'Received', color: 'var(--c4)' }]} label="Receipts by weekday" tipFormat={peso} height={180} />
          <Exact>
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>Day</th>
                  <th className="t-num">Payments</th>
                  <th className="t-num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {r.weekday.map((w) => (
                  <tr key={w.label}>
                    <td>{w.label}</td>
                    <td className="t-num">{w.count}</td>
                    <td className="t-num">{peso(w.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Exact>
        </Card>
        <Card title="Payment methods" sub="Legacy cash labels are historical only — checkout accepts GCash and Maya.">
          <Donut label="Payment method mix" center={peso(r.total)} sub="received" items={r.methods.map((m, i) => ({ label: m.label, value: m.amount, color: colors[i % colors.length], display: peso(m.amount) }))} />
          <Exact>
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>Method</th>
                  <th className="t-num">Payments</th>
                  <th className="t-num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {r.methods.map((m) => (
                  <tr key={m.label}>
                    <td>{m.label}</td>
                    <td className="t-num">{m.count}</td>
                    <td className="t-num">{peso(m.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Exact>
        </Card>
      </div>
    </div>
  );
}

/* ---------- Payment timing (A27) ---------- */
function Timing({ r }: { r: Report }) {
  const t = r.timing;
  return (
    <div className="stack-lg">
      <Notice tone="plain" icon="info">
        A bill is <strong>settled</strong> on the day payments first cover its full amount, and <strong>late</strong> when that happens after the 10th. Partly paid and unpaid bills aren&apos;t counted as late — they appear under unpaid standing.
      </Notice>
      <section className="kpis">
        <Kpi label="Settled bills" value={num(t.settled)} meta="in the selected months" />
        <Kpi label="On time" value={pct(t.settled ? (t.onTime / t.settled) * 100 : 0)} meta={`${num(t.onTime)} bills`} />
        <Kpi label="Paid late" value={num(t.late)} meta={pct(t.settled ? (t.late / t.settled) * 100 : 0) + ' of settled'} />
        <Kpi label="Still open" value={num(t.open)} meta="unpaid or partly paid" />
      </section>
      <div className="grid-2">
        <Card title="How late">
          <HBars label="Settlement delay buckets" items={t.buckets.map((b, i) => ({ label: b.label, value: b.count, color: i === 0 ? 'var(--c1)' : i < 3 ? 'var(--c2)' : 'var(--c5)' }))} format={num} />
        </Card>
        <Card title="Late share by street">
          <HBars label="Late share by street" items={t.streets.map((s) => ({ label: s.street, value: Math.round(s.share), note: `${s.late}/${s.settled}` }))} format={(n) => `${n}%`} color="var(--c2)" />
        </Card>
      </div>
      <Card title="Most often late" sub="Top 10 households by late bills in this range" flush>
        {t.leaders.length === 0 ? (
          <Empty icon="checkCircle" title="No late bills in this range" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Household</th>
                  <th className="t-num">Late bills</th>
                  <th className="t-num">Avg delay</th>
                  <th className="t-num">Max delay</th>
                </tr>
              </thead>
              <tbody>
                {t.leaders.map((l) => (
                  <tr key={l.h.id}>
                    <td>
                      <Link href={`/admin/homeowners/${l.h.id}`}>{l.h.name}</Link>
                      <small>
                        {l.h.house} {l.h.street} St.
                      </small>
                    </td>
                    <td className="t-num">{l.count}</td>
                    <td className="t-num">{l.avg.toFixed(1)} days</td>
                    <td className="t-num">{l.max} days</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <div className="grid-2">
        <Card title="Unpaid standing" sub="Active households, as of today" flush>
          <div className="table-wrap">
          <table className="table table--compact">
            <thead>
              <tr>
                <th>Open bills</th>
                <th className="t-num">Households</th>
                <th className="t-num">Balance</th>
              </tr>
            </thead>
            <tbody>
              {r.unpaid.groups.map((g) => (
                <tr key={g.label}>
                  <td>{g.label}</td>
                  <td className="t-num">{g.households}</td>
                  <td className="t-num">{peso(g.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
        <Card title="Largest balances" sub="Includes non-consecutive gaps" flush>
          <ul className="list">
            {r.unpaid.households.slice(0, 6).map((x) => (
              <li key={x.h.id} className="list-item">
                <span className="li-main">
                  <Link href={`/admin/homeowners/${x.h.id}`} className="strong">
                    {x.h.name}
                  </Link>
                  <small style={{ whiteSpace: 'normal' }}>{x.open.map(fmtPeriod).join(', ')}</small>
                </span>
                <span className="li-end num strong">{peso(x.balance)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

/* ---------- Reservations (A28) ---------- */
function Reservations({ r }: { r: Report }) {
  const x = r.reservations;
  const fac = [
    { name: 'Court', color: 'var(--c1)' },
    { name: 'Tennis Court', color: 'var(--c3)' },
    { name: 'Clubhouse', color: 'var(--c2)' },
  ];
  return (
    <div className="stack-lg">
      <section className="kpis kpis--3">
        <Kpi label="Approved venue bookings" value={num(x.approved)} meta={`${num(x.all)} requests · ${peso(x.venueMoney)} collected`} />
        <Kpi label="Equipment net" value={peso(x.eqNet)} meta={`${peso(x.eqGross)} gross − ${peso(x.eqRefunded)} refunded`} />
        <Kpi label="Test-mode money" value={peso(x.eqTest)} meta="Kept out of real totals" />
      </section>
      <div className="split-7-5">
        <Card title={`Approved bookings by ${x.useWeeks ? 'week' : 'month'}`} sub="Short ranges switch to weeks automatically">
          <Bars data={x.trend.map((t) => ({ label: t.label, values: t.values }))} series={fac} label="Approved bookings by facility" format={(n) => String(Math.round(n))} labelEvery={Math.ceil(x.trend.length / 10)} />
        </Card>
        <Card title="Facility share">
          <Donut label="Facility share" center={num(x.approved)} sub="approved" items={x.facilityShare.map((f, i) => ({ label: f.label, value: f.value, color: fac[i].color }))} />
        </Card>
      </div>
      <Card title="Requests and outcomes by month" flush>
        <div className="table-wrap">
          <table className="table table--compact">
            <thead>
              <tr>
                <th>Month</th>
                <th className="t-num">Requests</th>
                <th className="t-num">Approved</th>
                <th className="t-num">Pending</th>
                <th className="t-num">Rejected</th>
              </tr>
            </thead>
            <tbody>
              {x.status.map((s) => (
                <tr key={s.label}>
                  <td>{s.label}</td>
                  <td className="t-num">{s.requests}</td>
                  <td className="t-num">{s.approved}</td>
                  <td className="t-num">{s.pending}</td>
                  <td className="t-num">{s.rejected}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid-2">
        <Card title="Equipment borrowed" sub="Units across non-cancelled bookings">
          {x.eqQty.length === 0 ? (
            <Empty icon="package" title="No equipment bookings in this range" action={<Link href="/admin/bookings?tab=inventory" className="btn btn-secondary btn-sm">Open inventory</Link>} />
          ) : (
            <HBars label="Equipment quantities" items={x.eqQty} format={num} color="var(--c4)" />
          )}
        </Card>
        <Card title="Equipment booking states" flush>
          <div className="table-wrap">
          <table className="table table--compact">
            <tbody>
              {x.eqStates.map((s) => (
                <tr key={s.state}>
                  <td>{s.state.replace(/_/g, ' ')}</td>
                  <td className="t-num">{s.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </Card>
      </div>
    </div>
  );
}

/* ---------- Feedback (A29) ---------- */
function FeedbackView({ r }: { r: Report }) {
  const f = r.feedback;
  const series = [
    { name: 'Suggestions', color: 'var(--c4)' },
    { name: 'Concerns', color: 'var(--c2)' },
    { name: 'Incidents', color: 'var(--c5)' },
  ];
  return (
    <div className="stack-lg">
      <section className="kpis">
        <Kpi label="Feedback items" value={num(f.total)} />
        <Kpi label="Open" value={num(f.open)} meta="new or in review" />
        <Kpi label="Incident reports" value={num(f.incidents)} />
        <Kpi label="Resolution rate" value={pct(f.resolutionRate)} />
      </section>
      <div className="split-7-5">
        <Card title="By month and type">
          {f.total === 0 ? <Empty icon="message" title="No feedback in this range" /> : <Bars data={f.monthly.map((m) => ({ label: m.label.split(' ')[0], values: m.values }))} series={series} label="Feedback by month and type" format={(n) => String(Math.round(n))} />}
          <Exact>
            <table className="table table--compact">
              <thead>
                <tr>
                  <th>Month</th>
                  {series.map((s) => (
                    <th key={s.name} className="t-num">
                      {s.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {f.monthly.map((m) => (
                  <tr key={m.label}>
                    <td>{m.label}</td>
                    {m.values.map((v, i) => (
                      <td key={i} className="t-num">
                        {v}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </Exact>
        </Card>
        <Card title="Handling status">
          <Donut
            label="Feedback by status"
            center={pct(f.resolutionRate)}
            sub="resolved"
            items={f.status.map((s) => ({ label: s.status === 'in_review' ? 'In review' : s.status === 'new' ? 'New' : 'Resolved', value: s.count, color: s.status === 'resolved' ? 'var(--c1)' : s.status === 'new' ? 'var(--c4)' : 'var(--c2)' }))}
          />
        </Card>
      </div>
    </div>
  );
}

/* ---------- Forecast (A30) ---------- */
function Forecast({ r }: { r: Report }) {
  const fc = r.forecast;
  const [all, setAll] = useState(false);
  if (fc.insufficient)
    return (
      <section className="card">
        <Empty icon="chart" title="Not enough history yet">
          The estimate needs at least four completed months. This is different from a forecast of zero.
        </Empty>
      </section>
    );
  const recent = fc.hist.slice(-12);
  const points = [...recent.map((h) => ({ label: fmtPeriod(h.m).replace(' 20', " '"), actual: h.amount })), ...fc.projection.map((p) => ({ label: fmtPeriod(p.m).replace(' 20', " '"), est: p.est, low: p.low, high: p.high }))];
  const rows = all ? fc.backtest : fc.backtest.slice(-6);
  return (
    <div className="stack-lg">
      <Notice tone="warn" icon="info">
        Estimates use a three-month moving average of completed months. They illustrate a likely range — they are not guaranteed receipts.
      </Notice>
      <section className="kpis kpis--5">
        <Kpi label="Next month" value={peso(Math.round(fc.next1))} meta={fmtPeriod(fc.projection[0].m)} />
        <Kpi label="Next 3 months" value={peso(Math.round(fc.next3))} />
        <Kpi label="Next 6 months" value={peso(Math.round(fc.next6))} />
        <Kpi label="Typical miss (MAE)" value={peso(Math.round(fc.mae))} meta="average absolute error" />
        <Kpi label="MAPE" value={pct(fc.mape, 1)} meta="average % error" />
      </section>
      <Card title="Actual vs estimate" sub="Last 12 completed months and the next 6">
        <LineChart points={points} label="Actual collections and forecast" labelEvery={2} />
      </Card>
      <Card
        title="Backtest"
        flush
        sub="How the same method would have done on past months"
        action={
          <Segmented
            name="bt"
            label="Backtest range"
            value={all ? 'all' : 'recent'}
            onChange={(v) => setAll(v === 'all')}
            options={[
              { value: 'recent', label: 'Recent 6' },
              { value: 'all', label: 'All' },
            ]}
          />
        }
      >
        <div className="table-wrap">
          <table className="table table--compact">
            <thead>
              <tr>
                <th>Month</th>
                <th className="t-num">Actual</th>
                <th className="t-num">Estimate</th>
                <th className="t-num">Error</th>
                <th className="t-num">% error</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.m}>
                  <td>{fmtPeriod(b.m)}</td>
                  <td className="t-num">{peso(b.actual)}</td>
                  <td className="t-num">{peso(Math.round(b.est))}</td>
                  <td className="t-num" style={{ color: b.err < 0 ? 'var(--bad)' : 'var(--ok)' }}>
                    {b.err < 0 ? '−' : '+'}
                    {peso(Math.abs(Math.round(b.err)))}
                  </td>
                  <td className="t-num">{b.pctErr === null ? '—' : pct(b.pctErr, 1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

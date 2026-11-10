'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { Bars } from '@/components/charts';
import { Icon } from '@/components/icons';
import { StreetBoard } from '@/components/tiles';
import { Avatar, Delta, Exact, Kpi, MethodBadge, PageHead } from '@/components/ui';
import { CUR, TODAY, addDays, addMonths, diffDays, lastDay, minStr, monthsBetween } from '@/lib/dates';
import { addressOf, bills, dueDateOf, dueFor, facility, homeowner, standing, sum } from '@/lib/domain';
import { METHOD_LABEL, fmtDateShort, fmtDayLong, fmtPeriod, fmtPeriodLong, fmtTimeRange, monthShort, num, peso, plural } from '@/lib/format';
import { useData } from '@/lib/data/provider';

/** A02 — what needs the treasurer today, then the money picture. */
export default function Dashboard() {
  const { db } = useData();
  const yr = TODAY.slice(0, 4);
  const due = dueDateOf(CUR);
  const d = useMemo(() => {
    const active = db.homeowners.filter((h) => h.status === 'active' && !h.archived);
    const pending = db.homeowners.filter((h) => h.status === 'pending').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const billable = active.filter((h) => h.duesStart && dueFor(h, CUR) > 0);
    const curOpen = billable
      .map((h) => ({ h, b: bills(db, h).find((b) => b.period === CUR) }))
      .filter((x) => x.b && x.b.remaining > 0);
    const paid = db.payments.filter((p) => p.status === 'paid' && p.paidAt);
    const mtd = sum(paid.filter((p) => p.paidAt! >= `${CUR}-01` && p.paidAt! <= TODAY), (p) => p.amount);
    const prevStart = `${addMonths(CUR, -1)}-01`;
    const prevEnd = minStr(addDays(prevStart, diffDays(`${CUR}-01`, TODAY)), lastDay(addMonths(CUR, -1)));
    const prev = sum(paid.filter((p) => p.paidAt! >= prevStart && p.paidAt! <= prevEnd), (p) => p.amount);
    const year = monthsBetween(`${yr}-01`, `${yr}-12`).map((m) => ({
      label: monthShort(m),
      period: m,
      values: [sum(paid.filter((p) => p.paidAt!.startsWith(m)), (p) => p.amount)],
      partial: m === CUR,
      future: m > CUR,
    }));
    const followups = active
      .map((h) => ({ h, s: standing(db, h) }))
      .filter((x) => x.s.balance > 0)
      .sort((a, b) => b.s.balance - a.s.balance)
      .slice(0, 3);
    const upcoming = db.reservations
      .filter((r) => r.status === 'approved' && r.date >= TODAY && !r.archived)
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
      .slice(0, 4);
    const recent = [...paid].sort((a, b) => (b.paidAt! + b.time).localeCompare(a.paidAt! + a.time)).slice(0, 5);
    const fresh = db.feedback.filter((f) => f.status === 'new' && !f.archived);
    return {
      active,
      pending,
      billable,
      curOpen,
      unpaidAmt: sum(curOpen, (x) => x.b!.remaining),
      coverage: billable.length ? Math.round(((billable.length - curOpen.length) / billable.length) * 100) : 0,
      mtd,
      prev,
      prevEnd,
      delta: prev ? ((mtd - prev) / prev) * 100 : null,
      year,
      ytd: sum(year, (y) => y.values[0]),
      followups,
      upcoming,
      recent,
      fresh,
      urgent: fresh.filter((f) => f.urgency === 'high').length,
    };
  }, [db, yr]);

  return (
    <div className="page">
      <PageHead
        eyebrow={fmtDayLong(TODAY)}
        title={`Good morning, ${db.admin.first}`}
        lede="Three things need you today. Everything else is on track."
        actions={
          <>
            <Link href="/admin/homeowners/new" className="btn btn-secondary">
              <Icon name="userPlus" /> Add homeowner
            </Link>
            <Link href="/admin/dues" className="btn btn-secondary">
              <Icon name="sliders" /> Manage dues
            </Link>
            <Link href="/admin/announcements?compose=1" className="btn btn-primary">
              <Icon name="megaphone" /> Post announcement
            </Link>
          </>
        }
      />

      <section className="attention" aria-label="Needs attention">
        <Link className="attn" href="/admin/applications">
          <span className="attn-n">{d.pending.length}</span>
          <span>
            <strong>Applications to verify</strong>
            <small>{d.pending.length ? `Oldest waiting ${diffDays(d.pending[0].createdAt, TODAY)} days` : 'Queue is clear'}</small>
          </span>
          <Icon name="chevronRight" />
        </Link>
        <Link className="attn attn--warn" href="/admin/homeowners?unpaid=1">
          <span className="attn-n">{d.curOpen.length}</span>
          <span>
            <strong>Unpaid for {fmtPeriod(CUR).split(' ')[0]}</strong>
            <small>
              {peso(d.unpaidAmt)} still open · {TODAY < due ? `due ${fmtDateShort(due)}` : TODAY === due ? 'due today' : `due since ${fmtDateShort(due)}`}
            </small>
          </span>
          <Icon name="chevronRight" />
        </Link>
        <Link className={d.urgent ? 'attn attn--bad' : 'attn'} href="/admin/feedback">
          <span className="attn-n">{d.fresh.length}</span>
          <span>
            <strong>New messages</strong>
            <small>{d.urgent ? `${plural(d.urgent, 'incident')} marked high urgency` : 'Suggestions and concerns'}</small>
          </span>
          <Icon name="chevronRight" />
        </Link>
      </section>

      <section className="kpis" aria-label="Key figures">
        <Kpi label="Homeowners" value={num(d.active.length)} meta={`${d.pending.length} pending · ${db.homeowners.filter((h) => h.status === 'inactive' && !h.archived).length} inactive`} href="/admin/homeowners" />
        <Kpi
          label="Collected this month"
          value={peso(d.mtd)}
          meta={
            <>
              <Delta value={d.delta} /> vs {peso(d.prev)} by {fmtDateShort(d.prevEnd)}
            </>
          }
          href="/admin/payments"
        />
        <Kpi label={`Unpaid · ${fmtPeriod(CUR)}`} value={peso(d.unpaidAmt)} meta={`${plural(d.curOpen.length, 'account')} not yet paid`} href="/admin/homeowners?unpaid=1" />
        <Kpi label="Bill coverage" value={`${d.coverage}%`} meta={`${d.billable.length - d.curOpen.length} of ${d.billable.length} households paid`}>
          <div className="meter" role="img" aria-label={`${d.coverage}% of households paid`}>
            <span style={{ width: `${d.coverage}%` }} />
          </div>
        </Kpi>
      </section>

      <div className="dash-grid">
        <div className="dash-main">
          <section className="card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Dues collected in {yr}</h2>
                <p className="card-sub">
                  {peso(d.ytd)} so far · {fmtPeriodLong(CUR).split(' ')[0]} is in progress (striped)
                </p>
              </div>
              <Link href="/admin/reports?view=collections" className="btn btn-ghost btn-sm">
                Open report <Icon name="arrowRight" />
              </Link>
            </div>
            <div className="card-body">
              <Bars data={d.year} series={[{ name: 'Collected', color: 'var(--c1)' }]} label={`Monthly dues collected in ${yr}`} tipFormat={peso} />
              <Exact>
                <table className="table table--compact">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="t-num">Collected</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.year.map((y) => (
                      <tr key={y.period}>
                        <td>
                          {fmtPeriod(y.period)} {y.partial && <span className="tag">to date</span>}
                        </td>
                        <td className="t-num">{y.future ? '—' : peso(y.values[0])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Exact>
            </div>
          </section>

          <section className="card">
            <div className="card-head">
              <div>
                <h2 className="card-title">Street board</h2>
                <p className="card-sub">Every house, coloured by dues standing. Select a tile to open the household.</p>
              </div>
            </div>
            <div className="card-body">
              <StreetBoard db={db} />
            </div>
          </section>
        </div>

        <aside className="dash-side">
          <section className="card">
            <div className="card-head">
              <h2 className="card-title">Follow up first</h2>
              <Link href="/admin/homeowners?unpaid=1&sort=balance" className="small">
                All unpaid
              </Link>
            </div>
            <ul className="list">
              {d.followups.map(({ h, s }) => (
                <li key={h.id}>
                  <Link href={`/admin/homeowners/${h.id}`} className="list-item">
                    <Avatar name={h.name} />
                    <span className="li-main">
                      <strong>{h.name}</strong>
                      <small>
                        {addressOf(h)} · {plural(s.open.length, 'month')} open
                      </small>
                    </span>
                    <span className="li-end">
                      <strong className="num">{peso(s.balance)}</strong>
                      <small>{s.streak >= 3 ? `${s.streak}-month streak` : 'balance'}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section className="card">
            <div className="card-head">
              <h2 className="card-title">Upcoming bookings</h2>
              <Link href="/admin/bookings" className="small">
                All bookings
              </Link>
            </div>
            <ul className="list">
              {d.upcoming.map((r) => (
                <li key={r.id} className="list-item">
                  <span className="datebox" aria-hidden="true">
                    <span>{fmtDateShort(r.date).split(' ')[0]}</span>
                    <strong>{fmtDateShort(r.date).split(' ')[1]}</strong>
                  </span>
                  <span className="li-main">
                    <strong>{facility(r.facility).name}</strong>
                    <small>
                      {fmtDateShort(r.date)} · {fmtTimeRange(r.start, r.end)}
                    </small>
                    <small>{r.residentName}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="card">
            <div className="card-head">
              <h2 className="card-title">Recent payments</h2>
              <Link href="/admin/payments" className="small">
                Payment register
              </Link>
            </div>
            <ul className="list">
              {d.recent.map((p) => (
                <li key={p.id} className="list-item">
                  <span className="li-main">
                    <strong>{homeowner(db, p.homeownerId)?.name}</strong>
                    <small>
                      {fmtPeriod(p.period)} · <MethodBadge method={p.method} label={METHOD_LABEL[p.method]} />
                    </small>
                  </span>
                  <span className="li-end">
                    <strong className="num">{peso(p.amount)}</strong>
                    <small>{fmtDateShort(p.paidAt!)}</small>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

'use client';

import { useMemo, useState } from 'react';
import { Icon, LogoMark } from '@/components/icons';
import { Crumbs, Notice } from '@/components/ui';
import { TODAY } from '@/lib/dates';
import { FACILITIES, standing, sum } from '@/lib/domain';
import { METHOD_LABEL, fmtDate, fmtPeriod, num, peso } from '@/lib/format';
import { useData } from '@/lib/data/provider';
import { STREETS, type Street } from '@/lib/types';

/** A32 — printable community summary (legacy report), using actual household rates. */
export default function CommunitySummary() {
  const { db } = useData();
  const [from, setFrom] = useState(() => `${TODAY.slice(0, 4)}-01-01`);
  const [to, setTo] = useState(TODAY);
  const [street, setStreet] = useState<Street | 'all'>('all');
  const s = useMemo(() => {
    const inS = (st: Street) => street === 'all' || st === street;
    const hs = db.homeowners.filter((h) => !h.archived && inS(h.street));
    const active = hs.filter((h) => h.status === 'active');
    const pays = db.payments.filter((p) => p.status === 'paid' && p.paidAt! >= from && p.paidAt! <= to && hs.some((h) => h.id === p.homeownerId));
    const res = db.reservations.filter((r) => r.date >= from && r.date <= to && hs.some((h) => h.id === r.homeownerId));
    const fb = db.feedback.filter((f) => f.createdAt.slice(0, 10) >= from && f.createdAt.slice(0, 10) <= to && hs.some((h) => h.id === f.homeownerId));
    const balances = active.map((h) => ({ h, b: standing(db, h).balance }));
    const byStreet = STREETS.filter(inS).map((st) => {
      const xs = hs.filter((h) => h.street === st);
      const bs = balances.filter((x) => x.h.street === st);
      return {
        st,
        households: xs.filter((h) => h.status !== 'pending').length,
        active: xs.filter((h) => h.status === 'active').length,
        unpaid: bs.filter((x) => x.b > 0).length,
        outstanding: sum(bs, (x) => x.b),
        collected: sum(pays.filter((p) => xs.some((h) => h.id === p.homeownerId)), (p) => p.amount),
      };
    });
    const regs = new Map<string, number>();
    for (const h of hs) if (h.createdAt >= from && h.createdAt <= to) regs.set(h.createdAt.slice(0, 7), (regs.get(h.createdAt.slice(0, 7)) ?? 0) + 1);
    const methods = new Map<string, number>();
    for (const p of pays) methods.set(METHOD_LABEL[p.method], (methods.get(METHOD_LABEL[p.method]) ?? 0) + p.amount);
    return {
      metrics: [
        ['Households on roster', num(hs.filter((h) => h.status !== 'pending').length)],
        ['Active', num(active.length)],
        ['Inactive', num(hs.filter((h) => h.status === 'inactive').length)],
        ['Pending applications', num(hs.filter((h) => h.status === 'pending').length)],
        ['Outstanding dues (actual rates)', peso(sum(balances, (x) => x.b))],
        ['Dues collected', peso(sum(pays, (p) => p.amount))],
        ['Approved reservations', num(res.filter((r) => r.status === 'approved').length)],
        ['Feedback received', num(fb.length)],
        ['Feedback still open', num(fb.filter((f) => f.status !== 'resolved').length)],
      ],
      byStreet,
      facilities: FACILITIES.map((f) => ({ name: f.name, approved: res.filter((r) => r.facility === f.id && r.status === 'approved').length, pending: res.filter((r) => r.facility === f.id && r.status === 'pending').length, rejected: res.filter((r) => r.facility === f.id && r.status === 'rejected').length })),
      fbTypes: (['suggestion', 'concern', 'incident'] as const).map((t) => ({ t, n: fb.filter((f) => f.type === t).length, open: fb.filter((f) => f.type === t && f.status !== 'resolved').length })),
      methods: [...methods.entries()].sort((a, b) => b[1] - a[1]),
      regs: [...regs.entries()].sort(),
    };
  }, [db, from, to, street]);

  return (
    <div className="page">
      <div className="no-print">
        <Crumbs items={[{ label: 'Reports', href: '/admin/reports' }, { label: 'Community summary' }]} />
      </div>
      <title>Community summary · Manuela 4B</title>
      <section className="card no-print" style={{ marginBottom: 20 }}>
        <div className="filters-panel">
          <div className="field">
            <label className="field-label" htmlFor="s-from">
              From
            </label>
            <input id="s-from" className="input" type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="s-to">
              To
            </label>
            <input id="s-to" className="input" type="date" min={from} max={TODAY} value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
          <div className="field">
            <label className="field-label" htmlFor="s-street">
              Street
            </label>
            <select id="s-street" className="select" value={street} onChange={(e) => setStreet(e.target.value as Street | 'all')}>
              <option value="all">All streets</option>
              {STREETS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </div>
          <span className="grow" />
          <button type="button" className="btn btn-primary" onClick={() => window.print()}>
            <Icon name="printer" /> Print / Save PDF
          </button>
        </div>
      </section>

      <article className="card">
        <div className="card-body stack-lg">
          <header className="row row-between" style={{ alignItems: 'flex-start', borderBottom: '2px solid var(--ink)', paddingBottom: 16 }}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <LogoMark />
              <div>
                <h1 style={{ fontSize: 22 }}>Community summary</h1>
                <p className="muted small">
                  Manuela 4B Homeowners Association · {fmtDate(from)} – {fmtDate(to)} · {street === 'all' ? 'All streets' : `${street} St.`}
                </p>
              </div>
            </div>
            <p className="small muted">Prepared {fmtDate(TODAY)}</p>
          </header>
          <div className="stat-grid stat-grid--3">
            {s.metrics.map(([label, value]) => (
              <div className="stat" key={label}>
                <div className="stat-label">{label}</div>
                <div className="stat-value">{value}</div>
              </div>
            ))}
          </div>
          <Notice tone="plain" icon="info">
            Outstanding dues use each household&apos;s actual monthly rate (the legacy report assumed ₱250 for everyone).
          </Notice>
          <section>
            <h2>By street</h2>
            <div className="table-wrap mt-8">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>Street</th>
                    <th className="t-num">Households</th>
                    <th className="t-num">Active</th>
                    <th className="t-num">With balance</th>
                    <th className="t-num">Outstanding</th>
                    <th className="t-num">Collected</th>
                  </tr>
                </thead>
                <tbody>
                  {s.byStreet.map((r) => (
                    <tr key={r.st}>
                      <td>{r.st}</td>
                      <td className="t-num">{r.households}</td>
                      <td className="t-num">{r.active}</td>
                      <td className="t-num">{r.unpaid}</td>
                      <td className="t-num">{peso(r.outstanding)}</td>
                      <td className="t-num">{peso(r.collected)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          <div className="grid-2">
            <section>
              <h2>Reservations by facility</h2>
              <div className="table-wrap mt-8">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>Facility</th>
                    <th className="t-num">Approved</th>
                    <th className="t-num">Pending</th>
                    <th className="t-num">Rejected</th>
                  </tr>
                </thead>
                <tbody>
                  {s.facilities.map((f) => (
                    <tr key={f.name}>
                      <td>{f.name}</td>
                      <td className="t-num">{f.approved}</td>
                      <td className="t-num">{f.pending}</td>
                      <td className="t-num">{f.rejected}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </section>
            <section>
              <h2>Feedback by type</h2>
              <div className="table-wrap mt-8">
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th className="t-num">Received</th>
                    <th className="t-num">Open</th>
                  </tr>
                </thead>
                <tbody>
                  {s.fbTypes.map((f) => (
                    <tr key={f.t}>
                      <td style={{ textTransform: 'capitalize' }}>{f.t}</td>
                      <td className="t-num">{f.n}</td>
                      <td className="t-num">{f.open}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </section>
            <section>
              <h2>Payment methods</h2>
              <div className="table-wrap mt-8">
              <table className="table table--compact">
                <tbody>
                  {s.methods.map(([m, a]) => (
                    <tr key={m}>
                      <td>{m}</td>
                      <td className="t-num">{peso(a)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            </section>
            <section>
              <h2>New registrations</h2>
              <div className="table-wrap mt-8">
              <table className="table table--compact">
                <tbody>
                  {s.regs.length === 0 ? (
                    <tr>
                      <td className="muted">None in this range</td>
                    </tr>
                  ) : (
                    s.regs.map(([m, n]) => (
                      <tr key={m}>
                        <td>{fmtPeriod(m)}</td>
                        <td className="t-num">{n}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
              </div>
            </section>
          </div>
        </div>
      </article>
    </div>
  );
}

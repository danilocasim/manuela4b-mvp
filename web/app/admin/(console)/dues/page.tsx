'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Dialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { Avatar, Empty, Kpi, Notice, PageHead, Pager, paginate } from '@/components/ui';
import { setMonthlyDues } from '@/lib/actions/admin';
import { useAction, useData } from '@/lib/data/provider';
import { CUR, addMonths } from '@/lib/dates';
import { DEFAULT_DUE, addressOf, dueFor, nextRate } from '@/lib/domain';
import { fmtPeriod, fmtPeriodLong, peso, plural } from '@/lib/format';
import { STREETS, type Street } from '@/lib/types';

/** A17 — per-household rate manager with cross-page unsaved-change review. */
export default function DuesSettings() {
  const { db } = useData();
  const { run, pending } = useAction();
  const [q, setQ] = useState('');
  const [street, setStreet] = useState<Street | 'all'>('all');
  const [page, setPage] = useState(1);
  const [edits, setEdits] = useState<Record<number, string>>({});
  const [review, setReview] = useState(false);

  const roster = useMemo(() => db.homeowners.filter((h) => h.status !== 'pending' && !h.archived).sort((a, b) => STREETS.indexOf(a.street) - STREETS.indexOf(b.street) || Number(a.house) - Number(b.house)), [db]);
  const rows = roster.filter((h) => (street === 'all' || h.street === street) && (!q || `${h.name} ${h.house} ${h.street}`.toLowerCase().includes(q.toLowerCase())));
  const pg = paginate(rows, page, 10);
  const changes = Object.entries(edits)
    .map(([id, v]) => {
      const h = roster.find((x) => x.id === Number(id))!;
      const n = v.trim() === '' ? NaN : Number(v);
      return { h, raw: v, value: n, valid: Number.isFinite(n) && n >= 0 };
    })
    .filter((c) => c.h && c.value !== c.h.monthlyDue);
  const invalid = changes.filter((c) => !c.valid);
  const custom = roster.filter((h) => h.monthlyDue !== DEFAULT_DUE && h.monthlyDue > 0).length;
  const exempt = roster.filter((h) => h.monthlyDue === 0).length;

  const save = async () => {
    if (!(await run(() => setMonthlyDues(changes.map((c) => ({ id: c.h.id, due: c.raw.trim() }))), `Saved ${plural(changes.length, 'rate change')}`))) return;
    setEdits({});
    setReview(false);
  };

  return (
    <div className="page">
      <PageHead eyebrow="Households" title="Dues & rates" lede="Each household has its own monthly rate. Edit across pages, then review everything before saving." />
      <section className="kpis kpis--3">
        <Kpi label="Default rate" value={peso(DEFAULT_DUE)} meta={`${roster.length - custom - exempt} households · due every 10th`} />
        <Kpi label="Custom rates" value={custom} meta="Approved lot-size or arrangement exceptions" />
        <Kpi label="Exempt" value={exempt} meta="₱0 — no bills are generated" />
      </section>

      <section className="card">
        <div className="toolbar">
          <div className="input-wrap">
            <Icon name="search" />
            <input className="input" type="search" placeholder="Search name or house no." aria-label="Search households" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
          </div>
          <select className="select" aria-label="Street" value={street} onChange={(e) => (setStreet(e.target.value as Street | 'all'), setPage(1))}>
            <option value="all">All streets</option>
            {STREETS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
        {pg.total === 0 ? (
          <Empty icon="search" title="No households match" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Household</th>
                  <th className="hide-sm">Address</th>
                  <th className="t-num">Current</th>
                  <th>New monthly due</th>
                </tr>
              </thead>
              <tbody>
                {pg.items.map((h) => {
                  const v = edits[h.id] ?? String(h.monthlyDue);
                  const n = Number(v);
                  const bad = v.trim() === '' || !Number.isFinite(n) || n < 0;
                  const changed = edits[h.id] !== undefined && (bad || n !== h.monthlyDue);
                  return (
                    <tr key={h.id}>
                      <td>
                        <Link href={`/admin/homeowners/${h.id}`} className="person">
                          <Avatar name={h.name} size="sm" />
                          <span>
                            <strong>{h.name}</strong>
                            <small className="hide-sm">{h.status === 'inactive' ? 'Inactive' : h.ownership}</small>
                          </span>
                        </Link>
                      </td>
                      <td className="hide-sm nowrap">{addressOf(h)}</td>
                      <td className="t-num">
                        {dueFor(h, CUR) ? peso(dueFor(h, CUR)) : <span className="muted">Exempt</span>}
                        {nextRate(h) && <small className="muted">{`${nextRate(h)!.due ? peso(nextRate(h)!.due) : 'Exempt'} from ${fmtPeriod(nextRate(h)!.from)}`}</small>}
                      </td>
                      <td>
                        <div className={changed ? 'input-wrap rate-input is-changed' : 'input-wrap rate-input'}>
                          <span className="input-prefix">₱</span>
                          <input
                            className="input num"
                            inputMode="decimal"
                            aria-label={`New monthly due for ${h.name}`}
                            aria-invalid={bad || undefined}
                            value={v}
                            onChange={(e) => setEdits((s) => ({ ...s, [h.id]: e.target.value }))}
                          />
                        </div>
                        {bad && <span className="field-error tiny">Enter ₱0 or more</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="card-foot">
          <Pager {...pg} onPage={setPage} noun="households" />
        </div>
      </section>

      {changes.length > 0 && (
        <div className="change-bar" role="status">
          <span>
            <strong>{plural(changes.length, 'unsaved change')}</strong>
            {invalid.length > 0 && <span style={{ color: '#ffd38a' }}> · {invalid.length} need fixing</span>}
          </span>
          <div className="row">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEdits({})}>
              Discard
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setReview(true)}>
              Review & save
            </button>
          </div>
        </div>
      )}

      {review && (
        <Dialog
          title="Review rate changes"
          description="Changes from every page of the list."
          onClose={() => setReview(false)}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => setReview(false)}>
                Keep editing
              </button>
              <button type="button" className="btn btn-primary" onClick={save} disabled={invalid.length > 0 || pending}>
                Save {plural(changes.length, 'change')}
              </button>
            </>
          }
        >
          <div className="stack">
            {invalid.length > 0 && <Notice tone="bad">Fix {plural(invalid.length, 'invalid rate')} before saving. Rates must be a number ₱0 or above.</Notice>}
            <div className="table-wrap" style={{ border: '1px solid var(--line)', borderRadius: 10 }}>
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>Household</th>
                    <th className="t-num">From</th>
                    <th className="t-num">To</th>
                  </tr>
                </thead>
                <tbody>
                  {changes.map((c) => (
                    <tr key={c.h.id}>
                      <td>
                        {c.h.name}
                        <small>{addressOf(c.h)}</small>
                      </td>
                      <td className="t-num">{peso(c.h.monthlyDue)}</td>
                      <td className="t-num">{c.valid ? <strong>{c.value === 0 ? 'Exempt' : peso(c.value)}</strong> : <span className="pill pill--bad">“{c.raw}”</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="small muted">
              New rates start in {fmtPeriodLong(addMonths(CUR, 1))}. {fmtPeriodLong(CUR)} and earlier months keep the rate they were billed at. Each change is logged on the household&apos;s activity history.
            </p>
          </div>
        </Dialog>
      )}
    </div>
  );
}

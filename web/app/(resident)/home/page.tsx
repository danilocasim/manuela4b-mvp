'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Icon } from '@/components/icons';
import { ReceiptDialog, type ReceiptSource } from '@/components/receipt';
import { LedgerLegend, MonthLedger } from '@/components/tiles';
import { Empty, MethodBadge, PageHead, StatusPill } from '@/components/ui';
import { CUR, TODAY } from '@/lib/dates';
import { addressOf, eqItemsLabel, facility, me, resPay, standing } from '@/lib/domain';
import { METHOD_LABEL, fmtDateShort, fmtDayLong, fmtPeriod, fmtPeriodLong, fmtRelative, fmtTimeRange, peso } from '@/lib/format';
import { useData } from '@/lib/data/provider';

/** C06 — the resident's household at a glance. */
export default function ResidentHome() {
  const { db } = useData();
  const [receipt, setReceipt] = useState<ReceiptSource | null>(null);
  const h = me(db);
  const s = useMemo(() => standing(db, h), [db, h]);
  const bookings = db.reservations.filter((r) => r.homeownerId === h.id && r.date >= TODAY && r.status !== 'rejected').sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const eq = db.eqBookings.filter((b) => b.homeownerId === h.id && ['pending_payment', 'confirmed', 'checked_out', 'cancel_requested', 'payment_review'].includes(b.state));
  const pays = db.payments.filter((p) => p.homeownerId === h.id && p.status === 'paid' && !p.residentArchived).sort((a, b) => (b.paidAt! + b.time).localeCompare(a.paidAt! + a.time)).slice(0, 3);
  const news = db.announcements.filter((a) => !a.archived).sort((a, b) => b.postedAt.localeCompare(a.postedAt)).slice(0, 3);
  const fb = db.feedback.filter((f) => f.homeownerId === h.id && !f.residentArchived).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 2);
  const openNames = s.open.map((b) => fmtPeriodLong(b.period).split(' ')[0]);

  return (
    <div className="page">
      <PageHead eyebrow={fmtDayLong(TODAY)} title={`Hi, ${h.first.split(' ')[0]}`} lede={`Your household at ${addressOf(h)}`} />

      <section className="card card--accent balance-hero" aria-labelledby="bal-label">
        <div>
          <p className="label" id="bal-label">
            Dues balance
          </p>
          <p className="amount">{peso(s.balance)}</p>
          <p>
            {s.balance
              ? `${openNames.length > 1 ? `${openNames.slice(0, -1).join(', ')} and ${openNames.at(-1)}` : openNames[0]} ${openNames.length > 1 ? 'are' : 'is'} open. ${s.open.some((b) => b.period === CUR) ? `${fmtPeriodLong(CUR).split(' ')[0]} is due today.` : ''}`
              : `You're settled through ${fmtPeriodLong(CUR)}. Thank you!`}
          </p>
          <MonthLedger bills={s.bills} years={1} compact />
          <div className="mt-8">
            <LedgerLegend dark />
          </div>
        </div>
        <div className="stack-sm" style={{ alignItems: 'stretch' }}>
          {s.balance > 0 && (
            <Link href="/dues?pay=1" className="btn btn-primary btn-lg">
              <Icon name="wallet" /> Pay {peso(s.open[0].remaining)} for {fmtPeriod(s.open[0].period)}
            </Link>
          )}
          <Link href="/dues" className="btn btn-lg" style={{ color: '#fff', border: '1px solid rgba(255,255,255,.25)' }}>
            Dues & receipts
          </Link>
        </div>
      </section>

      <div className="grid-2 mt-24">
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Coming up</h2>
            <Link href="/reserve" className="small">
              Reserve
            </Link>
          </div>
          {bookings.length + eq.length === 0 ? (
            <Empty icon="calendar" title="Nothing booked" action={<Link href="/reserve" className="btn btn-secondary btn-sm">Reserve the Court or Clubhouse</Link>} />
          ) : (
            <ul className="list">
              {bookings.map((r) => (
                <li key={r.id} className="list-item">
                  <span className="datebox" aria-hidden="true">
                    <span>{fmtDateShort(r.date).split(' ')[0]}</span>
                    <strong>{fmtDateShort(r.date).split(' ')[1]}</strong>
                  </span>
                  <span className="li-main">
                    <strong>{facility(r.facility).name}</strong>
                    <small>
                      {fmtTimeRange(r.start, r.end)} · {r.purpose}
                    </small>
                  </span>
                  <span className="li-end">
                    {r.status === 'pending' && resPay(r) === 'unpaid' ? <span className="pill pill--warn">Pay to confirm</span> : <StatusPill kind="res" value={r.status} />}
                  </span>
                </li>
              ))}
              {eq.map((b) => (
                <li key={'e' + b.id}>
                  <Link href="/equipment" className="list-item">
                    <span className="li-icon li-icon--info">
                      <Icon name="package" />
                    </span>
                    <span className="li-main">
                      <strong>{eqItemsLabel(b)}</strong>
                      <small>
                        {fmtDateShort(b.start)} – {fmtDateShort(b.end)} · {b.ref}
                      </small>
                    </span>
                    <StatusPill kind="eqState" value={b.state} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" id="announcements">
          <div className="card-head">
            <h2 className="card-title">Announcements</h2>
            <Link href="/profile#updates" className="small">
              All updates
            </Link>
          </div>
          {news.length === 0 ? (
            <Empty icon="megaphone" title="No announcements" />
          ) : (
            news.map((a) => (
              <article key={a.id} className="ann">
                <h3>{a.title}</h3>
                <p>{a.body}</p>
                <small>
                  {a.postedBy} · {fmtRelative(a.postedAt)}
                </small>
              </article>
            ))
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Recent payments</h2>
            <Link href="/dues" className="small">
              All receipts
            </Link>
          </div>
          {pays.length === 0 ? (
            <Empty icon="receipt" title="No payments yet" />
          ) : (
            <ul className="list">
              {pays.map((p) => (
                <li key={p.id} className="list-item">
                  <span className="li-icon li-icon--brand">
                    <Icon name="receipt" />
                  </span>
                  <span className="li-main">
                    <strong>{fmtPeriodLong(p.period)}</strong>
                    <small>
                      {fmtDateShort(p.paidAt!)} · <MethodBadge method={p.method} label={METHOD_LABEL[p.method]} />
                    </small>
                  </span>
                  <span className="li-end num strong">{peso(p.amount)}</span>
                  <button type="button" className="icon-btn icon-btn-sm" aria-label={`Receipt for ${fmtPeriod(p.period)}`} onClick={() => setReceipt({ kind: 'dues', id: p.id })}>
                    <Icon name="printer" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">Your feedback</h2>
            <Link href="/feedback" className="small">
              Report or suggest
            </Link>
          </div>
          {fb.length === 0 ? (
            <Empty icon="message" title="Nothing submitted" />
          ) : (
            <ul className="list">
              {fb.map((f) => (
                <li key={f.id}>
                  <Link href={`/feedback?id=${f.id}`} className="list-item">
                    <span className="li-main">
                      <strong>{f.subject}</strong>
                      <small>{f.reply ? `HOA replied ${fmtRelative(f.repliedAt!)}` : `Sent ${fmtRelative(f.createdAt)}`}</small>
                    </span>
                    <StatusPill kind="feedback" value={f.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      {receipt && <ReceiptDialog source={receipt} onClose={() => setReceipt(null)} />}
    </div>
  );
}

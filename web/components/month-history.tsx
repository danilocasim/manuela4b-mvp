'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { Dialog } from '@/components/dialog';
import { Icon, type IconName } from '@/components/icons';
import { ReceiptDialog, type ReceiptSource } from '@/components/receipt';
import { LedgerLegend, MonthLedger } from '@/components/tiles';
import { MethodBadge, Pill, StatusPill } from '@/components/ui';
import { useData } from '@/lib/data/provider';
import { CUR } from '@/lib/dates';
import { eqItemsLabel, facility, timeline, type Bill, type TimelineItem } from '@/lib/domain';
import { METHOD_LABEL, fmtDate, fmtPeriodLong, fmtStamp, fmtTimeRange, peso } from '@/lib/format';
import type { EqBooking, Homeowner, Payment, Reservation } from '@/lib/types';

export interface MonthHistorySample {
  homeownerId: number;
  bill: Bill;
  duesPayments: Payment[];
  reservations: Reservation[];
  rentals: EqBooking[];
  events: TimelineItem[];
}

/** Month drill-down for either portal, using only the selected household's records. */
export function MonthHistory({ h, bills, payments, activity, sample, compact }: { h: Homeowner; bills: Bill[]; payments?: Payment[]; activity?: TimelineItem[]; sample?: MonthHistorySample; compact?: boolean }) {
  const { db, role } = useData();
  const [period, setPeriod] = useState<string | null>(null);
  const { spaces, equipment, ownPayments, events, startYear } = useMemo(() => {
    const spaces = db.reservations.filter((r) => r.homeownerId === h.id);
    const equipment = db.eqBookings.filter((b) => b.homeownerId === h.id);
    const ownPayments = payments ?? db.payments.filter((p) => p.homeownerId === h.id)
      .sort((a, b) => ((b.paidAt ?? '') + b.time).localeCompare((a.paidAt ?? '') + a.time));
    const events = activity ?? timeline(db, h);
    let first = events.at(-1)?.at.slice(0, 7) ?? CUR;
    for (const p of ownPayments) if (p.period < first) first = p.period;
    for (const r of spaces) if (r.date.slice(0, 7) < first) first = r.date.slice(0, 7);
    for (const b of equipment) if (b.start.slice(0, 7) < first) first = b.start.slice(0, 7);
    return { spaces, equipment, ownPayments, events, startYear: Number(first.slice(0, 4)) };
  }, [activity, payments, db, h]);

  const ledger = <MonthLedger bills={bills} startYear={startYear} years={compact ? 1 : undefined} compact={compact} onSelect={setPeriod} />;
  return (
    <>
      {compact ? (
        <>
          {ledger}
          <div className="mt-8"><LedgerLegend dark /></div>
        </>
      ) : (
        <section className="card mt-16" id="month-history">
          <div className="card-head">
            <div>
              <h2 className="card-title">{role === 'resident' ? 'Monthly history' : 'Dues ledger'}</h2>
              <p className="card-sub">Select a month to see dues, payments, bookings and activity. Tile colors show dues status.</p>
            </div>
            <LedgerLegend />
          </div>
          <div className="card-body">{ledger}</div>
        </section>
      )}
      {period && (
        <HistoryDrawer period={period} name={h.name} bill={bills.find((b) => b.period === period)} payments={ownPayments}
          spaces={spaces} equipment={equipment} activity={events} resident={role === 'resident'}
          sample={role === 'admin' && sample?.bill.period === period ? sample : undefined} onClose={() => setPeriod(null)} />
      )}
    </>
  );
}

function HistoryDrawer({ period, name, bill, payments, spaces, equipment, activity, resident, sample, onClose }: {
  period: string;
  name: string;
  bill: Bill | undefined;
  payments: Payment[];
  spaces: Reservation[];
  equipment: EqBooking[];
  activity: TimelineItem[];
  resident: boolean;
  sample?: MonthHistorySample;
  onClose: () => void;
}) {
  const [receipt, setReceipt] = useState<ReceiptSource | null>(null);
  const [showSample, setShowSample] = useState<boolean | null>(null);
  const applied = payments.filter((p) => p.period === period);
  const coveredIds = new Set(applied.map((p) => p.id));
  const booked = spaces.filter((r) => r.date.startsWith(period)).sort((a, b) => b.date.localeCompare(a.date) || b.start - a.start);
  const borrowed = equipment.filter((b) => b.start.slice(0, 7) <= period && b.end.slice(0, 7) >= period).sort((a, b) => b.start.localeCompare(a.start));
  const recordedEvents = activity.filter((t) => t.at.startsWith(period) && t.kind !== 'booking' && (t.paymentId === undefined || !coveredIds.has(t.paymentId)));
  const hasHistory = Boolean(bill || applied.length || booked.length || borrowed.length || recordedEvents.length);
  const showingSample = Boolean(sample && (showSample ?? !hasHistory));
  const preview = showingSample ? sample : undefined;
  const shownBill = preview?.bill ?? bill;
  const duesPayments = preview?.duesPayments ?? applied;
  const reservations = preview?.reservations ?? booked;
  const rentals = preview?.rentals ?? borrowed;
  const events = preview?.events ?? recordedEvents;

  return (
    <>
      <Dialog title={`${fmtPeriodLong(period)} history`} description={name} drawer onClose={onClose}>
        <div className="month-history stack">
          {sample && (
            <div className="row row-wrap row-between">
              {showingSample && <Pill tone="neutral">Staging preview</Pill>}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowSample(!showingSample)}>
                {showingSample ? 'Show recorded history' : 'Preview September history'}
              </button>
            </div>
          )}
          <section className="stack-sm">
            <div className="row row-wrap row-between">
              <h3>Monthly dues</h3>
              {shownBill && <StatusPill kind="bill" value={shownBill.status} />}
            </div>
            {shownBill ? (
              <dl className="dl">
                <dt>Billed</dt><dd className="num">{peso(shownBill.due)}</dd>
                <dt>Paid toward month</dt><dd className="num">{peso(shownBill.paid)}</dd>
                <dt>Remaining</dt><dd className="num strong">{peso(shownBill.remaining)}</dd>
              </dl>
            ) : <p className="small muted">No dues billed for this month.</p>}
            {resident && (
              <div className="row">
                <Link className="btn btn-secondary" href={`/feedback?duesMonth=${period}`}>
                  <Icon name="message" /> Ask the HOA to review dues
                </Link>
              </div>
            )}
          </section>
          <section className="stack-sm">
            <div><h3>Dues payments & receipts</h3><p className="small muted">Payments applied to {fmtPeriodLong(period)}, even if paid on a different date.</p></div>
            {duesPayments.length === 0 ? <p className="small muted">No payments recorded for this month.</p> : (
              <ul className="list">
                {duesPayments.map((p) => (
                  <li className="list-item" key={p.id}>
                    <span className="li-main">
                      <strong>{peso(p.amount)} {(resident ? p.residentArchived : p.archived) && <span className="tag">archived</span>}</strong>
                      <small>{p.status === 'paid' ? `${fmtDate(p.paidAt)} · ${p.receipt}` : 'Checkout not confirmed'} · <MethodBadge method={p.method} label={METHOD_LABEL[p.method]} /></small>
                    </span>
                    {p.status === 'paid' && p.paidAt && <ReceiptButton no={p.receipt} onClick={() => setReceipt(showingSample ? { kind: 'dues', sample: p } : { kind: 'dues', id: p.id })} />}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="stack-sm">
            <div><h3>Reservations & equipment</h3><p className="small muted">By scheduled date, including equipment booked across months.</p></div>
            {reservations.length === 0 && rentals.length === 0 ? <p className="small muted">No bookings scheduled in this month.</p> : (
              <ul className="list">
                {reservations.map((r) => (
                  <li className="list-item" key={`venue-${r.id}`}>
                    <div className="li-main">
                      <strong>{facility(r.facility).name} {r.archived && <span className="tag">archived</span>}</strong>
                      <small>{r.ref} · {fmtDate(r.date)} · {fmtTimeRange(r.start, r.end)}</small>
                      <small>{peso(r.paid)} paid of {peso(r.total)}</small>
                      <StatusPill kind="res" value={r.status} />
                    </div>
                    {r.paidAt && r.receipt && <ReceiptButton no={r.receipt} onClick={() => setReceipt(showingSample ? { kind: 'facility', sample: r } : { kind: 'facility', id: r.id })} />}
                  </li>
                ))}
                {rentals.map((b) => (
                  <li className="list-item" key={`equipment-${b.id}`}>
                    <div className="li-main">
                      <strong>{eqItemsLabel(b)}</strong>
                      <small>{b.ref} · {fmtDate(b.start)}{b.end !== b.start && ` – ${fmtDate(b.end)}`}{b.total > 0 && ` · ${peso(b.total)}`}</small>
                      <div className="row row-wrap"><StatusPill kind="eqState" value={b.state} /><StatusPill kind="eqFinance" value={b.finance} /></div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="stack-sm">
            <h3>Other activity</h3>
            {events.length === 0 ? <p className="small muted">No other activity recorded in this month.</p> : (
              <ol className="timeline">
                {events.map((t) => {
                  const { paymentId } = t;
                  return (
                    <li className="tl-item" key={t.id}>
                      <span className={`tl-icon tl-icon--${t.kind}`}><Icon name={t.icon as IconName} /></span>
                      <div className="tl-body">
                        <strong>{t.title}</strong>
                        <small>{[fmtStamp(t.at), t.detail, t.actor].filter(Boolean).join(' · ')}</small>
                      </div>
                      {paymentId !== undefined && <ReceiptButton no={t.title} onClick={() => setReceipt({ kind: 'dues', id: paymentId })} />}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </Dialog>
      {receipt && <ReceiptDialog source={receipt} onClose={() => setReceipt(null)} />}
    </>
  );
}

function ReceiptButton({ no, onClick }: { no: string; onClick: () => void }) {
  return (
    <button type="button" className="icon-btn" aria-label={`Receipt: ${no}`} title="View receipt" onClick={(event) => { event.currentTarget.focus(); onClick(); }}>
      <Icon name="printer" />
    </button>
  );
}

'use client';

import { useMemo, useState } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { usePayFlow } from '@/components/pay-flow';
import { ActionButton } from '@/components/progress';
import { ReceiptDialog } from '@/components/receipt';
import { Empty, Field, Notice, PageHead, Segmented, StatusPill } from '@/components/ui';
import { TODAY, addMonths, daysInMonth, nowHour, pad, toDate } from '@/lib/dates';
import { CLOSE_HOUR, EVENING_FROM, FACILITIES, OPEN_HOUR, RATE_DAY, RATE_EVENING, busyHours, facility, me, priceOf, priceSegments, resPay } from '@/lib/domain';
import { fmtDate, fmtDateShort, fmtDayLong, fmtHour, fmtPeriodLong, fmtTimeRange, peso } from '@/lib/format';
import { createReservation } from '@/lib/actions/resident';
import { useAction, useData } from '@/lib/data/provider';
import type { FacilityId, Reservation } from '@/lib/types';

const ICON: Record<FacilityId, IconName> = { court: 'court', tennis: 'tennis', clubhouse: 'building' };

/** C14–C16 — availability calendar, hour slots, pricing, full payment, my bookings. */
export default function Reserve() {
  const { db } = useData();
  const { run, pending } = useAction();
  const pay = usePayFlow();
  const h = me(db);
  const [fac, setFac] = useState<FacilityId>('clubhouse');
  const [month, setMonth] = useState(TODAY.slice(0, 7));
  const [date, setDate] = useState(TODAY);
  const [sel, setSel] = useState<{ start: number; end: number } | null>(null);
  const [method, setMethod] = useState<'gcash' | 'maya'>('gcash');
  const [purpose, setPurpose] = useState('');
  const [receipt, setReceipt] = useState<number | null>(null);

  const hours = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, i) => OPEN_HOUR + i);
  const busy = useMemo(() => busyHours(db, fac, date), [db, fac, date]);
  const lastMonth = addMonths(TODAY.slice(0, 7), 3);
  const isPast = (hh: number) => date === TODAY && hh <= nowHour();

  const days = useMemo(() => {
    const first = toDate(`${month}-01`);
    const lead = (first.getDay() + 6) % 7;
    const n = daysInMonth(month);
    return { lead, list: Array.from({ length: n }, (_, i) => `${month}-${pad(i + 1)}`) };
  }, [month]);
  const freeRatio = (d: string) => {
    const b = busyHours(db, fac, d);
    return (hours.length - b.size) / hours.length;
  };

  const pick = (hh: number) => {
    if (busy.has(hh) || isPast(hh)) return;
    if (!sel) return setSel({ start: hh, end: hh + 1 });
    if (hh >= sel.start && hh < sel.end) return setSel(sel.end - sel.start === 1 ? null : { start: sel.start, end: hh + 1 });
    if (hh >= sel.end) {
      for (let k = sel.end; k <= hh; k++) if (busy.has(k)) return setSel({ start: hh, end: hh + 1 });
      return setSel({ start: sel.start, end: hh + 1 });
    }
    setSel({ start: hh, end: hh + 1 });
  };

  const total = sel ? priceOf(sel.start, sel.end) : 0;
  const seg = sel ? priceSegments(sel.start, sel.end) : { day: 0, eve: 0 };

  const reserve = async () => {
    if (!sel) return;
    const data = await run(() => createReservation({ facility: fac, date, start: sel.start, end: sel.end, purpose: purpose.trim(), method }));
    if (!data) return;
    setSel(null);
    pay.start({ purpose: 'facility', reservationId: data.id, amount: data.total, method });
  };

  const mine = db.reservations.filter((r) => r.homeownerId === h.id).sort((a, b) => b.date.localeCompare(a.date) || b.start - a.start);

  return (
    <div className="page" style={{ maxWidth: 1400 }}>
      <PageHead eyebrow="Facilities" title="Reserve a facility" lede="Open 6 AM – 10 PM in one-hour blocks. Your booking is confirmed once payment clears." />
      <div className="reserve-grid">
        <section className="card">
          <div className="card-body stack">
            <fieldset className="fieldset">
              <legend className="field-label">Facility</legend>
              <div className="facility-pick">
                {FACILITIES.map((f) => (
                  <label key={f.id} className="facility-opt">
                    <input type="radio" name="facility" checked={fac === f.id} onChange={() => (setFac(f.id), setSel(null))} />
                    <span className="li-icon li-icon--brand">
                      <Icon name={ICON[f.id]} />
                    </span>
                    <span>
                      <strong>{f.name}</strong>
                      <small>{f.blurb}</small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <div className="cal-head">
                <button type="button" className="icon-btn icon-btn-sm" aria-label="Previous month" disabled={month <= TODAY.slice(0, 7)} onClick={() => setMonth(addMonths(month, -1))}>
                  <Icon name="chevronLeft" />
                </button>
                <strong aria-live="polite">{fmtPeriodLong(month)}</strong>
                <button type="button" className="icon-btn icon-btn-sm" aria-label="Next month" disabled={month >= lastMonth} onClick={() => setMonth(addMonths(month, 1))}>
                  <Icon name="chevronRight" />
                </button>
              </div>
              <div className="cal-grid" role="grid" aria-label={`${fmtPeriodLong(month)} availability`}>
                {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                  <span key={i} className="cal-dow" aria-hidden="true">
                    {d}
                  </span>
                ))}
                {Array.from({ length: days.lead }, (_, i) => (
                  <span key={'x' + i} />
                ))}
                {days.list.map((d) => {
                  const past = d < TODAY;
                  const ratio = past ? 0 : freeRatio(d);
                  return (
                    <button
                      key={d}
                      type="button"
                      className={`cal-day${d === date ? ' is-selected' : ''}${d === TODAY ? ' is-today' : ''}`}
                      disabled={past}
                      aria-pressed={d === date}
                      aria-label={`${fmtDayLong(d)}${past ? '' : `, ${Math.round(ratio * 100)}% free`}`}
                      onClick={() => (setDate(d), setSel(null))}
                    >
                      {Number(d.slice(8))}
                      {!past && (
                        <span className="cal-avail" aria-hidden="true">
                          <span style={{ width: `${ratio * 100}%` }} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="tiny muted mt-8">Bar under each date = share of free hours.</p>
            </div>
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h2 className="card-title">{fmtDayLong(date)}</h2>
              <p className="card-sub">
                {facility(fac).name} · tap a start hour, then an end hour
              </p>
            </div>
            <ul className="legend">
              <li>
                <span className="sw" style={{ ['--sw' as string]: 'var(--accent)', borderRadius: '50%', width: 8, height: 8 }} /> ₱{RATE_EVENING}/hr from 4 PM
              </li>
            </ul>
          </div>
          <div className="card-body">
            {fac === 'tennis' && (
              <div style={{ marginBottom: 12 }}>
                <Notice tone="plain">Tennis uses the same physical court, so Court bookings block these hours too.</Notice>
              </div>
            )}
            <div className="hours" role="group" aria-label="Available hours">
              {hours.map((hh) => {
                const b = busy.has(hh);
                const past = isPast(hh);
                const on = !!sel && hh >= sel.start && hh < sel.end;
                return (
                  <button
                    key={hh}
                    type="button"
                    className={`hour${hh >= EVENING_FROM ? ' is-evening' : ''}${b ? ' is-busy' : ''}${on ? ' is-selected' : ''}${past ? ' is-past' : ''}`}
                    disabled={b || past}
                    aria-pressed={on}
                    aria-label={`${fmtHour(hh)} to ${fmtHour(hh + 1)}, ${b ? 'booked' : past ? 'past' : `₱${hh >= EVENING_FROM ? RATE_EVENING : RATE_DAY}`}`}
                    onClick={() => pick(hh)}
                  >
                    {fmtHour(hh)}
                    <small>{b ? 'Booked' : past ? 'Past' : `₱${hh >= EVENING_FROM ? RATE_EVENING : RATE_DAY}`}</small>
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        <aside className="card summary-card" aria-label="Booking summary">
          <div className="card-head">
            <h2 className="card-title">Your booking</h2>
          </div>
          <div className="card-body stack">
            {!sel ? (
              <p className="muted small">Pick a date and hours to see the price.</p>
            ) : (
              <>
                <div>
                  <strong>{facility(fac).name}</strong>
                  <p className="small muted">
                    {fmtDate(date)} · {fmtTimeRange(sel.start, sel.end)}
                  </p>
                </div>
                <div className="summary-lines">
                  {seg.day > 0 && (
                    <div>
                      <span>
                        {seg.day} hr × ₱{RATE_DAY} <span className="muted">(before 4 PM)</span>
                      </span>
                      <span>{peso(seg.day * RATE_DAY)}</span>
                    </div>
                  )}
                  {seg.eve > 0 && (
                    <div>
                      <span>
                        {seg.eve} hr × ₱{RATE_EVENING} <span className="muted">(from 4 PM)</span>
                      </span>
                      <span>{peso(seg.eve * RATE_EVENING)}</span>
                    </div>
                  )}
                </div>
                <div className="field">
                  <span className="field-label">Wallet</span>
                  <Segmented
                    name="wallet"
                    label="Wallet"
                    full
                    value={method}
                    onChange={setMethod}
                    options={[
                      { value: 'gcash', label: 'GCash' },
                      { value: 'maya', label: 'Maya' },
                    ]}
                  />
                </div>
                <Field label="Purpose" optional>
                  {(p) => <input {...p} className="input" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="e.g. Birthday party" />}
                </Field>
                <div className="summary-total">
                  <span>Total</span>
                  <strong>{peso(total)}</strong>
                </div>
              </>
            )}
            <ActionButton className="btn btn-primary btn-lg btn-block" disabled={!sel} onClick={reserve} pendingLabel={pay.busy ? 'Preparing secure checkout…' : pending ? 'Preparing your reservation…' : undefined}>
              <Icon name="lock" /> Reserve & pay
            </ActionButton>
            <p className="tiny muted">Requests that aren&apos;t paid don&apos;t hold the slot. If someone else pays first, an officer contacts you.</p>
          </div>
        </aside>
      </div>

      <section className="card mt-24">
        <div className="card-head">
          <h2 className="card-title">My reservations</h2>
          <span className="small muted">Cancellation and rescheduling go through the HOA office</span>
        </div>
        {mine.length === 0 ? (
          <Empty icon="calendar" title="No reservations yet" />
        ) : (
          <ul className="list">
            {mine.map((r) => (
              <MyBooking key={r.id} r={r} onPay={() => pay.start({ purpose: 'facility', reservationId: r.id, amount: r.total, method: r.method === 'maya' ? 'maya' : 'gcash' })} onReceipt={() => setReceipt(r.id)} />
            ))}
          </ul>
        )}
      </section>
      {pay.dialog}
      {receipt !== null && <ReceiptDialog source={{ kind: 'facility', id: receipt }} onClose={() => setReceipt(null)} />}
    </div>
  );
}

function MyBooking({ r, onPay, onReceipt }: { r: Reservation; onPay: () => void; onReceipt: () => void }) {
  const upcoming = r.date >= TODAY;
  // Unpaid requests are never listed (D28); a legacy request approved before payment (D27) can still be paid online.
  const payable = r.status === 'approved' && r.paid === 0 && upcoming;
  return (
    <li className="list-item" style={{ flexWrap: 'wrap' }}>
      <span className="datebox" aria-hidden="true">
        <span>{fmtDateShort(r.date).split(' ')[0]}</span>
        <strong>{fmtDateShort(r.date).split(' ')[1]}</strong>
      </span>
      <span className="li-main">
        <strong>
          {facility(r.facility).name} · {fmtTimeRange(r.start, r.end)}
        </strong>
        <small>
          {fmtDate(r.date)} · {r.purpose} · {peso(r.total)}
        </small>
      </span>
      <span className="row" style={{ gap: 6 }}>
        {r.review === 'conflict' && r.status === 'pending' ? <span className="pill pill--bad">Slot conflict — HOA will contact you</span> : r.paymentReview ? <span className="pill pill--warn">Payment being checked — HOA will contact you</span> : <StatusPill kind="res" value={r.status} />}
        {(r.paid > 0 || r.status === 'approved') && <StatusPill kind="resPay" value={resPay(r)} />}
        {payable && (
          <button type="button" className="btn btn-primary btn-sm" onClick={onPay}>
            Pay {peso(r.total)}
          </button>
        )}
        {r.paid > 0 && (
          <button type="button" className="icon-btn icon-btn-sm" aria-label={`Receipt for ${r.ref}`} onClick={onReceipt}>
            <Icon name="printer" />
          </button>
        )}
      </span>
    </li>
  );
}

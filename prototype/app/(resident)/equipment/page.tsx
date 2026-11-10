'use client';

import { useMemo, useState } from 'react';
import { ConfirmDialog, Dialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { usePayFlow } from '@/components/pay-flow';
import { useToast } from '@/components/toast';
import { Empty, Field, Notice, PageHead, Pager, Segmented, StatusPill, paginate } from '@/components/ui';
import { TODAY, addDays } from '@/lib/dates';
import { available, eqItemsLabel, inclusiveDays, isOverdue, me, nextId } from '@/lib/domain';
import { fmtDate, fmtDateShort, peso, plural } from '@/lib/format';
import { useStore } from '@/lib/store';
import type { EqBooking } from '@/lib/types';

const MAX_DAYS = 14;

/** C17–C19 — pick dates, choose quantities from live availability, pay or confirm free. */
export default function BorrowEquipment() {
  const { db, update } = useStore();
  const toast = useToast();
  const pay = usePayFlow();
  const h = me(db);
  const [start, setStart] = useState(addDays(TODAY, 4));
  const [end, setEnd] = useState(addDays(TODAY, 5));
  const [qty, setQty] = useState<Record<string, number>>({});
  const [method, setMethod] = useState<'gcash' | 'maya'>('gcash');
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<number | null>(null);
  const [cancel, setCancel] = useState<EqBooking | null>(null);

  const rangeError = !start || !end ? 'Choose both dates.' : start < TODAY ? 'Pick-up cannot be in the past.' : end < start ? 'Return must be on or after pick-up.' : inclusiveDays(start, end) > MAX_DAYS ? `Bookings are limited to ${MAX_DAYS} days.` : null;
  const days = rangeError ? 0 : inclusiveDays(start, end);
  const catalog = useMemo(() => db.equipment.map((e) => ({ e, free: rangeError ? 0 : available(db, e.id, start, end) })), [db, start, end, rangeError]);
  const lines = catalog.filter(({ e }) => (qty[e.id] ?? 0) > 0).map(({ e, free }) => ({ e, q: Math.min(qty[e.id], free) })).filter((l) => l.q > 0);
  const total = lines.reduce((s, l) => s + l.q * (l.e.rate ?? 0) * days, 0);
  const active = h.status === 'active';

  const setQ = (id: string, n: number, max: number) => setQty((s) => ({ ...s, [id]: Math.max(0, Math.min(max, n)) }));

  const book = () => {
    if (!lines.length || rangeError) return;
    const id = nextId(db.eqBookings);
    const free = total === 0;
    update((d) => {
      d.eqBookings.push({
        id,
        ref: `EQ-2026-${String(id).padStart(4, '0')}`,
        homeownerId: h.id,
        items: lines.map((l) => ({ eqId: l.e.id, name: l.e.name, qty: l.q, rate: l.e.rate ?? 0 })),
        start,
        end,
        days,
        total,
        refunded: 0,
        state: free ? 'confirmed' : 'pending_payment',
        finance: free ? 'free' : 'unpaid',
        mode: 'live',
        pickedUpAt: null,
        returnedAt: null,
        paidAt: null,
        createdAt: TODAY,
        checkoutRef: free ? '' : `cs_eq${id}`,
      });
    });
    setQty({});
    if (free) toast(`Booked — pick up on ${fmtDate(start)} at the clubhouse office`);
    else pay.start({ purpose: 'equipment', bookingId: id, amount: total, method });
  };

  const mine = db.eqBookings.filter((b) => b.homeownerId === h.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id - a.id);
  const pg = paginate(mine, page, 5);
  const sel = db.eqBookings.find((b) => b.id === detail);

  return (
    <div className="page">
      <PageHead eyebrow="Equipment" title="Borrow equipment" lede="Charged per day — pick-up and return days both count. Pick up and return at the clubhouse office." />
      {!active && <Notice tone="warn">Only active residents can borrow equipment.</Notice>}
      <div className="split-side">
        <div className="stack">
          <section className="card">
            <div className="filters-panel">
              <Field label="Pick-up date">{(p) => <input {...p} className="input" type="date" min={TODAY} value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
              <Field label="Return date">{(p) => <input {...p} className="input" type="date" min={start || TODAY} value={end} onChange={(e) => setEnd(e.target.value)} />}</Field>
              <p className="small muted" style={{ paddingBottom: 12 }}>
                {rangeError ? (
                  <span className="field-error">
                    <Icon name="alert" />
                    {rangeError}
                  </span>
                ) : (
                  <>
                    <strong className="num">{plural(days, 'day')}</strong> · availability updates for these dates
                  </>
                )}
              </p>
            </div>
          </section>
          <div className="catalog">
            {catalog.map(({ e, free }) => {
              const off = !e.enabled || e.rate === null;
              const n = Math.min(qty[e.id] ?? 0, free);
              return (
                <article key={e.id} className={`cat-item${off ? ' is-off' : ''}${n > 0 ? ' is-picked' : ''}`}>
                  <div className="cat-top">
                    <div>
                      <strong>{e.name}</strong>
                      <small>
                        {e.category}
                        {e.notes ? ` · ${e.notes}` : ''}
                      </small>
                    </div>
                    <span className="cat-rate">{e.rate === null ? '—' : e.rate === 0 ? 'Free' : <>{peso(e.rate)}<small className="muted">/day</small></>}</span>
                  </div>
                  <div className="cat-bottom">
                    {off ? (
                      <span className="small muted">{e.rate === null ? 'Not available to borrow yet' : 'Temporarily unavailable'}</span>
                    ) : (
                      <>
                        <span className="avail">
                          <strong>{free}</strong> of {e.stock} free
                        </span>
                        <div className="qty" role="group" aria-label={`${e.name} quantity`}>
                          <button type="button" aria-label={`Fewer ${e.name}`} disabled={n <= 0 || !active} onClick={() => setQ(e.id, n - 1, free)}>
                            <Icon name="minus" />
                          </button>
                          <input inputMode="numeric" aria-label={`${e.name} quantity`} value={n} disabled={!active || !!rangeError} onChange={(ev) => setQ(e.id, Number(ev.target.value.replace(/\D/g, '')) || 0, free)} />
                          <button type="button" aria-label={`More ${e.name}`} disabled={n >= free || !active || !!rangeError} onClick={() => setQ(e.id, n + 1, free)}>
                            <Icon name="plus" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        <aside className="card summary-card" aria-label="Equipment cart">
          <div className="card-head">
            <h2 className="card-title">Your request</h2>
            {!rangeError && (
              <span className="small muted">
                {fmtDateShort(start)} – {fmtDateShort(end)}
              </span>
            )}
          </div>
          <div className="card-body stack">
            {lines.length === 0 ? (
              <p className="small muted">Add items to see the total.</p>
            ) : (
              <div className="summary-lines">
                {lines.map((l) => (
                  <div key={l.e.id}>
                    <span>
                      {l.q} × {l.e.name}
                      <br />
                      <span className="tiny muted">
                        {l.e.rate ? `${peso(l.e.rate)} × ${plural(days, 'day')}` : 'Free'}
                      </span>
                    </span>
                    <span>{peso(l.q * (l.e.rate ?? 0) * days)}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="summary-total">
              <span>Total</span>
              <strong>{total === 0 && lines.length ? 'Free' : peso(total)}</strong>
            </div>
            {total > 0 && (
              <Segmented
                name="eq-wallet"
                label="Wallet"
                full
                value={method}
                onChange={setMethod}
                options={[
                  { value: 'gcash', label: 'GCash' },
                  { value: 'maya', label: 'Maya' },
                ]}
              />
            )}
            <button type="button" className="btn btn-primary btn-lg btn-block" disabled={!lines.length || !!rangeError || !active} onClick={book}>
              {total === 0 && lines.length ? 'Book for free' : <><Icon name="lock" /> Book & pay</>}
            </button>
            <p className="tiny muted">Unpaid requests hold units only while the checkout is open. Free items are confirmed right away.</p>
          </div>
        </aside>
      </div>

      <section className="card mt-24">
        <div className="card-head">
          <h2 className="card-title">My equipment bookings</h2>
        </div>
        {mine.length === 0 ? (
          <Empty icon="package" title="No bookings yet" />
        ) : (
          <ul className="list">
            {pg.items.map((b) => {
              const beforePickup = ['pending_payment', 'confirmed'].includes(b.state);
              return (
                <li key={b.id} className="list-item" style={{ flexWrap: 'wrap' }}>
                  <span className="li-icon li-icon--info">
                    <Icon name="package" />
                  </span>
                  <span className="li-main">
                    <button type="button" className="link-btn" onClick={() => setDetail(b.id)}>
                      {b.ref}
                    </button>
                    <small>
                      {eqItemsLabel(b)} · {fmtDateShort(b.start)} – {fmtDateShort(b.end)} · {b.total ? peso(b.total) : 'Free'}
                    </small>
                  </span>
                  <span className="row row-wrap" style={{ gap: 6 }}>
                    <StatusPill kind="eqState" value={b.state} />
                    {b.total > 0 && <StatusPill kind="eqFinance" value={b.finance} />}
                    {isOverdue(b) && <span className="tag tag--bad">Overdue</span>}
                    {b.state === 'pending_payment' && (
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => pay.start({ purpose: 'equipment', bookingId: b.id, amount: b.total, method })}>
                        Pay {peso(b.total)}
                      </button>
                    )}
                    {(b.state === 'pending_payment' || b.state === 'payment_review') && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => toast(b.state === 'payment_review' ? 'An officer is reviewing this payment' : 'Still waiting for PayMongo — the checkout is open', { tone: 'warn' })}>
                        <Icon name="refresh" /> Refresh
                      </button>
                    )}
                    {beforePickup && b.start >= TODAY && (
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCancel(b)}>
                        {b.finance === 'paid' ? 'Request cancellation' : 'Cancel'}
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {mine.length > 5 && (
          <div className="card-foot">
            <Pager {...pg} onPage={setPage} noun="bookings" />
          </div>
        )}
      </section>

      {pay.dialog}
      {sel && (
        <Dialog drawer title={sel.ref} description={`${fmtDate(sel.start)} – ${fmtDate(sel.end)} · ${plural(sel.days, 'day')}`} onClose={() => setDetail(null)}>
          <div className="stack">
            <div className="row row-wrap">
              <StatusPill kind="eqState" value={sel.state} />
              <StatusPill kind="eqFinance" value={sel.finance} />
            </div>
            <table className="table table--compact">
              <tbody>
                {sel.items.map((it) => (
                  <tr key={it.eqId}>
                    <td>
                      {it.qty} × {it.name}
                      <small>{it.rate ? `${peso(it.rate)}/day` : 'Free'}</small>
                    </td>
                    <td className="t-num">{peso(it.qty * it.rate * sel.days)}</td>
                  </tr>
                ))}
                <tr>
                  <td className="strong">Total</td>
                  <td className="t-num strong">{sel.total ? peso(sel.total) : 'Free'}</td>
                </tr>
              </tbody>
            </table>
            {sel.finance === 'refund_due' && <Notice tone="warn">A refund is due. The treasurer issues it through PayMongo.</Notice>}
            {sel.state === 'cancel_requested' && <Notice tone="info">Cancellation requested. An officer will confirm and arrange the refund.</Notice>}
            {sel.state === 'checked_out' && <Notice tone={isOverdue(sel) ? 'bad' : 'info'}>{isOverdue(sel) ? `Please return the items — they were due ${fmtDate(sel.end)}.` : `Return by ${fmtDate(sel.end)}.`}</Notice>}
          </div>
        </Dialog>
      )}
      {cancel && (
        <ConfirmDialog
          title={cancel.finance === 'paid' ? 'Request cancellation?' : 'Cancel this booking?'}
          confirmLabel={cancel.finance === 'paid' ? 'Request cancellation' : 'Cancel booking'}
          tone="danger"
          onClose={() => setCancel(null)}
          body={<p>{cancel.finance === 'paid' ? `You paid ${peso(cancel.total)}. An officer reviews the request and handles the refund — it isn't automatic.` : 'The units go back to the shared pool.'}</p>}
          onConfirm={() => {
            update((d) => {
              const x = d.eqBookings.find((y) => y.id === cancel.id)!;
              if (x.finance === 'paid') x.state = 'cancel_requested';
              else x.state = 'cancelled';
            });
            toast(cancel.finance === 'paid' ? 'Cancellation requested' : 'Booking cancelled');
          }}
        />
      )}
    </div>
  );
}

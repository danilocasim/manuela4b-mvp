'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog, Dialog } from '@/components/dialog';
import { Icon } from '@/components/icons';
import { ReceiptDialog } from '@/components/receipt';
import { useToast } from '@/components/toast';
import { Empty, Field, Notice, PageHead, Pager, Segmented, StatusPill, Tabs, paginate } from '@/components/ui';
import { equipmentAction, refreshEquipmentPayment, saveEquipment, setReservationArchived, setReservationStatus, toggleEquipment } from '@/lib/actions/admin';
import { TODAY, addDays } from '@/lib/dates';
import { FACILITIES, OPEN_HOUR, CLOSE_HOUR, addressOf, conflictsOf, eqItemsLabel, facility, homeowner, isOverdue, peakCommitted, resPay } from '@/lib/domain';
import { fmtDate, fmtDateShort, fmtDow, fmtHourShort, fmtTimeRange, peso, plural } from '@/lib/format';
import { useAction, useData } from '@/lib/data/provider';
import { STREETS, type EqBooking, type EqState, type Equipment, type Reservation } from '@/lib/types';

/** Postgres error codes that belong to one field of the equipment form. */
const EQUIPMENT_FIELD: Record<string, string> = { invalid_name: 'name', invalid_stock: 'stock', stock_below_peak: 'stock', invalid_rate: 'rate' };

type Tab = 'spaces' | 'equipment' | 'inventory';

/** A18–A20 — facility requests, equipment bookings and the equipment catalog. */
export default function Bookings() {
  const params = useSearchParams();
  const { db } = useData();
  const [tab, setTab] = useState<Tab>((params.get('tab') as Tab) || 'spaces');
  // Notification and palette links (?tab=…&q=REF) also work when this page is already open.
  const linkQ = params.get('q') ?? '';
  useEffect(() => setTab((params.get('tab') as Tab) || 'spaces'), [params]);
  return (
    <div className="page">
      <PageHead eyebrow="Bookings" title="Facilities & equipment" lede="Approve venue requests, hand over equipment and keep the catalog accurate." />
      <Tabs
        label="Booking areas"
        value={tab}
        onChange={setTab}
        items={[
          // Unpaid checkouts are not bookings (D28): "pending" here means paid but waiting for an officer (slot conflict).
          { value: 'spaces', label: 'Court & Clubhouse', count: db.reservations.filter((r) => r.status === 'pending' && !r.archived && r.date >= TODAY).length },
          { value: 'equipment', label: 'Equipment bookings', count: db.eqBookings.filter((b) => ['confirmed', 'checked_out', 'cancel_requested', 'payment_review'].includes(b.state)).length },
          { value: 'inventory', label: 'Inventory', count: db.equipment.length },
        ]}
      />
      {tab === 'spaces' && <Spaces key={linkQ} initialQ={linkQ} />}
      {tab === 'equipment' && <EquipmentBookings key={linkQ} initialQ={linkQ} />}
      {tab === 'inventory' && <Inventory />}
    </div>
  );
}

/* ---------------- Spaces (A18) ---------------- */

function Occupancy() {
  const { db } = useData();
  const days = Array.from({ length: 7 }, (_, i) => addDays(TODAY, i));
  const hours = Array.from({ length: CLOSE_HOUR - OPEN_HOUR }, (_, i) => OPEN_HOUR + i);
  const venues = [
    { id: 'court' as const, label: 'Court' },
    { id: 'clubhouse' as const, label: 'Clubhouse' },
  ];
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2 className="card-title">Next 7 days</h2>
          <p className="card-sub">Booked hours per venue (6 AM – 10 PM). Tennis uses the Court.</p>
        </div>
        <ul className="legend">
          <li>
            <span className="sw" /> Booked (paid or approved)
          </li>
          <li>
            <span className="sw" style={{ ['--sw' as string]: 'var(--surface-3)' }} /> Open
          </li>
        </ul>
      </div>
      <div className="card-body occ">
        <div className="occ-row">
          <span />
          <div className="occ-scale" aria-hidden="true">
            {hours.map((h) => (
              <span key={h}>{h % 3 === 0 ? fmtHourShort(h) : ''}</span>
            ))}
          </div>
        </div>
        {days.map((d) =>
          venues.map((v) => {
            const busy = new Set<number>();
            for (const r of db.reservations) {
              if (r.date !== d || facility(r.facility).venue !== v.id || r.status === 'rejected' || !(r.paid > 0 || r.status === 'approved')) continue;
              for (let h = r.start; h < r.end; h++) busy.add(h);
            }
            return (
              <div className="occ-row" key={d + v.id}>
                <span className="small">
                  {v.id === 'court' ? (
                    <strong>
                      {fmtDow(d)} {fmtDateShort(d).split(' ')[1]}
                    </strong>
                  ) : null}{' '}
                  <span className="muted">{v.label}</span>
                </span>
                <div className="occ-cells" role="img" aria-label={`${v.label} on ${fmtDate(d)}: ${busy.size} of ${hours.length} hours booked`}>
                  {hours.map((h) => (
                    <span key={h} className={busy.has(h) ? 'is-on' : ''} />
                  ))}
                </div>
              </div>
            );
          }),
        )}
      </div>
    </section>
  );
}

function Spaces({ initialQ }: { initialQ: string }) {
  const { db } = useData();
  const { run } = useAction();
  const router = useRouter();
  const toast = useToast();
  const [view, setView] = useState<'active' | 'archive'>('active');
  const [q, setQ] = useState(initialQ);
  const [street, setStreet] = useState('all');
  const [fac, setFac] = useState('all');
  const [page, setPage] = useState(1);
  const [act, setAct] = useState<{ kind: 'approve' | 'reject' | 'archive'; r: Reservation; taken?: boolean } | { kind: 'receipt'; id: number } | null>(null);

  const rows = useMemo(
    () =>
      db.reservations
        .filter((r) => (view === 'archive' ? r.archived : !r.archived))
        .filter((r) => fac === 'all' || r.facility === fac)
        .filter((r) => street === 'all' || homeowner(db, r.homeownerId)?.street === street)
        .filter((r) => !q || `${r.residentName} ${r.ref}`.toLowerCase().includes(q.toLowerCase()))
        .sort((a, b) => Number(b.status === 'pending' && b.date >= TODAY) - Number(a.status === 'pending' && a.date >= TODAY) || b.date.localeCompare(a.date) || a.start - b.start),
    [db, view, fac, street, q],
  );
  const pg = paginate(rows, page, 20);
  const conflicts = act && act.kind === 'approve' ? conflictsOf(db, act.r) : [];

  return (
    <div className="stack-lg">
      <Occupancy />
      <section className="card">
        <div className="toolbar">
          <div className="input-wrap">
            <Icon name="search" />
            <input className="input" type="search" placeholder="Resident or reference" aria-label="Search reservations" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
          </div>
          <select className="select" aria-label="Facility" value={fac} onChange={(e) => (setFac(e.target.value), setPage(1))}>
            <option value="all">All facilities</option>
            {FACILITIES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.name}
              </option>
            ))}
          </select>
          <select className="select" aria-label="Street" value={street} onChange={(e) => (setStreet(e.target.value), setPage(1))}>
            <option value="all">All streets</option>
            {STREETS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <span className="grow" />
          <Segmented
            name="res-view"
            label="View"
            value={view}
            onChange={(v) => (setView(v), setPage(1))}
            options={[
              { value: 'active', label: 'Active' },
              { value: 'archive', label: 'Archive' },
            ]}
          />
        </div>
        {pg.total === 0 ? (
          <Empty icon="calendar" title="No reservations match" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Resident</th>
                  <th>Facility</th>
                  <th>When</th>
                  <th className="t-num">Amount</th>
                  <th>Status</th>
                  <th className="t-actions">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {pg.items.map((r) => {
                  const h = homeowner(db, r.homeownerId);
                  const past = r.date < TODAY;
                  return (
                    <tr key={r.id}>
                      <td>
                        <strong style={{ fontWeight: 560 }}>{r.residentName}</strong>
                        <small>
                          {h ? addressOf(h) : '—'} · {r.ref}
                        </small>
                      </td>
                      <td className="nowrap">
                        {facility(r.facility).name}
                        <small>{r.purpose}</small>
                      </td>
                      <td className="nowrap">
                        {fmtDate(r.date)}
                        <small>{fmtTimeRange(r.start, r.end)}</small>
                      </td>
                      <td className="t-num">
                        {peso(r.total)}
                        <small>
                          <StatusPill kind="resPay" value={resPay(r)} />
                        </small>
                      </td>
                      <td>
                        <div className="stack-sm" style={{ gap: 4, alignItems: 'flex-start' }}>
                          <StatusPill kind="res" value={r.status} />
                          {r.review === 'conflict' && r.status === 'pending' && <span className="tag tag--bad">Paid · slot conflict</span>}
                          {r.paymentReview && <span className="tag tag--bad">Payment in review · check PayMongo</span>}
                          {r.status === 'pending' && past && <span className="tag">Expired</span>}
                        </div>
                      </td>
                      <td className="t-actions">
                        <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                          {r.status === 'pending' && !past && !r.archived && (
                            <>
                              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAct({ kind: 'approve', r })}>
                                Approve
                              </button>
                              <button type="button" className="btn btn-danger-ghost btn-sm" onClick={() => setAct({ kind: 'reject', r })}>
                                Reject
                              </button>
                            </>
                          )}
                          {r.paid > 0 && (
                            <button type="button" className="icon-btn icon-btn-sm" title="Receipt" aria-label={`Receipt for ${r.ref}`} onClick={() => setAct({ kind: 'receipt', id: r.id })}>
                              <Icon name="printer" />
                            </button>
                          )}
                          <button type="button" className="icon-btn icon-btn-sm" title={r.archived ? 'Restore' : 'Archive'} aria-label={`${r.archived ? 'Restore' : 'Archive'} ${r.ref}`} onClick={() => setAct({ kind: 'archive', r })}>
                            <Icon name={r.archived ? 'restore' : 'archive'} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="card-foot">
          <Pager {...pg} onPage={setPage} noun="reservations" />
        </div>
      </section>

      {act?.kind === 'receipt' && <ReceiptDialog source={{ kind: 'facility', id: act.id }} onClose={() => setAct(null)} />}
      {act?.kind === 'approve' &&
        (conflicts.length || act.taken ? (
          <Dialog title="Can't approve — slot is taken" size="sm" onClose={() => setAct(null)} footer={<button type="button" className="btn btn-primary" onClick={() => setAct(null)}>OK</button>}>
            <div className="stack">
              <p>
                {facility(act.r.facility).name} on {fmtDate(act.r.date)}, {fmtTimeRange(act.r.start, act.r.end)} overlaps:
              </p>
              <ul>
                {conflicts.map((c) => (
                  <li key={c.id}>
                    {c.residentName} · {facility(c.facility).name} · {fmtTimeRange(c.start, c.end)} ({c.status === 'approved' ? 'approved' : 'paid'})
                  </li>
                ))}
              </ul>
              {act.r.paid > 0 && <Notice tone="warn">This request is already paid ({peso(act.r.paid)}). Contact the resident about another slot; refunds happen outside the portal.</Notice>}
            </div>
          </Dialog>
        ) : (
          <ConfirmDialog
            title="Approve reservation?"
            confirmLabel="Approve"
            onClose={() => setAct(null)}
            body={
              <p>
                {act.r.residentName} · {facility(act.r.facility).name} · {fmtDate(act.r.date)}, {fmtTimeRange(act.r.start, act.r.end)}. Paid {peso(act.r.paid)}.
              </p>
            }
            onConfirm={async () => {
              const r = act.r;
              const seen = { taken: false };
              const done = await run(async () => {
                const res = await setReservationStatus(r.id, 'approve');
                seen.taken = !res.ok && res.code === 'slot_taken';
                return res;
              });
              if (done) return toast('Reservation approved');
              if (seen.taken) {
                // Another booking won the slot: reload, then show what it overlaps.
                router.refresh();
                setAct({ kind: 'approve', r, taken: true });
              }
            }}
          />
        ))}
      {act?.kind === 'reject' && (
        <ConfirmDialog
          title="Reject reservation?"
          tone="danger"
          confirmLabel="Reject"
          onClose={() => setAct(null)}
          body={
            <>
              <p>The resident sees this request as not approved.</p>
              {act.r.paid > 0 && <Notice tone="warn">{peso(act.r.paid)} was paid. There is no refund workflow in the portal — arrange the refund with the treasurer.</Notice>}
            </>
          }
          onConfirm={async () => {
            if (!(await run(() => setReservationStatus(act.r.id, 'reject')))) return;
            toast('Reservation rejected');
          }}
        />
      )}
      {act?.kind === 'archive' && (
        <ConfirmDialog
          title={act.r.archived ? 'Restore reservation?' : 'Archive reservation?'}
          confirmLabel={act.r.archived ? 'Restore' : 'Archive'}
          onClose={() => setAct(null)}
          body={<p>{act.r.archived ? 'It returns to the active list.' : `Hidden from the active list. The resident name (${act.r.residentName}) is kept with the record.`}</p>}
          onConfirm={async () => {
            if (!(await run(() => setReservationArchived(act.r.id, !act.r.archived)))) return;
            toast(act.r.archived ? 'Restored' : 'Archived');
          }}
        />
      )}
    </div>
  );
}

/* ---------------- Equipment bookings (A20) ---------------- */

const STATE_OPTIONS: [EqState | 'all', string][] = [
  ['all', 'All states'],
  // No "Awaiting payment": unpaid checkouts are not bookings (D28).
  ['confirmed', 'Confirmed'],
  ['checked_out', 'Picked up'],
  ['returned', 'Returned'],
  ['cancel_requested', 'Cancellation requested'],
  ['cancelled', 'Cancelled'],
  ['payment_review', 'Payment review'],
];

function EquipmentBookings({ initialQ }: { initialQ: string }) {
  const { db } = useData();
  const { run, pending } = useAction();
  const toast = useToast();
  const [state, setState] = useState<EqState | 'all'>('all');
  const [street, setStreet] = useState('all');
  const [q, setQ] = useState(initialQ);
  const [page, setPage] = useState(1);
  const [detail, setDetail] = useState<number | null>(null);
  const [cancel, setCancel] = useState<EqBooking | null>(null);

  // Overdue pick-ups first, then bookings that need an officer, then the newest requests.
  const needsAction = (b: EqBooking) => b.state === 'payment_review' || b.state === 'cancel_requested' || b.finance === 'refund_due';
  const rows = db.eqBookings
    .filter((b) => (state === 'all' || b.state === state) && (street === 'all' || homeowner(db, b.homeownerId)?.street === street))
    .filter((b) => !q || `${b.ref} ${homeowner(db, b.homeownerId)?.name}`.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(isOverdue(b)) - Number(isOverdue(a)) || Number(needsAction(b)) - Number(needsAction(a)) || (b.requestedAt ?? b.createdAt).localeCompare(a.requestedAt ?? a.createdAt));
  const pg = paginate(rows, page, 20);

  const transition = async (b: EqBooking, action: 'pickup' | 'return' | 'cancel', done: string) => {
    await run(() => equipmentAction(b.id, action), done);
  };
  const refreshPayment = async (b: EqBooking) => {
    const r = await run(() => refreshEquipmentPayment(b.id));
    if (r) toast(r.message, { tone: r.tone === 'warn' ? 'warn' : undefined });
  };
  // Pick-up is only allowed on the booking dates (equipment_transition: outside_dates), because the units are reserved for those days.
  const pickupBlocked = (b: EqBooking) =>
    TODAY < b.start
      ? `${b.ref} can't be picked up yet. Pick-up opens on ${fmtDate(b.start)}, the first day of the booking.`
      : `${b.ref} can't be picked up anymore: its dates (${fmtDateShort(b.start)} – ${fmtDateShort(b.end)}) have passed. Cancel it to free the units.`;
  const sel = db.eqBookings.find((b) => b.id === detail);

  return (
    <section className="card">
      <div className="toolbar">
        <div className="input-wrap">
          <Icon name="search" />
          <input className="input" type="search" placeholder="Resident or EQ reference" aria-label="Search equipment bookings" value={q} onChange={(e) => (setQ(e.target.value), setPage(1))} />
        </div>
        <select className="select" aria-label="State" value={state} onChange={(e) => (setState(e.target.value as EqState | 'all'), setPage(1))}>
          {STATE_OPTIONS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
        <select className="select" aria-label="Street" value={street} onChange={(e) => (setStreet(e.target.value), setPage(1))}>
          <option value="all">All streets</option>
          {STREETS.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      {pg.total === 0 ? (
        <Empty icon="package" title="No equipment bookings match" />
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Booking</th>
                <th>Items</th>
                <th>Dates</th>
                <th className="t-num">Total</th>
                <th>State</th>
                <th className="t-actions">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pg.items.map((b) => {
                const h = homeowner(db, b.homeownerId)!;
                const canPickup = b.state === 'confirmed' && b.start <= TODAY && TODAY <= b.end;
                const beforePickup = ['confirmed', 'cancel_requested', 'payment_review'].includes(b.state);
                return (
                  <tr key={b.id}>
                    <td>
                      <button type="button" className="link-btn num" onClick={() => setDetail(b.id)}>
                        {b.ref}
                      </button>
                      {b.mode === 'test' && <span className="tag tag--info" style={{ marginLeft: 6 }}>Test</span>}
                      <small>
                        {h.name} · {addressOf(h)}
                      </small>
                    </td>
                    <td style={{ maxWidth: 240 }}>{eqItemsLabel(b)}</td>
                    <td className="nowrap">
                      {fmtDateShort(b.start)} – {fmtDateShort(b.end)}
                      <small>{plural(b.days, 'day')}</small>
                    </td>
                    <td className="t-num">
                      {b.total ? peso(b.total) : 'Free'}
                      {b.refunded > 0 && <small>−{peso(b.refunded)} refunded</small>}
                    </td>
                    <td>
                      <div className="stack-sm" style={{ gap: 4, alignItems: 'flex-start' }}>
                        <StatusPill kind="eqState" value={b.state} />
                        <StatusPill kind="eqFinance" value={b.finance} />
                        {isOverdue(b) && <span className="tag tag--bad">Overdue since {fmtDateShort(b.end)}</span>}
                        {b.paymentReview && <span className="tag tag--bad">Payment in review · check PayMongo</span>}
                      </div>
                    </td>
                    <td className="t-actions">
                      <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                        {(b.state === 'payment_review' || b.paymentReview || b.finance === 'refund_due' || b.finance === 'partially_refunded') && (
                          <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => refreshPayment(b)}>
                            <Icon name="refresh" /> Refresh payment
                          </button>
                        )}
                        {b.state === 'confirmed' && (
                          // Not `disabled`: a disabled button ignores taps, so phones got no explanation at all.
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            aria-disabled={!canPickup || undefined}
                            disabled={pending}
                            title={canPickup ? undefined : pickupBlocked(b)}
                            onClick={() => (canPickup ? transition(b, 'pickup', `${b.ref}: all items picked up`) : toast(pickupBlocked(b), { tone: 'warn' }))}
                          >
                            <Icon name="handoff" /> Record pick-up
                          </button>
                        )}
                        {b.state === 'checked_out' && (
                          <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => transition(b, 'return', `${b.ref}: all items returned`)}>
                            <Icon name="box" /> Record return
                          </button>
                        )}
                        {beforePickup && (
                          <button type="button" className="icon-btn icon-btn-sm" title="Cancel booking" aria-label={`Cancel ${b.ref}`} onClick={() => setCancel(b)}>
                            <Icon name="x" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="card-foot">
        <Pager {...pg} onPage={setPage} noun="bookings" />
      </div>

      {sel && (
        <Dialog drawer title={sel.ref} description={`${homeowner(db, sel.homeownerId)!.name} · ${plural(sel.days, 'day')}, pick-up and return included`} onClose={() => setDetail(null)}>
          <div className="stack">
            <div className="row row-wrap">
              <StatusPill kind="eqState" value={sel.state} />
              <StatusPill kind="eqFinance" value={sel.finance} />
              {sel.mode === 'test' && <span className="tag tag--info">Test payment — excluded from cash totals</span>}
            </div>
            <div className="table-wrap" style={{ border: '1px solid var(--line)', borderRadius: 10 }}>
              <table className="table table--compact">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="t-num">Qty × rate × days</th>
                    <th className="t-num">Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {sel.items.map((it) => (
                    <tr key={it.eqId}>
                      <td>{it.name}</td>
                      <td className="t-num">
                        {it.qty} × {peso(it.rate)} × {sel.days}
                      </td>
                      <td className="t-num">{peso(it.qty * it.rate * sel.days)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="dl">
              <dt>Total</dt>
              <dd className="strong">{sel.total ? peso(sel.total) : 'Free'}</dd>
              {sel.refunded > 0 && (
                <>
                  <dt>Refunded</dt>
                  <dd>{peso(sel.refunded)}</dd>
                </>
              )}
              <dt>Dates</dt>
              <dd>
                {fmtDate(sel.start)} – {fmtDate(sel.end)}
              </dd>
              <dt>Picked up</dt>
              <dd>{fmtDate(sel.pickedUpAt)}</dd>
              <dt>Returned</dt>
              <dd>{fmtDate(sel.returnedAt)}</dd>
              <dt>Checkout</dt>
              <dd className="num small">{sel.checkoutRef || '—'}</dd>
            </dl>
            {isOverdue(sel) && <Notice tone="bad">Overdue — units stay reserved until the return is recorded.</Notice>}
            {sel.finance === 'refund_due' && <Notice tone="warn">Refund due. Issue it through PayMongo, then refresh payment to record the provider-confirmed refund.</Notice>}
          </div>
        </Dialog>
      )}
      {cancel && (
        <ConfirmDialog
          title={`Cancel ${cancel.ref}?`}
          tone="danger"
          confirmLabel="Cancel booking"
          onClose={() => setCancel(null)}
          body={<p>{['paid'].includes(cancel.finance) ? `It was paid (${peso(cancel.total)}), so it will be marked refund due. Refunds are issued manually.` : 'Units are released for other residents.'}</p>}
          onConfirm={() => transition(cancel, 'cancel', `${cancel.ref} cancelled`)}
        />
      )}
    </section>
  );
}

/* ---------------- Inventory (A19) ---------------- */

function Inventory() {
  const { db } = useData();
  const { run, pending } = useAction();
  const toast = useToast();
  const [edit, setEdit] = useState<Equipment | 'new' | null>(null);
  const toggle = async (e: Equipment) => {
    if (!e.enabled && (e.stock <= 0 || e.rate === null)) {
      toast(e.rate === null ? 'Set a daily rate (₱0 for free) before enabling.' : 'Add usable stock before enabling.', { tone: 'warn' });
      return;
    }
    await run(() => toggleEquipment(e.id), `${e.name} ${e.enabled ? 'paused' : 'enabled'}`);
  };
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h2 className="card-title">Equipment catalog</h2>
          <p className="card-sub">Residents see enabled items with a configured rate. Blank rate = not bookable; ₱0 = free.</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setEdit('new')}>
          <Icon name="plus" /> Add item
        </button>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Item</th>
              <th className="t-num">Usable stock</th>
              <th className="t-num">Daily rate</th>
              <th className="t-num hide-sm">Committed (peak)</th>
              <th>Status</th>
              <th className="t-actions">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {db.equipment.map((e) => (
              <tr key={e.id}>
                <td>
                  <strong style={{ fontWeight: 560 }}>{e.name}</strong>
                  <small>
                    {e.category}
                    {e.notes ? ` · ${e.notes}` : ''}
                  </small>
                </td>
                <td className="t-num">{e.stock}</td>
                <td className="t-num">{e.rate === null ? <span className="tag tag--warn">Not set</span> : e.rate === 0 ? 'Free' : peso(e.rate)}</td>
                <td className="t-num hide-sm">{peakCommitted(db, e.id)}</td>
                <td>{e.enabled ? <span className="pill pill--ok">Enabled</span> : <span className="pill pill--neutral">Paused</span>}</td>
                <td className="t-actions">
                  <div className="row" style={{ gap: 4, justifyContent: 'flex-end' }}>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={pending} onClick={() => toggle(e)}>
                      <Icon name={e.enabled ? 'pause' : 'play'} /> {e.enabled ? 'Pause' : 'Enable'}
                    </button>
                    <button type="button" className="icon-btn icon-btn-sm" title="Edit" aria-label={`Edit ${e.name}`} onClick={() => setEdit(e)}>
                      <Icon name="pencil" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && <EquipmentDialog item={edit === 'new' ? null : edit} onClose={() => setEdit(null)} />}
    </section>
  );
}

function EquipmentDialog({ item, onClose }: { item: Equipment | null; onClose: () => void }) {
  const { db } = useData();
  const { run, pending } = useAction();
  const [f, setF] = useState({ name: item?.name ?? '', category: item?.category ?? '', stock: String(item?.stock ?? ''), rate: item?.rate === null || item === null ? '' : String(item.rate), notes: item?.notes ?? '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const peak = item ? peakCommitted(db, item.id) : 0;
  const save = async () => {
    const err: Record<string, string> = {};
    const stock = Number(f.stock);
    const rate = f.rate.trim() === '' ? null : Number(f.rate);
    if (!f.name.trim()) err.name = 'Name the item.';
    if (!Number.isInteger(stock) || stock < 0) err.stock = 'Whole number, 0 or more.';
    else if (stock < peak) err.stock = `Already promised ${peak} at the busiest point — stock can't go below that.`;
    if (rate !== null && (!Number.isFinite(rate) || rate < 0)) err.rate = 'Enter ₱0 or more, or leave blank.';
    setErrors(err);
    if (Object.keys(err).length) return;
    const saved = await run(
      async () => {
        const res = await saveEquipment(item?.id ?? null, {
          name: f.name.trim(),
          category: item ? f.category.trim() : f.category.trim() || 'General',
          stock: f.stock.trim(),
          rate: f.rate.trim(),
          notes: f.notes.trim(),
          ...(item ? {} : { enabled: false }),
        });
        const field = res.ok ? undefined : (res.field ?? EQUIPMENT_FIELD[res.code ?? '']);
        if (!res.ok && field) setErrors({ [field]: res.error });
        return res;
      },
      item ? 'Item updated' : 'Item added — enable it when ready',
    );
    if (saved) onClose();
  };
  return (
    <Dialog
      title={item ? `Edit ${item.name}` : 'Add equipment'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={pending}>
            Save
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label="Name" error={errors.name} className="span-2">
          {(p) => <input {...p} className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
        </Field>
        <Field label="Category">{(p) => <input {...p} className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />}</Field>
        <Field label="Usable stock" error={errors.stock} hint={item ? `Peak already committed: ${peak}` : undefined}>
          {(p) => <input {...p} className="input num" inputMode="numeric" value={f.stock} onChange={(e) => setF({ ...f, stock: e.target.value })} />}
        </Field>
        <Field label="Daily rate" error={errors.rate} hint="Blank = not bookable yet · ₱0 = free" className="span-2">
          {(p) => (
            <div className="input-wrap">
              <span className="input-prefix">₱</span>
              <input {...p} className="input num" inputMode="decimal" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} />
            </div>
          )}
        </Field>
        <Field label="Notes" optional className="span-2">
          {(p) => <input {...p} className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />}
        </Field>
      </div>
    </Dialog>
  );
}

/**
 * Business rules carried over from the handoff (sections 2 and 4.1), written as
 * pure functions over the loaded snapshot so every screen uses one definition.
 * Writes happen in Postgres functions; these only derive what the UI shows.
 */
import { CUR, DUE_DAY, TODAY, addDays, datesBetween, monthsBetween, pad } from './dates';
import { fmtDateShort, fmtPeriod, fmtTimeRange, peso, METHOD_LABEL } from './format';
import type { Db, EqBooking, EqState, FacilityId, FeedbackStatus, FeedbackType, Homeowner, Payment, Reservation } from './types';

/* ---------- Dues ---------- */

export const DEFAULT_DUE = 250;

export type BillStatus = 'paid' | 'partial' | 'unpaid' | 'due' | 'exempt';

export interface Bill {
  period: string;
  due: number;
  paid: number;
  remaining: number;
  status: BillStatus;
}

/**
 * Paid payments per homeowner, built once per snapshot. Snapshots are replaced, never
 * mutated, so the `db.payments` array identity is a safe cache key.
 */
const paidIndex = new WeakMap<Payment[], Map<number, Payment[]>>();

export function paidPayments(db: Db, homeownerId: number): readonly Payment[] {
  let idx = paidIndex.get(db.payments);
  if (!idx) {
    idx = new Map();
    for (const p of db.payments) {
      if (p.status !== 'paid') continue;
      const list = idx.get(p.homeownerId);
      if (list) list.push(p);
      else idx.set(p.homeownerId, [p]);
    }
    paidIndex.set(db.payments, idx);
  }
  return idx.get(homeownerId) ?? [];
}

/** The rate billed for one month: the latest history entry starting on or before it. */
export function dueFor(h: Homeowner, period: string): number {
  let due: number | undefined;
  for (const r of h.rates ?? []) {
    if (r.from > period) break;
    due = r.due;
  }
  return due ?? h.monthlyDue;
}

/** A configured rate that starts after the current month ("₱300 from Dec 2026"), if any. */
export function nextRate(h: Homeowner): { from: string; due: number } | null {
  const last = h.rates?.at(-1);
  return last && last.from > CUR ? last : null;
}

export function bills(db: Db, h: Homeowner): Bill[] {
  if (!h.duesStart || h.status === 'pending') return [];
  const paid: Record<string, number> = {};
  for (const p of paidPayments(db, h.id)) paid[p.period] = (paid[p.period] ?? 0) + p.amount;
  return monthsBetween(h.duesStart, CUR).map((period) => {
    const due = dueFor(h, period);
    const got = paid[period] ?? 0;
    const remaining = Math.max(0, due - got);
    let status: BillStatus;
    if (due === 0) status = 'exempt';
    else if (got >= due) status = 'paid';
    else if (got > 0) status = 'partial';
    else status = period === CUR ? 'due' : 'unpaid';
    return { period, due, paid: got, remaining, status };
  });
}

export interface Standing {
  bills: Bill[];
  open: Bill[];
  balance: number;
  streak: number;
  paidPct: number;
  last: Payment | null;
}

/** One result per homeowner per snapshot and month: dashboards ask for it several times per render. */
const standingCache = new WeakMap<Homeowner, { payments: Payment[]; cur: string; value: Standing }>();

export function standing(db: Db, h: Homeowner): Standing {
  const hit = standingCache.get(h);
  if (hit && hit.payments === db.payments && hit.cur === CUR) return hit.value;
  const b = bills(db, h);
  const open = b.filter((x) => x.remaining > 0);
  let streak = 0;
  for (let i = b.length - 1; i >= 0 && b[i].remaining > 0; i--) streak++;
  const settled = b.filter((x) => x.status === 'paid' || x.status === 'exempt').length;
  let last: Payment | null = null;
  for (const p of paidPayments(db, h.id)) {
    if (p.paidAt && (!last || (p.paidAt + p.time).localeCompare(last.paidAt! + last.time) > 0)) last = p;
  }
  const value: Standing = {
    bills: b,
    open,
    balance: open.reduce((s, x) => s + x.remaining, 0),
    streak,
    paidPct: b.length ? Math.round((settled / b.length) * 100) : 100,
    last,
  };
  standingCache.set(h, { payments: db.payments, cur: CUR, value });
  return value;
}

export type BoardState = 'clear' | 'due' | 'behind' | 'critical' | 'inactive' | 'exempt';

export function boardState(db: Db, h: Homeowner): BoardState {
  if (h.status !== 'active') return 'inactive';
  if (dueFor(h, CUR) === 0) return 'exempt';
  const s = standing(db, h);
  const prior = s.open.filter((b) => b.period !== CUR).length;
  if (prior >= 4) return 'critical';
  if (prior >= 1) return 'behind';
  if (s.open.length) return 'due';
  return 'clear';
}

export const dueDateOf = (period: string) => `${period}-${pad(DUE_DAY)}`;

export const homeowner = (db: Db, id: number) => db.homeowners.find((h) => h.id === id);
export const me = (db: Db) => db.homeowners.find((h) => h.id === db.meId)!;
export const addressOf = (h: Pick<Homeowner, 'house' | 'street'>) => `${h.house} ${h.street} St.`;

/* ---------- Facilities ---------- */

export const OPEN_HOUR = 6;
export const CLOSE_HOUR = 22;
export const EVENING_FROM = 16;
export const RATE_DAY = 200;
export const RATE_EVENING = 300;

export interface Facility {
  id: FacilityId;
  name: string;
  venue: 'court' | 'clubhouse';
  blurb: string;
}

export const FACILITIES: Facility[] = [
  { id: 'court', name: 'Court', venue: 'court', blurb: 'Basketball and badminton' },
  { id: 'tennis', name: 'Tennis Court', venue: 'court', blurb: 'Same physical court, shared schedule' },
  { id: 'clubhouse', name: 'Clubhouse', venue: 'clubhouse', blurb: 'Function hall, up to 60 guests' },
];

export const facility = (id: FacilityId) => FACILITIES.find((f) => f.id === id)!;
export const rateAt = (h: number) => (h < EVENING_FROM ? RATE_DAY : RATE_EVENING);

export function priceOf(start: number, end: number): number {
  let t = 0;
  for (let h = start; h < end; h++) t += rateAt(h);
  return t;
}

export function priceSegments(start: number, end: number) {
  let day = 0;
  let eve = 0;
  for (let h = start; h < end; h++) (h < EVENING_FROM ? day++ : eve++);
  return { day, eve };
}

/** A booking holds its slot once paid or approved; unpaid pending requests never hold (hold_minutes = 0). */
export const occupies = (r: Reservation) => r.status !== 'rejected' && (r.paid > 0 || r.status === 'approved');

export function busyHours(db: Db, facilityId: FacilityId, date: string, excludeId = -1): Set<number> {
  const venue = facility(facilityId).venue;
  const hours = new Set<number>();
  for (const r of db.reservations) {
    if (r.id === excludeId || r.date !== date || facility(r.facility).venue !== venue || !occupies(r)) continue;
    for (let h = r.start; h < r.end; h++) hours.add(h);
  }
  return hours;
}

/** One occupancy rule for booking and approval (fixes the approved-only approval check). */
export function conflictsOf(db: Db, r: Pick<Reservation, 'id' | 'facility' | 'date' | 'start' | 'end'>): Reservation[] {
  const venue = facility(r.facility).venue;
  return db.reservations.filter(
    (o) => o.id !== r.id && o.date === r.date && facility(o.facility).venue === venue && occupies(o) && o.start < r.end && r.start < o.end,
  );
}

export type ResPay = 'unpaid' | 'paid';
export const resPay = (r: Reservation): ResPay => (r.paid > 0 ? 'paid' : 'unpaid');

export const describeReservation = (r: Reservation) => `${facility(r.facility).name} · ${fmtTimeRange(r.start, r.end)}`;

/* ---------- Equipment ---------- */

const HOLDING: EqState[] = ['pending_payment', 'confirmed', 'checked_out', 'payment_review', 'cancel_requested'];

export const isOverdue = (b: EqBooking) => b.state === 'checked_out' && b.end < TODAY;

/** Unreturned pickups keep holding units indefinitely, even after a refund. */
const holdEnd = (b: EqBooking) => (b.state === 'checked_out' && b.end < TODAY ? '9999-12-31' : b.end);

export function committed(db: Db, eqId: string, from: string, to: string, excludeId = -1): number {
  const holding = [...db.eqBookings, ...(db.eqHolds ?? [])];
  let peak = 0;
  for (const d of datesBetween(from, to)) {
    let q = 0;
    for (const b of holding) {
      if (b.id === excludeId || !HOLDING.includes(b.state) || d < b.start || d > holdEnd(b)) continue;
      for (const it of b.items) if (it.eqId === eqId) q += it.qty;
    }
    peak = Math.max(peak, q);
  }
  return peak;
}

export function available(db: Db, eqId: string, from: string, to: string, excludeId = -1): number {
  const e = db.equipment.find((x) => x.id === eqId);
  if (!e) return 0;
  return Math.max(0, e.stock - committed(db, eqId, from, to, excludeId));
}

/** Peak demand already promised from today on (open checkouts included); stock may not drop below it. */
export function peakCommitted(db: Db, eqId: string): number {
  const ends = [...db.eqBookings, ...(db.eqHolds ?? [])].filter((b) => HOLDING.includes(b.state)).map((b) => (b.end < TODAY ? TODAY : b.end));
  const until = ends.length ? ends.sort().at(-1)! : TODAY;
  return committed(db, eqId, TODAY, until);
}

export const inclusiveDays = (from: string, to: string) => datesBetween(from, to).length;

export const eqItemsLabel = (b: EqBooking) => b.items.map((i) => `${i.qty} × ${i.name}`).join(', ');

export const EQ_STATE_LABEL: Record<EqState, string> = {
  pending_payment: 'Awaiting payment',
  confirmed: 'Confirmed',
  checked_out: 'Picked up',
  returned: 'Returned',
  cancel_requested: 'Cancellation requested',
  cancelled: 'Cancelled',
  payment_review: 'Payment review',
};

export const EQ_FINANCE_LABEL: Record<EqBooking['finance'], string> = {
  free: 'Free',
  unpaid: 'Unpaid',
  paid: 'Paid',
  partially_refunded: 'Partly refunded',
  refund_due: 'Refund due',
  refunded: 'Refunded',
};

const FEEDBACK_LABEL: Record<FeedbackType, string> = { suggestion: 'Suggestion', concern: 'Concern', incident: 'Incident report' };
const FEEDBACK_STATUS_LABEL: Record<FeedbackStatus, string> = { new: 'New', in_review: 'In review', resolved: 'Resolved' };

const dateSpan = (start: string, end: string) => (start === end ? fmtDateShort(start) : `${fmtDateShort(start)} – ${fmtDateShort(end)}`);

/* ---------- Timeline & notifications ---------- */

export interface TimelineItem {
  id: string;
  kind: 'payment' | 'booking' | 'activity' | 'feedback';
  icon: string;
  title: string;
  detail: string;
  actor: string;
  at: string;
  paymentId?: number;
}

export function timeline(db: Db, h: Homeowner): TimelineItem[] {
  const items: TimelineItem[] = [];
  for (const a of db.activity) {
    // The payment itself is listed below; skip its "recorded" log line to avoid a duplicate.
    if (a.homeownerId !== h.id || a.type === 'payment_recorded') continue;
    items.push({ id: 'a' + a.id, kind: 'activity', icon: activityIcon(a.type), title: a.text, detail: '', actor: a.actor, at: a.at });
  }
  for (const p of db.payments) {
    if (p.homeownerId !== h.id || p.status !== 'paid' || !p.paidAt) continue;
    items.push({
      id: 'p' + p.id,
      kind: 'payment',
      icon: 'wallet',
      title: `Paid ${peso(p.amount)} for ${fmtPeriod(p.period)}`,
      detail: `${METHOD_LABEL[p.method]} · ${p.receipt}`,
      actor: p.source === 'admin' ? `Recorded by ${p.collector}` : 'Resident · PayMongo',
      at: `${p.paidAt}T${p.time}`,
      paymentId: p.id,
    });
  }
  for (const r of db.reservations) {
    if (r.homeownerId !== h.id) continue;
    items.push({
      id: 'r' + r.id,
      kind: 'booking',
      icon: 'calendar',
      title: `Requested ${facility(r.facility).name} for ${fmtDateShort(r.date)}`,
      detail: `${fmtTimeRange(r.start, r.end)} · ${r.status}`,
      actor: 'Resident',
      at: r.requestedAt ?? `${r.createdAt}T08:00`,
    });
  }
  for (const b of db.eqBookings) {
    if (b.homeownerId !== h.id) continue;
    items.push({
      id: 'e' + b.id,
      kind: 'booking',
      icon: 'package',
      title: `Booked ${eqItemsLabel(b)}`,
      detail: `${b.ref} · ${dateSpan(b.start, b.end)} · ${EQ_STATE_LABEL[b.state]} · ${b.total ? `${peso(b.total)} ${EQ_FINANCE_LABEL[b.finance].toLowerCase()}` : 'Free'}`,
      actor: 'Resident',
      at: b.requestedAt ?? `${b.createdAt}T08:00`,
    });
  }
  for (const f of db.feedback) {
    if (f.homeownerId !== h.id) continue;
    items.push({
      id: 'f' + f.id,
      kind: 'feedback',
      icon: f.type === 'incident' ? 'alert' : 'message',
      title: `${FEEDBACK_LABEL[f.type]}: ${f.subject}`,
      detail: [f.ref, FEEDBACK_STATUS_LABEL[f.status]].filter(Boolean).join(' · '),
      actor: 'Resident',
      at: f.createdAt,
    });
    if (f.repliedAt) items.push({ id: 'fr' + f.id, kind: 'feedback', icon: 'message', title: `HOA replied: ${f.subject}`, detail: f.ref, actor: 'HOA officer', at: f.repliedAt });
  }
  return items.sort((a, b) => b.at.localeCompare(a.at));
}

function activityIcon(t: string): string {
  switch (t) {
    case 'created':
      return 'userPlus';
    case 'approved':
      return 'userCheck';
    case 'reminder':
      return 'mail';
    case 'password_reset':
      return 'key';
    case 'archived':
      return 'archive';
    case 'restored':
      return 'restore';
    case 'rate':
      return 'sliders';
    case 'payment_recorded':
    case 'payment_edited':
      return 'receipt';
    default:
      return 'pencil';
  }
}

export type NotifCategory = 'payments' | 'bookings' | 'feedback' | 'other';

export interface Notification {
  id: string;
  cat: NotifCategory;
  icon: string;
  title: string;
  body: string;
  at: string;
  href: string;
  unread: boolean;
}

export function notifications(db: Db, role: 'admin' | 'resident'): Notification[] {
  const out: Omit<Notification, 'unread'>[] = [];
  const name = (id: number) => homeowner(db, id)?.name ?? 'Resident';
  if (role === 'admin') {
    for (const h of db.homeowners.filter((x) => x.status === 'pending')) {
      out.push({ id: 'h' + h.id, cat: 'other', icon: 'userCheck', title: `${h.name} applied for an account`, body: `${addressOf(h)} · ID uploaded`, at: h.createdStamp ?? `${h.createdAt}T08:15`, href: `/admin/applications?id=${h.id}` });
    }
    for (const p of db.payments.filter((x) => x.status === 'paid' && x.paidAt && x.paidAt >= addDays(TODAY, -6))) {
      out.push({ id: 'p' + p.id, cat: 'payments', icon: 'wallet', title: `${name(p.homeownerId)} paid ${peso(p.amount)}`, body: `Dues for ${fmtPeriod(p.period)} · ${METHOD_LABEL[p.method]}`, at: `${p.paidAt}T${p.time}`, href: `/admin/payments?q=${p.receipt}` });
    }
    for (const r of db.reservations.filter((x) => x.createdAt >= addDays(TODAY, -8))) {
      out.push({ id: 'r' + r.id, cat: 'bookings', icon: 'calendar', title: `${facility(r.facility).name} request from ${name(r.homeownerId)}`, body: `${fmtDateShort(r.date)} · ${fmtTimeRange(r.start, r.end)}`, at: r.requestedAt ?? `${r.createdAt}T10:00`, href: `/admin/bookings?q=${r.ref}` });
    }
    for (const b of db.eqBookings.filter((x) => x.createdAt >= addDays(TODAY, -8))) {
      out.push({ id: 'e' + b.id, cat: 'bookings', icon: 'package', title: `Equipment booking from ${name(b.homeownerId)}`, body: `${b.ref} · ${eqItemsLabel(b)} · ${EQ_STATE_LABEL[b.state]}`, at: b.requestedAt ?? `${b.createdAt}T11:00`, href: `/admin/bookings?tab=equipment&q=${b.ref}` });
    }
    for (const f of db.feedback.filter((x) => x.createdAt >= addDays(TODAY, -10) + 'T00:00')) {
      out.push({ id: 'f' + f.id, cat: 'feedback', icon: f.type === 'incident' ? 'alert' : 'message', title: `${f.type === 'incident' ? 'Incident report' : f.type === 'concern' ? 'Concern' : 'Suggestion'}: ${f.subject}`, body: name(f.homeownerId), at: f.createdAt, href: `/admin/feedback?id=${f.id}` });
    }
    for (const a of db.activity.filter((x) => x.type === 'reminder' && x.at >= addDays(TODAY, -10))) {
      out.push({ id: 'a' + a.id, cat: 'other', icon: 'mail', title: `Reminder sent to ${name(a.homeownerId)}`, body: a.text, at: a.at, href: `/admin/homeowners/${a.homeownerId}` });
    }
  } else {
    const mine = db.meId;
    for (const a of db.announcements.filter((x) => !x.archived)) {
      out.push({ id: 'n' + a.id, cat: 'other', icon: 'megaphone', title: a.title, body: `Posted by ${a.postedBy}`, at: a.postedAt, href: `/home#announcements` });
    }
    for (const p of db.payments.filter((x) => x.homeownerId === mine && x.status === 'paid' && x.paidAt)) {
      out.push({ id: 'p' + p.id, cat: 'payments', icon: 'receipt', title: `Payment received — ${fmtPeriod(p.period)}`, body: `${peso(p.amount)} · ${p.receipt}`, at: `${p.paidAt}T${p.time}`, href: `/dues` });
    }
    for (const r of db.reservations.filter((x) => x.homeownerId === mine)) {
      out.push({ id: 'r' + r.id, cat: 'bookings', icon: 'calendar', title: `${facility(r.facility).name} booking ${r.status === 'approved' ? 'approved' : r.status === 'rejected' ? 'not approved' : 'received'}`, body: `${fmtDateShort(r.date)} · ${fmtTimeRange(r.start, r.end)}`, at: r.requestedAt ?? `${r.createdAt}T10:00`, href: `/reserve` });
    }
    for (const b of db.eqBookings.filter((x) => x.homeownerId === mine)) {
      out.push({ id: 'e' + b.id, cat: 'bookings', icon: 'package', title: `Equipment ${b.ref} · ${EQ_STATE_LABEL[b.state]}`, body: eqItemsLabel(b), at: b.requestedAt ?? `${b.createdAt}T11:00`, href: `/equipment` });
    }
    for (const f of db.feedback.filter((x) => x.homeownerId === mine && x.repliedAt)) {
      out.push({ id: 'f' + f.id, cat: 'feedback', icon: 'message', title: `The HOA replied: ${f.subject}`, body: f.reply.slice(0, 80), at: f.repliedAt!, href: `/feedback?id=${f.id}` });
    }
    for (const a of db.activity.filter((x) => x.homeownerId === mine && x.type === 'reminder')) {
      out.push({ id: 'a' + a.id, cat: 'payments', icon: 'mail', title: 'Dues reminder', body: a.text, at: a.at, href: `/dues` });
    }
  }
  const cursor = db.reads[role];
  return out
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 25)
    .map((n) => ({ ...n, unread: n.at > cursor }));
}

/* ---------- Misc ---------- */

export const sum = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + f(x), 0);


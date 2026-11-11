import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { manilaParts } from '@/lib/dates';
import { serverNow } from '@/lib/env';
import type { SessionCtx } from '@/lib/session';
import { adminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import type { Activity, Announcement, Db, EqBooking, Equipment, Feedback, Homeowner, Payment, Reservation } from '@/lib/types';

/**
 * Loads the role-scoped snapshot the UI renders from. Admin snapshots read every
 * table (RLS: is_admin). Resident snapshots read only their own rows plus
 * anonymous occupancy for availability.
 */

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const peso = (c: number | string | null | undefined) => (c == null ? 0 : Number(c) / 100);
const day = (iso: string | null | undefined) => (iso ? manilaParts(iso).date : null);
const stamp = (iso: string | null | undefined) => {
  if (!iso) return null;
  const p = manilaParts(iso);
  return `${p.date}T${p.time}`;
};
const ym = (d: string | null) => (d ? d.slice(0, 7) : null);

/** PostgREST renders tstzrange as ["2026-11-21 06:00:00+00","2026-11-21 10:00:00+00"). */
export function parseSlot(range: string): { date: string; start: number; end: number } {
  const m = /^[[(]"?([^",]+)"?,"?([^",)\]]+)"?[)\]]$/.exec(range);
  if (!m) throw new Error(`Unexpected slot ${range}`);
  const a = manilaParts(new Date(m[1].replace(' ', 'T').replace(/\+00$/, 'Z')).toISOString());
  const b = manilaParts(new Date(m[2].replace(' ', 'T').replace(/\+00$/, 'Z')).toISOString());
  const endHour = Number(b.time.slice(0, 2)) + (b.date > a.date ? 24 : 0);
  return { date: a.date, start: Number(a.time.slice(0, 2)), end: endHour };
}

/** Every row of a table, paged by a unique ordering (single key or composite primary key). */
async function all(sb: SupabaseClient, table: string, select: string, order: string | string[] = 'id'): Promise<Row[]> {
  const out: Row[] = [];
  const size = 1000;
  const keys = typeof order === 'string' ? [order] : order;
  for (let from = 0; ; from += size) {
    let q = sb.from(table).select(select);
    for (const k of keys) q = q.order(k, { ascending: true });
    const { data, error } = await q.range(from, from + size - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    out.push(...((data ?? []) as unknown as Row[]));
    if (!data || data.length < size) return out;
  }
}

async function signedUrls(bucket: string, paths: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const unique = [...new Set(paths.filter(Boolean))];
  if (!unique.length) return map;
  const { data } = await adminClient().storage.from(bucket).createSignedUrls(unique, 3600);
  for (const r of data ?? []) if (r.signedUrl && r.path) map.set(r.path, r.signedUrl);
  return map;
}

function mapHomeowner(h: Row, prof: Row | undefined, app: Row | undefined, members: Row[], photo: string | null, meId: number, rates: Row[]): Homeowner {
  return {
    id: h.id,
    first: h.first_name,
    last: h.last_name,
    name: `${h.first_name} ${h.last_name}`,
    street: h.street,
    house: h.house,
    username: prof?.username ?? '',
    email: h.email ?? '',
    contact: h.contact ?? '',
    monthlyDue: peso(h.monthly_due_centavos),
    rates: rates.map((r) => ({ from: r.effective_from.slice(0, 7), due: peso(r.monthly_due_centavos) })).sort((a, b) => a.from.localeCompare(b.from)),
    status: h.status,
    archived: !!h.archived_at,
    prevStatus: h.prev_status,
    duesStart: ym(h.dues_start),
    createdAt: day(h.created_at)!,
    createdStamp: stamp(h.created_at)!,
    ownership: h.ownership,
    emergency: { name: h.emergency_name ?? '', phone: h.emergency_phone ?? '', relation: h.emergency_relation ?? '' },
    household: members.map((m) => ({ name: m.name, relation: m.relation })),
    hasAccount: !!prof,
    idFront: !!app?.id_front_path,
    idBack: !!app?.id_back_path,
    photo,
    isMe: h.id === meId || undefined,
  };
}

function mapPayment(p: Row): Payment {
  const at = p.paid_at ? manilaParts(p.paid_at) : null;
  return {
    id: p.id,
    receipt: p.receipt_no ?? '',
    homeownerId: p.homeowner_id,
    period: p.period.slice(0, 7),
    amount: peso(p.amount_centavos),
    method: p.method,
    paidAt: at?.date ?? null,
    time: at?.time ?? '00:00',
    source: p.source,
    reference: p.reference ?? '',
    collector: p.collector_name ?? '',
    notes: p.notes ?? '',
    status: p.status,
    archived: !!p.archived_at,
    residentArchived: !!p.resident_archived_at,
  };
}

function mapReservation(r: Row): Reservation {
  const s = parseSlot(r.slot);
  return {
    id: r.id,
    ref: r.ref,
    homeownerId: r.homeowner_id,
    residentName: r.resident_name_snapshot,
    facility: r.facility_id,
    date: s.date,
    start: s.start,
    end: s.end,
    total: peso(r.total_centavos),
    paid: peso(r.paid_centavos),
    paidAt: day(r.paid_at),
    method: r.method ?? 'gcash',
    receipt: r.receipt_no ?? '',
    status: r.status,
    review: r.review,
    archived: !!r.archived_at,
    createdAt: day(r.created_at)!,
    requestedAt: stamp(r.created_at)!,
    purpose: r.purpose ?? '',
  };
}

const mapEquipment = (e: Row): Equipment => ({
  id: String(e.id),
  name: e.name,
  category: e.category,
  stock: e.stock,
  rate: e.rate_centavos == null ? null : peso(e.rate_centavos),
  enabled: e.enabled,
  notes: e.notes ?? '',
});

function mapEqBooking(b: Row, items: Row[]): EqBooking {
  return {
    id: b.id,
    ref: b.ref,
    homeownerId: b.homeowner_id,
    items: items.map((i) => ({ eqId: String(i.equipment_id), name: i.name_snapshot, qty: i.qty, rate: peso(i.rate_centavos_snapshot) })),
    start: b.start_date,
    end: b.end_date,
    days: b.days,
    total: peso(b.total_centavos),
    refunded: peso(b.refunded_centavos),
    state: b.state,
    finance: b.finance,
    mode: b.mode,
    pickedUpAt: day(b.picked_up_at),
    returnedAt: day(b.returned_at),
    paidAt: day(b.paid_at),
    createdAt: day(b.created_at)!,
    requestedAt: stamp(b.created_at)!,
    checkoutRef: b.checkout_ref ?? '',
  };
}

const mapAnnouncement = (a: Row): Announcement => ({
  id: a.id,
  title: a.title,
  body: a.body,
  postedBy: a.posted_by_name,
  postedAt: stamp(a.posted_at)!,
  archived: !!a.archived_at,
});

function mapFeedback(f: Row, photos: Row[], urls: Map<string, string>): Feedback {
  return {
    id: f.id,
    homeownerId: f.homeowner_id,
    type: f.type,
    subject: f.subject,
    message: f.message,
    status: f.status,
    reply: f.reply ?? '',
    repliedAt: stamp(f.replied_at),
    createdAt: stamp(f.created_at)!,
    photos: photos.map((p) => p.caption || 'Photo'),
    photoUrls: photos.map((p) => (p.path ? urls.get(p.path) ?? null : null)),
    ref: f.ref ?? '',
    category: f.category ?? '',
    location: f.location ?? '',
    incidentDate: f.incident_date ?? '',
    urgency: f.urgency,
    archived: !!f.archived_at,
    residentArchived: !!f.resident_archived_at,
  };
}

const mapActivity = (a: Row): Activity => ({
  id: a.id,
  homeownerId: a.homeowner_id,
  type: a.type,
  text: a.text,
  actor: a.actor_name,
  at: stamp(a.at)!,
});

const groupBy = <T extends Row>(rows: T[], key: string) => {
  const m = new Map<unknown, T[]>();
  for (const r of rows) {
    const k = r[key];
    const list = m.get(k);
    if (list) list.push(r);
    else m.set(k, [r]);
  }
  return m;
};

async function readCursor(sb: SupabaseClient, userId: string): Promise<string> {
  const { data } = await sb.from('notification_reads').select('read_until').eq('user_id', userId).maybeSingle();
  return data?.read_until ? stamp(data.read_until)! : '1970-01-01T00:00';
}

/*
 * D28 — a booking exists once it is paid. Booking creates the row first so PayMongo has something to settle;
 * until then it is an unfinished checkout and no screen lists it. The expire-holds job deletes them.
 * Exception: a payment PayMongo reported but that didn't match (attempt in review) keeps its booking visible.
 */
const isUnfinishedReservation = (r: Row) => r.status === 'pending' && Number(r.paid_centavos) === 0;
/** An equipment checkout in progress: hidden, but its units stay held until the checkout expires. */
const isOpenHold = (b: Row) => b.state === 'pending_payment' && b.finance === 'unpaid';
/** An equipment checkout that expired or was abandoned before payment. */
const isAbandoned = (b: Row) => b.state === 'cancelled' && b.finance === 'unpaid';

/** `purpose:target` of attempts waiting for an officer (RLS: officers see all, residents their own). */
async function attemptsInReview(sb: SupabaseClient): Promise<Set<string>> {
  const { data } = await sb.from('payment_attempts').select('purpose, target_id').eq('status', 'review');
  return new Set((data ?? []).map((a) => `${a.purpose}:${a.target_id}`));
}

function bookingLists(reservations: Row[], bookings: Row[], itemsBy: Map<unknown, Row[]>, review: Set<string>) {
  const visible: Reservation[] = [];
  for (const r of reservations) {
    const inReview = review.has(`facility:${r.id}`);
    if (isUnfinishedReservation(r) && !inReview) continue;
    visible.push(inReview ? { ...mapReservation(r), paymentReview: true } : mapReservation(r));
  }
  const eqBookings: EqBooking[] = [];
  const eqHolds: EqBooking[] = [];
  for (const b of bookings) {
    const inReview = review.has(`equipment:${b.id}`);
    const mapped = mapEqBooking(b, itemsBy.get(b.id) ?? []);
    if (inReview) eqBookings.push({ ...mapped, paymentReview: true });
    else if (isOpenHold(b)) eqHolds.push(mapped);
    else if (!isAbandoned(b)) eqBookings.push(mapped);
  }
  return { reservations: visible, eqBookings, eqHolds };
}

export async function loadAdminDb(s: SessionCtx): Promise<Db> {
  const sb = await createClient();
  const [homeowners, profiles, applications, members, rates, payments, reservations, equipment, bookings, items, announcements, feedback, photos, activity, cursor, review] = await Promise.all([
    all(sb, 'homeowners', '*'),
    all(sb, 'profiles', 'id, homeowner_id, username, photo_path, role'),
    all(sb, 'applications', 'homeowner_id, id_front_path, id_back_path'),
    all(sb, 'household_members', 'homeowner_id, name, relation'),
    all(sb, 'dues_rates', 'homeowner_id, effective_from, monthly_due_centavos', ['homeowner_id', 'effective_from']),
    all(sb, 'payments', 'id, homeowner_id, period, amount_centavos, method, source, status, paid_at, receipt_no, reference, notes, collector_name, archived_at, resident_archived_at'),
    all(sb, 'reservations', 'id, ref, homeowner_id, resident_name_snapshot, facility_id, slot, total_centavos, paid_centavos, paid_at, method, receipt_no, status, review, archived_at, created_at, purpose'),
    all(sb, 'equipment', '*'),
    all(sb, 'equipment_bookings', '*'),
    all(sb, 'equipment_booking_items', 'booking_id, equipment_id, name_snapshot, qty, rate_centavos_snapshot', ['booking_id', 'equipment_id']),
    all(sb, 'announcements', '*'),
    all(sb, 'feedback', '*'),
    all(sb, 'feedback_photos', 'id, feedback_id, path, caption'),
    all(sb, 'activity_log', 'id, homeowner_id, type, text, actor_name, at'),
    readCursor(sb, s.userId),
    attemptsInReview(sb),
  ]);
  const profByHome = new Map(profiles.filter((p) => p.homeowner_id).map((p) => [p.homeowner_id, p]));
  const appByHome = new Map(applications.map((a) => [a.homeowner_id, a]));
  const memByHome = groupBy(members, 'homeowner_id');
  const ratesByHome = groupBy(rates, 'homeowner_id');
  const avatars = await signedUrls('avatars', [...profiles.map((p) => p.photo_path), s.photoPath ?? '']);
  const photoUrls = await signedUrls('incident-photos', photos.map((p) => p.path));
  const itemsBy = groupBy(items, 'booking_id');
  const lists = bookingLists(reservations, bookings, itemsBy, review);
  const photosBy = groupBy(photos, 'feedback_id');
  return {
    homeowners: homeowners.map((h) => {
      const prof = profByHome.get(h.id);
      return mapHomeowner(h, prof, appByHome.get(h.id), memByHome.get(h.id) ?? [], prof?.photo_path ? avatars.get(prof.photo_path) ?? null : null, 0, ratesByHome.get(h.id) ?? []);
    }),
    payments: payments.map(mapPayment),
    reservations: lists.reservations,
    equipment: equipment.map(mapEquipment),
    eqBookings: lists.eqBookings,
    eqHolds: lists.eqHolds,
    announcements: announcements.map(mapAnnouncement),
    feedback: feedback.map((f) => mapFeedback(f, photosBy.get(f.id) ?? [], photoUrls)),
    activity: activity.map(mapActivity),
    reads: { admin: cursor, resident: cursor },
    admin: {
      name: s.displayName || s.email,
      first: (s.displayName || s.email).split(' ')[0],
      title: s.title || 'HOA Officer',
      username: s.username ?? '',
      email: s.email,
      photo: s.photoPath ? avatars.get(s.photoPath) ?? null : null,
    },
    meId: 0,
    now: serverNow().toISOString(),
  };
}

export async function loadResidentDb(s: SessionCtx): Promise<Db> {
  const sb = await createClient();
  const me = s.homeownerId!;
  const today = manilaParts(serverNow().toISOString()).date;
  const [home, members, rates, application, payments, reservations, occupancy, equipment, bookings, items, commitments, announcements, feedback, photos, reminders, cursor, review] = await Promise.all([
    sb.from('homeowners').select('*').eq('id', me).single(),
    all(sb, 'household_members', 'homeowner_id, name, relation'),
    all(sb, 'dues_rates', 'homeowner_id, effective_from, monthly_due_centavos', ['homeowner_id', 'effective_from']),
    sb.from('applications').select('homeowner_id, id_front_path, id_back_path').eq('homeowner_id', me).maybeSingle(),
    all(sb, 'payments', 'id, homeowner_id, period, amount_centavos, method, source, status, paid_at, receipt_no, reference, notes, collector_name, archived_at, resident_archived_at'),
    all(sb, 'reservations', 'id, ref, homeowner_id, resident_name_snapshot, facility_id, slot, total_centavos, paid_centavos, paid_at, method, receipt_no, status, review, archived_at, created_at, purpose'),
    sb.rpc('get_occupancy', { p_from: today, p_to: new Date(Date.parse(today) + 200 * 864e5).toISOString().slice(0, 10) }),
    all(sb, 'equipment', '*'),
    all(sb, 'equipment_bookings', '*'),
    all(sb, 'equipment_booking_items', 'booking_id, equipment_id, name_snapshot, qty, rate_centavos_snapshot', ['booking_id', 'equipment_id']),
    sb.rpc('get_equipment_commitments'),
    all(sb, 'announcements', '*'),
    all(sb, 'feedback', '*'),
    all(sb, 'feedback_photos', 'id, feedback_id, path, caption'),
    all(sb, 'activity_log', 'id, homeowner_id, type, text, actor_name, at'),
    readCursor(sb, s.userId),
    attemptsInReview(sb),
  ]);
  if (home.error) throw new Error(`homeowner: ${home.error.message}`);
  const avatars = await signedUrls('avatars', [s.photoPath ?? '']);
  const photoUrls = await signedUrls('incident-photos', photos.map((p) => p.path));
  const itemsBy = groupBy(items, 'booking_id');
  const lists = bookingLists(reservations, bookings, itemsBy, review);
  const ownIds = new Set(reservations.map((r) => r.id));
  const others: Reservation[] = ((occupancy.data ?? []) as Row[])
    .filter((o) => !ownIds.has(o.id))
    .map((o) => ({
      id: o.id,
      ref: '',
      homeownerId: 0,
      residentName: '',
      facility: o.facility_id,
      date: o.slot_date,
      start: o.start_hour,
      end: o.end_hour,
      total: 0,
      paid: o.paid ? 1 : 0,
      paidAt: null,
      method: 'gcash',
      receipt: '',
      status: o.status,
      review: o.review,
      archived: false,
      createdAt: o.slot_date,
      purpose: '',
    }));
  const eqById = new Map(equipment.map((e) => [e.id, e]));
  // Own rows (including unfinished checkouts) are excluded from the anonymous commitments so nothing counts twice.
  const ownBookingIds = new Set(bookings.map((b) => b.id));
  const otherBookings: EqBooking[] = ((commitments.data ?? []) as Row[])
    .filter((c) => !ownBookingIds.has(c.id))
    .map((c) => ({
      id: c.id,
      ref: '',
      homeownerId: 0,
      items: (c.items as Row[]).map((i) => ({ eqId: String(i.equipment_id), name: eqById.get(i.equipment_id)?.name ?? '', qty: i.qty, rate: 0 })),
      start: c.start_date,
      end: c.end_date,
      days: 0,
      total: 0,
      refunded: 0,
      state: c.state,
      finance: 'unpaid',
      mode: 'live',
      pickedUpAt: null,
      returnedAt: null,
      paidAt: null,
      createdAt: c.start_date,
      checkoutRef: '',
    }));
  const photosBy = groupBy(photos, 'feedback_id');
  return {
    homeowners: [mapHomeowner(home.data, { username: s.username }, application.data ?? undefined, members, s.photoPath ? avatars.get(s.photoPath) ?? null : null, me, rates)],
    payments: payments.map(mapPayment),
    reservations: [...lists.reservations, ...others],
    equipment: equipment.map(mapEquipment),
    eqBookings: [...lists.eqBookings, ...otherBookings],
    eqHolds: lists.eqHolds,
    announcements: announcements.map(mapAnnouncement),
    feedback: feedback.map((f) => mapFeedback(f, photosBy.get(f.id) ?? [], photoUrls)),
    activity: reminders.map(mapActivity),
    reads: { admin: cursor, resident: cursor },
    admin: { name: 'Manuela 4B HOA', first: 'HOA', title: 'Homeowners Association', username: '', email: '', photo: null },
    meId: me,
    now: serverNow().toISOString(),
  };
}

/**
 * Deterministic mock database. Seeded RNG so server and client renders agree
 * and every reviewer sees the same story (Maria Clara Santos owes Oct + Nov,
 * four applications are waiting, one sound system is overdue, etc.).
 */
import { CUR, TODAY, addDays, addMonths, daysInMonth, diffDays, minStr, monthsBetween, pad } from './dates';
import { conflictsOf, facility, priceOf, randomRef } from './domain';
import { STREETS } from './types';
import type { Activity, Db, EqBooking, EqFinance, EqState, FacilityId, Feedback, Homeowner, Method, Ownership, Reservation, Street } from './types';

const FIRST = ['Jose', 'Juan', 'Ana', 'Rosa', 'Carlo', 'Liza', 'Mark', 'Grace', 'Paolo', 'Jasmine', 'Teresa', 'Miguel', 'Kristine', 'Andres', 'Bea', 'Noel', 'Rhea', 'Dennis', 'Camille', 'Francis', 'Joy', 'Arnel', 'Lorna', 'Victor', 'Cecilia', 'Benjie', 'Marites', 'Aileen', 'Rodel', 'Marivic', 'Jerome', 'Sheila', 'Edgar', 'Trina', 'Allan', 'Pia', 'Romeo', 'Nina', 'Gilbert', 'Divina', 'Ronald', 'Mylene', 'Patrick', 'Erlinda', 'Joel', 'Charmaine', 'Rey', 'Lourdes'];
const LAST = ['Reyes', 'Cruz', 'Bautista', 'Garcia', 'Mendoza', 'Torres', 'Villanueva', 'Ramos', 'Aquino', 'Navarro', 'Castillo', 'Flores', 'Gonzales', 'Salazar', 'Domingo', 'Mercado', 'Pascual', 'Dizon', 'Manalo', 'Soriano', 'Lim', 'Tan', 'Ocampo', 'Rivera', 'De Leon', 'Aguilar', 'Valdez', 'Fernandez', 'Panganiban', 'Javier', 'Robles', 'Del Rosario', 'Lopez', 'Marquez', 'Cabrera', 'Esguerra', 'Galang', 'Yap', 'Sison'];
const PURPOSES: Record<FacilityId, string[]> = {
  court: ['Basketball practice', 'Badminton with family', 'Weekend league game', "Kids' sports clinic"],
  tennis: ['Doubles practice', 'Tennis lesson'],
  clubhouse: ['Birthday party', 'Baptism reception', 'Family reunion', 'Street meeting', 'Christmas party'],
};
const OFFICERS = ['Ramon dela Cruz', 'Liza Mercado'];

export function buildDb(): Db {
  let seed = 20261110;
  const rnd = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ri = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const pick = <T,>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const chance = (p: number) => rnd() < p;
  const pickW = <T,>(pairs: [T, number][]): T => {
    let r = rnd();
    for (const [v, w] of pairs) if ((r -= w) <= 0) return v;
    return pairs[pairs.length - 1][0];
  };
  const phone = () => `09${ri(15, 99)} ${ri(100, 999)} ${ri(1000, 9999)}`;
  let refSeed = 1;
  const code = (len = 8) => randomRef(refSeed++ * 7919 + 13, len);

  const db: Db = {
    homeowners: [],
    payments: [],
    reservations: [],
    equipment: [],
    eqBookings: [],
    announcements: [],
    feedback: [],
    activity: [],
    reads: { admin: '2026-11-09T20:00', resident: '2026-11-08T20:00' },
    admin: { name: 'Ramon dela Cruz', first: 'Ramon', title: 'HOA Treasurer', username: 'admin.ramon', email: 'ramon.delacruz@manuela4b.org', photo: null },
    meId: 0,
    clock: 0,
  };

  /* ---------- Homeowners ---------- */
  type Profile = 'punctual' | 'late' | 'chronic' | 'partial';
  const profiles = new Map<number, Profile>();
  const used = new Set<string>(['Maria Clara Santos']);
  const counts = [12, 11, 13, 12, 10, 11, 12];
  let hid = 1;
  STREETS.forEach((street, si) => {
    let house = ri(1, 4);
    for (let k = 0; k < counts[si]; k++) {
      const isMe = si === 3 && k === 4;
      let first: string;
      let last: string;
      do {
        first = pick(FIRST);
        last = pick(LAST);
      } while (used.has(`${first} ${last}`));
      used.add(`${first} ${last}`);
      if (isMe) {
        first = 'Maria Clara';
        last = 'Santos';
      }
      const r = rnd();
      const profile: Profile = isMe ? 'punctual' : r < 0.56 ? 'punctual' : r < 0.8 ? 'late' : r < 0.9 ? 'chronic' : 'partial';
      const duesStart = isMe ? '2025-01' : chance(0.72) ? '2025-01' : addMonths('2025-01', ri(1, 18));
      const slug = `${first.split(' ')[0]}.${last}`.toLowerCase().replace(/\s+/g, '');
      const h: Homeowner = {
        id: hid++,
        first,
        last,
        name: `${first} ${last}`,
        street: street as Street,
        house: String(house),
        username: isMe ? 'mcsantos' : slug.replace('.', '') + (chance(0.3) ? ri(1, 99) : ''),
        email: isMe ? 'mariaclara.santos@gmail.com' : `${slug}${chance(0.4) ? ri(1, 99) : ''}@${pick(['gmail.com', 'gmail.com', 'yahoo.com', 'outlook.com'])}`,
        contact: isMe ? '0917 482 3391' : phone(),
        monthlyDue: isMe ? 250 : chance(0.9) ? 250 : pick([300, 300, 200]),
        status: 'active',
        archived: false,
        prevStatus: null,
        duesStart,
        createdAt: addDays(`${duesStart}-01`, -ri(2, 40)),
        ownership: isMe ? 'Owner' : pickW<Ownership>([['Owner', 0.7], ['Tenant', 0.22], ['Caretaker', 0.08]]),
        emergency: isMe ? { name: 'Jun Santos', phone: '0918 220 7741', relation: 'Spouse' } : { name: `${pick(FIRST)} ${last}`, phone: phone(), relation: pick(['Spouse', 'Sibling', 'Parent', 'Child']) },
        household: isMe
          ? [
              { name: 'Jun Santos', relation: 'Spouse' },
              { name: 'Bea Santos', relation: 'Daughter' },
              { name: 'Isabel Santos', relation: 'Mother' },
            ]
          : Array.from({ length: ri(0, 3) }, () => ({ name: `${pick(FIRST)} ${last}`, relation: pick(['Spouse', 'Child', 'Parent', 'Sibling', 'Relative']) })),
        hasAccount: isMe || chance(0.86),
        idFront: true,
        idBack: true,
        photo: null,
        isMe,
      };
      if (isMe) db.meId = h.id;
      profiles.set(h.id, profile);
      db.homeowners.push(h);
      house += ri(1, 3);
    }
  });

  const others = db.homeowners.filter((h) => !h.isMe);
  others[7].monthlyDue = 0; // officer exemption
  for (const i of [12, 33, 51, 70]) others[i].status = 'inactive';
  for (const i of [24, 60]) Object.assign(others[i], { archived: true, prevStatus: 'active', status: 'inactive' });

  /* ---------- Dues payments ---------- */
  let pid = 1;
  const addPay = (h: Homeowner, period: string, amount: number, date: string) => {
    if (date > TODAY) date = TODAY;
    const legacy = period < '2025-05' && chance(0.14);
    const source = legacy ? 'admin' : chance(0.8) ? 'paymongo' : 'admin';
    const method: Method = legacy ? 'cash' : chance(0.62) ? 'gcash' : 'maya';
    db.payments.push({
      id: pid++,
      receipt: source === 'paymongo' ? 'PM-' + code(8) : 'ADM',
      homeownerId: h.id,
      period,
      amount,
      method,
      paidAt: date,
      time: `${pad(ri(7, 21))}:${pad(ri(0, 59))}`,
      source,
      reference: source === 'paymongo' ? 'cs_' + code(12).toLowerCase() : legacy ? '' : method === 'gcash' ? `${ri(1000, 9999)} ${ri(100, 999)} ${ri(100000, 999999)}` : code(12),
      collector: source === 'admin' ? pick(OFFICERS) : '',
      notes: legacy ? 'Collected at the HOA office' : '',
      status: 'paid',
      archived: false,
      residentArchived: false,
    });
  };
  const lateDate = (p: string) => {
    if (chance(0.7)) return `${p}-${pad(ri(11, Math.min(28, daysInMonth(p))))}`;
    return `${addMonths(p, 1)}-${pad(ri(1, 20))}`;
  };

  for (const h of db.homeowners) {
    if (!h.duesStart || h.monthlyDue === 0) continue;
    const profile = profiles.get(h.id)!;
    const months = monthsBetween(h.duesStart, CUR);
    const gap = profile === 'chronic' ? ri(3, 7) : 0;
    months.forEach((p, idx) => {
      const fromEnd = months.length - 1 - idx;
      const due = h.monthlyDue;
      if (p === CUR) {
        const prob = profile === 'punctual' ? 0.72 : profile === 'partial' ? 0.2 : 0.12;
        if (chance(prob)) addPay(h, p, due, `${p}-${pad(ri(1, 9))}`);
        return;
      }
      if (h.status === 'inactive' && fromEnd < 3) return;
      switch (profile) {
        case 'punctual':
          if (chance(0.96)) addPay(h, p, due, `${p}-${pad(ri(1, 10))}`);
          return;
        case 'late':
          if (chance(0.9)) addPay(h, p, due, lateDate(p));
          return;
        case 'chronic':
          if (fromEnd >= gap && chance(0.75)) addPay(h, p, due, lateDate(p));
          return;
        case 'partial':
          if (fromEnd === 1 && chance(0.6)) addPay(h, p, due / 2, `${p}-${pad(ri(3, 12))}`);
          else if (chance(0.5)) {
            addPay(h, p, due / 2, `${p}-${pad(ri(2, 9))}`);
            addPay(h, p, due / 2, lateDate(p));
          } else if (chance(0.9)) addPay(h, p, due, `${p}-${pad(ri(4, 15))}`);
          return;
      }
    });
  }
  // Maria: paid every month through September 2026; October and November still open.
  db.payments = db.payments.filter((p) => p.homeownerId !== db.meId);
  const meHome = db.homeowners.find((h) => h.isMe)!;
  monthsBetween('2025-01', '2026-09').forEach((p, i) => addPay(meHome, p, 250, `${p}-${pad(3 + (i % 6))}`));

  // Chronological ADM numbering per year.
  db.payments.sort((a, b) => (a.paidAt! + a.time).localeCompare(b.paidAt! + b.time));
  const admSeq: Record<string, number> = {};
  for (const p of db.payments) {
    if (p.receipt !== 'ADM') continue;
    const y = p.paidAt!.slice(0, 4);
    admSeq[y] = (admSeq[y] ?? 0) + 1;
    p.receipt = `ADM-${y}-${pad(admSeq[y], 4)}`;
  }
  db.payments.forEach((p, i) => (p.id = i + 1));
  pid = db.payments.length + 1;

  // Legacy undated "pending" rows (checkout started, never confirmed).
  for (const h of [others[3], others[29], others[45]]) {
    db.payments.push({ id: pid++, receipt: '', homeownerId: h.id, period: CUR, amount: h.monthlyDue, method: 'gcash', paidAt: null, time: '00:00', source: 'paymongo', reference: 'cs_' + code(12).toLowerCase(), collector: '', notes: 'Checkout opened, payment not confirmed', status: 'pending', archived: false, residentArchived: false });
  }

  /* ---------- Pending applications ---------- */
  const applicants: [string, string, Street, string, string][] = [
    ['Shiela Mae', 'Castro', 'Duhat', '2026-11-03', '41'],
    ['Kevin', 'Bautista', 'Ubas', '2026-11-05', '38'],
    ['Angelica', 'Ramos', 'Santol', '2026-11-07', '29'],
    ['Ferdinand', 'Uy', 'Atis', '2026-11-09', '33'],
  ];
  applicants.forEach(([first, last, street, createdAt, house], i) => {
    db.homeowners.push({
      id: hid++,
      first,
      last,
      name: `${first} ${last}`,
      street,
      house,
      username: `${first.split(' ')[0]}${last}`.toLowerCase(),
      email: `${first.split(' ')[0]}.${last}`.toLowerCase() + '@gmail.com',
      contact: phone(),
      monthlyDue: 250,
      status: 'pending',
      archived: false,
      prevStatus: null,
      duesStart: null,
      createdAt,
      ownership: i === 1 ? 'Tenant' : 'Owner',
      emergency: { name: '', phone: '', relation: '' },
      household: [],
      hasAccount: true,
      idFront: true,
      idBack: i !== 0, // legacy application without a back image
      photo: null,
    });
  });

  /* ---------- Facility reservations ---------- */
  const active = db.homeowners.filter((h) => h.status === 'active' && h.hasAccount && !h.isMe && !h.archived);
  let rid = 1;
  const addRes = (o: Partial<Reservation> & Pick<Reservation, 'homeownerId' | 'facility' | 'date' | 'start' | 'end'>) => {
    const total = priceOf(o.start, o.end);
    const r: Reservation = {
      id: rid,
      ref: `RSV-${pad(1000 + rid, 4)}`,
      residentName: db.homeowners.find((h) => h.id === o.homeownerId)!.name,
      total,
      paid: 0,
      paidAt: null,
      method: chance(0.6) ? 'gcash' : 'maya',
      receipt: '',
      status: 'pending',
      review: null,
      archived: false,
      createdAt: minStr(addDays(o.date, -ri(2, 18)), TODAY),
      purpose: pick(PURPOSES[o.facility]),
      ...o,
    };
    r.total = total;
    if (r.paid > 0) {
      r.receipt = r.receipt || 'PM-' + code(8);
      r.paidAt = r.paidAt ?? r.createdAt;
    }
    rid++;
    db.reservations.push(r);
    return r;
  };
  // Maria's bookings.
  addRes({ homeownerId: db.meId, facility: 'court', date: '2026-10-03', start: 7, end: 9, status: 'approved', paid: 400, createdAt: '2026-09-28', purpose: 'Badminton with family' });
  addRes({ homeownerId: db.meId, facility: 'clubhouse', date: '2026-11-21', start: 14, end: 18, status: 'approved', paid: 1000, createdAt: '2026-11-02', purpose: "Bea's 18th birthday" });
  addRes({ homeownerId: db.meId, facility: 'court', date: '2026-11-15', start: 17, end: 19, status: 'pending', createdAt: '2026-11-09', purpose: 'Basketball with neighbors' });

  // Spread over the past year, then a denser run for the coming six weeks.
  const ranges: [string, number, number][] = [
    ['2025-11-01', 405, 110],
    [TODAY, 42, 150],
  ];
  for (const [from, span, cap] of ranges) {
    for (let i = 0; i < 200 && db.reservations.length < cap; i++) {
      const h = pick(active);
      const fac = pickW<FacilityId>([['court', 0.5], ['clubhouse', 0.34], ['tennis', 0.16]]);
      const date = addDays(from, ri(0, span));
      const dur = fac === 'clubhouse' ? ri(2, 5) : ri(1, 3);
      const start = ri(6, 22 - dur);
      const end = start + dur;
      const future = date >= TODAY;
      const status = future ? (chance(0.72) ? 'approved' : 'pending') : pickW<Reservation['status']>([['approved', 0.84], ['rejected', 0.08], ['pending', 0.08]]);
      const total = priceOf(start, end);
      const paid = status === 'approved' ? total : 0;
      if (status === 'approved' && conflictsOf(db, { id: -1, facility: fac, date, start, end }).length) continue;
      if (date === TODAY && start <= 9) continue;
      if (db.reservations.some((r) => r.homeownerId === db.meId && r.date === date && facility(r.facility).venue === facility(fac).venue && r.start < end && start < r.end)) continue;
      addRes({ homeownerId: h.id, facility: fac, date, start, end, status, paid });
    }
  }
  // A paid request that lost the slot race — needs officer review.
  const target = db.reservations.find((r) => r.status === 'approved' && r.date > TODAY && r.date < '2026-11-30' && r.facility === 'court' && r.end - r.start >= 2);
  if (target) {
    addRes({ homeownerId: active[9].id, facility: 'tennis', date: target.date, start: target.start + 1, end: Math.min(22, target.start + 3), status: 'pending', paid: priceOf(target.start + 1, Math.min(22, target.start + 3)), review: 'conflict', createdAt: '2026-11-09' });
  }

  /* ---------- Equipment ---------- */
  db.equipment = [
    { id: 'eq1', name: 'Monobloc chairs', category: 'Seating', stock: 120, rate: 10, enabled: true, notes: 'White, stackable' },
    { id: 'eq2', name: 'Folding tables (6 ft)', category: 'Tables', stock: 18, rate: 60, enabled: true, notes: '' },
    { id: 'eq3', name: 'Party tent 3 × 3 m', category: 'Shelter', stock: 4, rate: 350, enabled: true, notes: 'Includes sidewalls' },
    { id: 'eq4', name: 'Sound system set', category: 'Audio', stock: 1, rate: 500, enabled: true, notes: '2 speakers, mixer, 2 mics' },
    { id: 'eq5', name: 'Stand fan', category: 'Comfort', stock: 6, rate: 40, enabled: true, notes: '' },
    { id: 'eq6', name: 'Wheelchair', category: 'Mobility', stock: 2, rate: 0, enabled: true, notes: 'Free for residents' },
    { id: 'eq7', name: 'Projector & screen', category: 'Audio-visual', stock: 1, rate: null, enabled: false, notes: 'Rate not decided yet' },
    { id: 'eq8', name: 'Extension ladder', category: 'Tools', stock: 2, rate: 30, enabled: false, notes: 'Paused — hinge repair' },
  ];
  let eqSeq = 28;
  const bk = (n: number) => active[n % active.length].id;
  const addEq = (o: { homeownerId: number; items: [string, number][]; start: string; end: string; state: EqState; finance: EqFinance; createdAt: string; refunded?: number; mode?: 'live' | 'test'; pickedUpAt?: string; returnedAt?: string }) => {
    const days = diffDays(o.start, o.end) + 1;
    const items = o.items.map(([eqId, qty]) => {
      const e = db.equipment.find((x) => x.id === eqId)!;
      return { eqId, name: e.name, qty, rate: e.rate ?? 0 };
    });
    const total = items.reduce((s, it) => s + it.qty * it.rate * days, 0);
    const b: EqBooking = {
      id: eqSeq,
      ref: `EQ-2026-${pad(eqSeq, 4)}`,
      homeownerId: o.homeownerId,
      items,
      start: o.start,
      end: o.end,
      days,
      total,
      refunded: o.refunded ?? 0,
      state: o.state,
      finance: o.finance,
      mode: o.mode ?? 'live',
      pickedUpAt: o.pickedUpAt ?? null,
      returnedAt: o.returnedAt ?? null,
      paidAt: ['paid', 'partially_refunded', 'refund_due', 'refunded'].includes(o.finance) ? o.createdAt : null,
      createdAt: o.createdAt,
      checkoutRef: total ? 'cs_' + code(12).toLowerCase() : '',
    };
    eqSeq++;
    db.eqBookings.push(b);
  };
  addEq({ homeownerId: bk(3), items: [['eq1', 25]], start: '2026-10-17', end: '2026-10-18', state: 'cancelled', finance: 'refunded', refunded: 500, createdAt: '2026-10-09' });
  addEq({ homeownerId: db.meId, items: [['eq5', 2]], start: '2026-09-20', end: '2026-09-21', state: 'returned', finance: 'paid', createdAt: '2026-09-14', pickedUpAt: '2026-09-20', returnedAt: '2026-09-21' });
  addEq({ homeownerId: bk(5), items: [['eq2', 2]], start: '2026-10-10', end: '2026-10-11', state: 'cancelled', finance: 'unpaid', createdAt: '2026-10-06' });
  addEq({ homeownerId: bk(8), items: [['eq3', 1]], start: '2026-10-24', end: '2026-10-25', state: 'returned', finance: 'paid', createdAt: '2026-10-19', pickedUpAt: '2026-10-24', returnedAt: '2026-10-25' });
  addEq({ homeownerId: bk(11), items: [['eq4', 1]], start: '2026-10-31', end: '2026-11-01', state: 'returned', finance: 'partially_refunded', refunded: 500, createdAt: '2026-10-25', pickedUpAt: '2026-10-31', returnedAt: '2026-11-01' });
  addEq({ homeownerId: bk(14), items: [['eq1', 40]], start: '2026-11-01', end: '2026-11-02', state: 'returned', finance: 'paid', createdAt: '2026-10-27', pickedUpAt: '2026-11-01', returnedAt: '2026-11-02' });
  addEq({ homeownerId: bk(17), items: [['eq4', 1]], start: '2026-11-07', end: '2026-11-08', state: 'checked_out', finance: 'paid', createdAt: '2026-11-02', pickedUpAt: '2026-11-07' });
  addEq({ homeownerId: bk(20), items: [['eq6', 1]], start: '2026-11-09', end: '2026-11-16', state: 'checked_out', finance: 'free', createdAt: '2026-11-08', pickedUpAt: '2026-11-09' });
  addEq({ homeownerId: bk(23), items: [['eq5', 3]], start: '2026-11-12', end: '2026-11-13', state: 'pending_payment', finance: 'unpaid', createdAt: '2026-11-10' });
  addEq({ homeownerId: bk(26), items: [['eq1', 40]], start: '2026-11-15', end: '2026-11-15', state: 'payment_review', finance: 'paid', createdAt: '2026-11-08' });
  addEq({ homeownerId: bk(29), items: [['eq3', 2], ['eq1', 50]], start: '2026-11-14', end: '2026-11-15', state: 'confirmed', finance: 'paid', createdAt: '2026-11-06', mode: 'test' });
  addEq({ homeownerId: db.meId, items: [['eq1', 30], ['eq2', 4]], start: '2026-11-21', end: '2026-11-22', state: 'confirmed', finance: 'paid', createdAt: '2026-11-03' });
  addEq({ homeownerId: bk(32), items: [['eq2', 6]], start: '2026-11-28', end: '2026-11-29', state: 'cancel_requested', finance: 'refund_due', createdAt: '2026-11-04' });
  addEq({ homeownerId: bk(35), items: [['eq3', 1], ['eq2', 3]], start: '2026-12-05', end: '2026-12-06', state: 'confirmed', finance: 'paid', createdAt: '2026-11-07' });
  addEq({ homeownerId: bk(38), items: [['eq6', 1]], start: '2026-11-20', end: '2026-11-27', state: 'confirmed', finance: 'free', createdAt: '2026-11-09' });

  /* ---------- Announcements ---------- */
  db.announcements = [
    { id: 1, title: 'Water interruption on Saturday, Nov 14', body: 'Manila Water will replace a valve along Santol St. Expect no water from 9:00 AM to 4:00 PM. Please store water the night before.', postedBy: 'Ramon dela Cruz', postedAt: '2026-11-09T16:20', archived: false },
    { id: 2, title: 'November dues are due on the 10th', body: 'Monthly dues are due every 10th. Pay in the portal with GCash or Maya, or ask an officer to record a wallet payment for you.', postedBy: 'Ramon dela Cruz', postedAt: '2026-11-01T08:00', archived: false },
    { id: 3, title: 'Clubhouse air-conditioning is fixed', body: 'Both units were serviced on Oct 27. Clubhouse bookings for November are open.', postedBy: 'Liza Mercado', postedAt: '2026-10-28T10:05', archived: false },
    { id: 4, title: 'Community clean-up drive — Sunday, Nov 22', body: 'Meet at the Court at 6:30 AM. Gloves and sacks will be provided. Coffee after!', postedBy: 'Liza Mercado', postedAt: '2026-10-25T18:40', archived: false },
    { id: 5, title: 'Halloween parade route', body: 'The parade passes Duhat, Santol and Granada at 5:00 PM on Oct 31.', postedBy: 'Liza Mercado', postedAt: '2026-10-20T14:00', archived: true },
    { id: 6, title: 'Court schedule over the holidays', body: 'The Court closes at 6:00 PM on Dec 24 and Dec 31. Regular hours resume Jan 2.', postedBy: 'Ramon dela Cruz', postedAt: '2026-10-15T09:00', archived: false },
    { id: 7, title: 'New: borrow equipment online', body: 'Chairs, tables, tents, fans and the sound system can now be booked in the portal. Pick-up and return at the clubhouse office.', postedBy: 'Ramon dela Cruz', postedAt: '2026-10-02T12:00', archived: false },
  ];

  /* ---------- Feedback & incidents ---------- */
  const meH = db.homeowners.find((h) => h.isMe)!;
  const fb = (o: Partial<Feedback> & Pick<Feedback, 'homeownerId' | 'type' | 'subject' | 'message' | 'status' | 'createdAt'>): Feedback => ({
    id: 0,
    reply: '',
    repliedAt: null,
    photos: [],
    ref: '',
    category: '',
    location: '',
    incidentDate: '',
    urgency: null,
    archived: false,
    residentArchived: false,
    ...o,
  });
  db.feedback = [
    fb({ homeownerId: meH.id, type: 'incident', subject: 'Streetlight out near my house', message: `The streetlight in front of ${meH.house} Granada St. has been off for three nights. It is very dark for kids walking home from the Court.`, status: 'in_review', reply: 'Thanks, Maria. Our electrician is scheduled on Nov 12 to replace the lamp and photocell.', repliedAt: '2026-11-09T11:10', createdAt: '2026-11-07T20:45', photos: ['Dark street at night'], ref: 'IR-2026-0031', category: 'Streetlight / electrical', location: `Front of ${meH.house} Granada St.`, incidentDate: '2026-11-05', urgency: 'medium' }),
    fb({ homeownerId: active[2].id, type: 'incident', subject: 'Stray dogs near the Court', message: 'Three stray dogs have been chasing kids near the Court entrance in the mornings. One nearly bit my son today.', status: 'new', createdAt: '2026-11-10T07:40', photos: ['Dogs at the gate', 'Court entrance'], ref: 'IR-2026-0032', category: 'Animals', location: 'Court entrance, Mansanas St.', incidentDate: '2026-11-10', urgency: 'high' }),
    fb({ homeownerId: active[40].id, type: 'concern', subject: 'Garbage collection skipped on Atis St.', message: 'The truck did not pass Atis St. on Monday. Bags are piling up near the corner.', status: 'new', createdAt: '2026-11-09T18:05' }),
    fb({ homeownerId: active[15].id, type: 'suggestion', subject: 'Extend Court hours on weekends', message: 'Could the Court stay open until 11 PM on Saturdays? Many of us work weekdays.', status: 'new', createdAt: '2026-11-08T21:30' }),
    fb({ homeownerId: active[22].id, type: 'suggestion', subject: 'Christmas lights contest per street', message: 'A friendly contest between the seven streets would be fun for the kids.', status: 'new', createdAt: '2026-11-05T19:12' }),
    fb({ homeownerId: active[31].id, type: 'concern', subject: 'Loud karaoke past 10 PM', message: 'A house on Santol had karaoke until 1 AM last Saturday.', status: 'in_review', reply: 'We have spoken to the household and reminded them of quiet hours (10 PM).', repliedAt: '2026-11-02T09:00', createdAt: '2026-10-30T23:10' }),
    fb({ homeownerId: active[18].id, type: 'incident', subject: 'Pothole near Guyabano corner', message: 'A deep pothole formed after the rain. Motorcycles swerve to avoid it.', status: 'in_review', createdAt: '2026-10-28T08:20', photos: ['Pothole'], ref: 'IR-2026-0029', category: 'Road / drainage', location: 'Guyabano cor. Atis', incidentDate: '2026-10-27', urgency: 'medium' }),
    fb({ homeownerId: active[50].id, type: 'incident', subject: 'Fallen branch blocking Ubas St.', message: 'A big acacia branch fell across the road after the storm.', status: 'resolved', reply: 'Cleared by the maintenance team at 3 PM the same day.', repliedAt: '2026-10-21T15:30', createdAt: '2026-10-21T13:00', photos: ['Branch on road'], ref: 'IR-2026-0027', category: 'Trees / vegetation', location: 'Ubas St. near #12', incidentDate: '2026-10-21', urgency: 'high' }),
    fb({ homeownerId: active[7].id, type: 'incident', subject: 'Water leak on Santol St.', message: 'Clean water is bubbling out of the road near the drainage.', status: 'resolved', reply: 'Reported to Manila Water; repaired Oct 14.', repliedAt: '2026-10-14T16:00', createdAt: '2026-10-12T07:15', ref: 'IR-2026-0025', category: 'Water / plumbing', location: 'Santol St. drainage', incidentDate: '2026-10-12', urgency: 'medium' }),
    fb({ homeownerId: active[27].id, type: 'concern', subject: 'Clubhouse aircon not cooling', message: 'We rented the Clubhouse and the aircon was weak.', status: 'resolved', reply: 'Units were serviced Oct 27. Sorry for the trouble.', repliedAt: '2026-10-28T10:00', createdAt: '2026-10-19T20:00' }),
    fb({ homeownerId: active[33].id, type: 'concern', subject: 'Speeding motorcycles on Duhat', message: 'Riders speed through Duhat at night. Can we add humps?', status: 'in_review', reply: 'Speed humps are on the agenda for the November board meeting.', repliedAt: '2026-10-08T12:00', createdAt: '2026-10-03T21:40' }),
    fb({ homeownerId: meH.id, type: 'suggestion', subject: 'Bike rack at the clubhouse', message: 'Kids bike to the Court and leave bikes on the grass. A small rack would help.', status: 'resolved', reply: 'Great idea — a 6-slot rack was installed on Oct 18.', repliedAt: '2026-10-18T14:00', createdAt: '2026-09-30T09:12' }),
    fb({ homeownerId: active[44].id, type: 'concern', subject: 'Receipt not received', message: 'I paid through GCash but did not get a receipt email.', status: 'resolved', reply: 'Your receipt is now visible under Dues. Email delivery was delayed.', repliedAt: '2026-09-17T10:00', createdAt: '2026-09-15T19:00' }),
    fb({ homeownerId: active[12].id, type: 'suggestion', subject: 'Online dues payment — thank you', message: 'Paying with Maya is so much easier. Thank you!', status: 'resolved', reply: 'Glad it helps!', repliedAt: '2026-08-20T09:00', createdAt: '2026-08-18T08:00' }),
    fb({ homeownerId: active[5].id, type: 'incident', subject: 'Broken gate lock at the clubhouse', message: 'The side gate lock is broken; anyone can enter at night.', status: 'resolved', reply: 'Lock replaced Aug 9.', repliedAt: '2026-08-09T17:00', createdAt: '2026-08-07T22:10', ref: 'IR-2026-0019', category: 'Security', location: 'Clubhouse side gate', incidentDate: '2026-08-07', urgency: 'high' }),
    fb({ homeownerId: active[38].id, type: 'suggestion', subject: 'Add a net to the basketball ring', message: 'The north ring has no net.', status: 'resolved', reply: 'New nets installed.', repliedAt: '2026-07-12T10:00', createdAt: '2026-07-08T18:00', archived: true }),
    fb({ homeownerId: active[21].id, type: 'concern', subject: 'Clogged drainage on Mansanas', message: 'Water does not drain after rain.', status: 'resolved', reply: 'Declogged Jun 30.', repliedAt: '2026-06-30T11:00', createdAt: '2026-06-27T07:00' }),
  ];
  db.feedback.forEach((f, i) => (f.id = i + 1));

  /* ---------- Activity log ---------- */
  let aid = 1;
  const act = (homeownerId: number, type: Activity['type'], text: string, actor: string, at: string) => db.activity.push({ id: aid++, homeownerId, type, text, actor, at });
  for (const h of db.homeowners) {
    if (h.status === 'pending') {
      act(h.id, 'created', 'Submitted an account application', 'Self-registration', `${h.createdAt}T19:20`);
      continue;
    }
    act(h.id, 'created', h.hasAccount ? 'Submitted an account application' : 'Homeowner record created', h.hasAccount ? 'Self-registration' : pick(OFFICERS), `${h.createdAt}T${pad(ri(8, 20))}:${pad(ri(0, 59))}`);
    if (h.hasAccount) act(h.id, 'approved', 'Application verified — account activated', pick(OFFICERS), `${addDays(h.createdAt, ri(1, 4))}T10:${pad(ri(0, 59))}`);
    if (h.status === 'inactive' && !h.archived) act(h.id, 'status', 'Status set to inactive (moved out)', 'Ramon dela Cruz', '2026-08-02T15:00');
    if (h.archived) act(h.id, 'archived', 'Record archived', 'Ramon dela Cruz', '2026-09-12T09:30');
    if (profiles.get(h.id) === 'chronic' && h.status === 'active') {
      act(h.id, 'reminder', 'Email reminder sent for unpaid months', 'Ramon dela Cruz', `2026-${pick(['09', '10'])}-${pad(ri(12, 20))}T09:00`);
      act(h.id, 'reminder', 'Email reminder sent for unpaid months', 'Liza Mercado', `2026-11-0${ri(2, 9)}T09:00`);
    }
  }
  act(meH.id, 'profile', 'Updated contact number', 'Maria Clara Santos', '2026-08-14T20:11');
  act(meH.id, 'profile', 'Added household members', 'Maria Clara Santos', '2026-08-14T20:14');
  act(meH.id, 'reminder', 'Email reminder sent for October 2026', 'Liza Mercado', '2026-10-20T09:00');

  return db;
}

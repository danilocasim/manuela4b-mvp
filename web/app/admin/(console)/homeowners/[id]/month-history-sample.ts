import 'server-only';
import type { Bill, TimelineItem } from '@/lib/domain';
import type { EqBooking, Payment, Reservation } from '@/lib/types';

export interface MonthHistorySample {
  homeownerId: number;
  bill: Bill;
  duesPayments: Payment[];
  reservations: Reservation[];
  rentals: EqBooking[];
  events: TimelineItem[];
}

const homeownerId = 83;
const period = '2026-09';
const due = 250;
const paid = 100;

/** Display-only staging fixture. Never include in the admin data snapshot. */
export const septemberHistorySample: MonthHistorySample = {
  homeownerId,
  bill: { period, due, paid, remaining: due - paid, status: 'partial' },
  duesPayments: [{
    id: -1, homeownerId, period, amount: paid, method: 'gcash', paidAt: '2026-10-03', time: '10:15',
    source: 'admin', status: 'paid', receipt: 'DEMO-SEP26-DUES', reference: 'SAMPLE-ONLY',
    collector: 'HOA demo', notes: 'Sample partial payment for September 2026.', archived: false, residentArchived: false,
  }],
  reservations: [{
    id: -1, homeownerId, residentName: 'Kevin Bautista', ref: 'DEMO-SEP26-COURT', facility: 'court',
    date: '2026-09-19', start: 9, end: 11, total: 400, paid: 400, paidAt: '2026-09-14', method: 'gcash',
    receipt: 'DEMO-SEP26-VENUE', status: 'approved', review: null, archived: false, createdAt: '2026-09-14', purpose: 'Sample basketball booking',
  }],
  rentals: [{
    id: -1, homeownerId, ref: 'DEMO-SEP26-EQUIPMENT', items: [{ eqId: 'demo-chairs', name: 'Folding chairs', qty: 10, rate: 0 }],
    start: '2026-09-25', end: '2026-09-27', days: 3, total: 0, refunded: 0, state: 'returned', finance: 'free', mode: 'test',
    pickedUpAt: '2026-09-25T08:00', returnedAt: '2026-09-27T16:00', paidAt: null, createdAt: '2026-09-22', checkoutRef: '',
  }],
  events: [{
    id: 'demo-sep26-feedback', kind: 'feedback', icon: 'message', title: 'Suggestion: Add a water station near the court',
    detail: 'DEMO-SEP26-FEEDBACK · In review', actor: 'Resident', at: '2026-09-21T16:40',
  }, {
    id: 'demo-sep26-reminder', kind: 'activity', icon: 'send', title: 'Sent a September dues reminder',
    detail: '', actor: 'HOA officer', at: '2026-09-12T09:00',
  }],
};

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
    source: 'admin', status: 'paid', receipt: 'ADM-2026-0382', reference: '',
    collector: 'HOA Treasurer', notes: 'Partial payment toward September association dues.', archived: false, residentArchived: false,
  }],
  reservations: [{
    id: -1, homeownerId, residentName: 'Kevin Bautista', ref: 'RSV-1283', facility: 'court',
    date: '2026-09-19', start: 9, end: 11, total: 400, paid: 400, paidAt: '2026-09-14', method: 'gcash',
    receipt: 'PM-K6R2MT9Q', status: 'approved', review: null, archived: false, createdAt: '2026-09-14', purpose: 'Basketball with neighbors',
  }],
  rentals: [{
    id: -1, homeownerId, ref: 'EQ-2026-0048', items: [{ eqId: 'demo-chairs', name: 'Folding chairs', qty: 10, rate: 0 }],
    start: '2026-09-25', end: '2026-09-27', days: 3, total: 0, refunded: 0, state: 'returned', finance: 'free', mode: 'test',
    pickedUpAt: '2026-09-25T08:00', returnedAt: '2026-09-27T16:00', paidAt: null, createdAt: '2026-09-22', checkoutRef: '',
  }],
  events: [{
    id: 'demo-sep26-feedback', kind: 'feedback', icon: 'message', title: 'Suggestion: Add a water station near the court',
    detail: 'In review', actor: 'Resident', at: '2026-09-21T16:40',
  }, {
    id: 'demo-sep26-reminder', kind: 'activity', icon: 'send', title: 'Sent a September dues reminder',
    detail: '', actor: 'HOA officer', at: '2026-09-12T09:00',
  }],
};

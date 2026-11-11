export const STREETS = ['Duhat', 'Santol', 'Mansanas', 'Granada', 'Guyabano', 'Atis', 'Ubas'] as const;
export type Street = (typeof STREETS)[number];

export type HomeownerStatus = 'pending' | 'active' | 'inactive';
export type Ownership = 'Owner' | 'Tenant' | 'Caretaker';

export interface Person {
  name: string;
  relation: string;
}

export interface Homeowner {
  id: number;
  first: string;
  last: string;
  name: string;
  street: Street;
  /** House number. Legacy schema stores this in `lot`. */
  house: string;
  username: string;
  email: string;
  contact: string;
  /** Configured rate: the latest entry of `rates` (a change starts next month). */
  monthlyDue: number;
  /** Rate history, oldest first; `from` is YYYY-MM ("1900-01" = since the first bill). */
  rates: { from: string; due: number }[];
  status: HomeownerStatus;
  archived: boolean;
  prevStatus: HomeownerStatus | null;
  /** First billed month (YYYY-MM). Null until an application is verified. */
  duesStart: string | null;
  createdAt: string;
  /** Manila YYYY-MM-DDTHH:MM the record was created (applications, notifications). */
  createdStamp?: string;
  ownership: Ownership;
  emergency: { name: string; phone: string; relation: string };
  household: Person[];
  hasAccount: boolean;
  idFront: boolean;
  idBack: boolean;
  photo: string | null;
  isMe?: boolean;
}

export type Method = 'gcash' | 'maya' | 'cash' | 'other';

export interface Payment {
  id: number;
  receipt: string;
  homeownerId: number;
  /** Covered billing month (YYYY-MM). */
  period: string;
  amount: number;
  method: Method;
  paidAt: string | null;
  time: string;
  source: 'paymongo' | 'admin';
  reference: string;
  collector: string;
  notes: string;
  status: 'paid' | 'pending';
  /** Officer archive — visibility only, the ledger keeps the money. */
  archived: boolean;
  /** Resident's personal archive — visibility only. */
  residentArchived: boolean;
}

export type FacilityId = 'court' | 'tennis' | 'clubhouse';

export interface Reservation {
  id: number;
  ref: string;
  homeownerId: number;
  residentName: string;
  facility: FacilityId;
  date: string;
  start: number;
  end: number;
  total: number;
  paid: number;
  paidAt: string | null;
  method: Method;
  receipt: string;
  status: 'pending' | 'approved' | 'rejected';
  /** Paid, but the venue was taken first — needs an officer decision. */
  review: 'conflict' | null;
  archived: boolean;
  createdAt: string;
  /** Manila YYYY-MM-DDTHH:MM the request was made. */
  requestedAt?: string;
  /** Unpaid, but PayMongo reported a payment that didn't match (attempt in review): an officer must check it. */
  paymentReview?: boolean;
  purpose: string;
}

export interface Equipment {
  id: string;
  name: string;
  category: string;
  stock: number;
  /** null = rate not configured (cannot be borrowed); 0 = free. */
  rate: number | null;
  enabled: boolean;
  notes: string;
}

export type EqState =
  | 'pending_payment'
  | 'confirmed'
  | 'checked_out'
  | 'returned'
  | 'cancel_requested'
  | 'cancelled'
  | 'payment_review';

export type EqFinance = 'free' | 'unpaid' | 'paid' | 'partially_refunded' | 'refund_due' | 'refunded';

export interface EqItem {
  eqId: string;
  name: string;
  qty: number;
  rate: number;
}

export interface EqBooking {
  id: number;
  ref: string;
  homeownerId: number;
  items: EqItem[];
  start: string;
  end: string;
  days: number;
  total: number;
  refunded: number;
  state: EqState;
  finance: EqFinance;
  mode: 'live' | 'test';
  pickedUpAt: string | null;
  returnedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  /** Manila YYYY-MM-DDTHH:MM the booking was made. */
  requestedAt?: string;
  /** Unpaid, but PayMongo reported a payment that didn't match (attempt in review): an officer must check it. */
  paymentReview?: boolean;
  checkoutRef: string;
}

export interface Announcement {
  id: number;
  title: string;
  body: string;
  postedBy: string;
  postedAt: string;
  archived: boolean;
}

export type FeedbackType = 'suggestion' | 'concern' | 'incident';
export type FeedbackStatus = 'new' | 'in_review' | 'resolved';
export type Urgency = 'low' | 'medium' | 'high';

export interface Feedback {
  id: number;
  homeownerId: number;
  type: FeedbackType;
  subject: string;
  message: string;
  status: FeedbackStatus;
  reply: string;
  repliedAt: string | null;
  createdAt: string;
  /** Captions of attached photos (legacy rows may have captions only). */
  photos: string[];
  /** Short-lived signed URLs, index-aligned with `photos`; null when no file exists. */
  photoUrls: (string | null)[];
  ref: string;
  category: string;
  location: string;
  incidentDate: string;
  urgency: Urgency | null;
  archived: boolean;
  residentArchived: boolean;
}

export type ActivityType =
  | 'created'
  | 'approved'
  | 'status'
  | 'reminder'
  | 'profile'
  | 'payment_recorded'
  | 'payment_edited'
  | 'password_reset'
  | 'archived'
  | 'restored'
  | 'rate';

export interface Activity {
  id: number;
  homeownerId: number;
  type: ActivityType;
  text: string;
  actor: string;
  at: string;
}

export interface AdminUser {
  name: string;
  first: string;
  title: string;
  username: string;
  email: string;
  photo: string | null;
}

export interface Db {
  homeowners: Homeowner[];
  payments: Payment[];
  reservations: Reservation[];
  equipment: Equipment[];
  eqBookings: EqBooking[];
  /** Unpaid equipment checkouts in progress (D28): never listed, but their units are held until the checkout expires. */
  eqHolds: EqBooking[];
  announcements: Announcement[];
  feedback: Feedback[];
  activity: Activity[];
  reads: { admin: string; resident: string };
  admin: AdminUser;
  meId: number;
  /** Server request time (ISO); aligns the client clock with the server render. */
  now: string;
}

export type Role = 'admin' | 'resident';

export type CheckoutIntent =
  | { purpose: 'dues'; homeownerId: number; period: string; amount: number; method: 'gcash' | 'maya' }
  | { purpose: 'facility'; reservationId: number; amount: number; method: 'gcash' | 'maya' }
  | { purpose: 'equipment'; bookingId: number; amount: number; method: 'gcash' | 'maya' };

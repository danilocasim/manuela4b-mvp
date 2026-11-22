import { NOW, diffDays, toDate } from './dates';
import type { Method } from './types';

const nf0 = new Intl.NumberFormat('en-PH', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const peso = (n: number) => '₱' + (Number.isInteger(n) ? nf0.format(n) : nf2.format(n));
export const peso2 = (n: number) => '₱' + nf2.format(n);
export const num = (n: number) => nf0.format(n);

export function pesoShort(n: number): string {
  if (n >= 1e6) return '₱' + (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1e3) return '₱' + (n / 1e3).toFixed(n >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
  return '₱' + nf0.format(Math.round(n));
}

export const pct = (n: number, digits = 0) => `${n.toFixed(digits)}%`;

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const DOW = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DOW_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  const d = toDate(s);
  return `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function fmtDateShort(s: string): string {
  const d = toDate(s);
  return `${MON[d.getMonth()]} ${d.getDate()}`;
}

export function fmtDayLong(s: string): string {
  const d = toDate(s);
  return `${DOW[d.getDay()]}, ${d.getDate()} ${MONTH[d.getMonth()]} ${d.getFullYear()}`;
}

export function fmtDow(s: string): string {
  return DOW[toDate(s).getDay()].slice(0, 3);
}

export function fmtPeriod(p: string): string {
  const [y, m] = p.split('-').map(Number);
  return `${MON[m - 1]} ${y}`;
}

export function fmtPeriodLong(p: string): string {
  const [y, m] = p.split('-').map(Number);
  return `${MONTH[m - 1]} ${y}`;
}

export const duesReviewSubject = (period: string) => `Dues review — ${fmtPeriodLong(period)}`;

export const monthShort = (p: string) => MON[Number(p.split('-')[1]) - 1];

export function fmtHour(h: number): string {
  const hh = h % 12 || 12;
  return `${hh}:00 ${h < 12 || h === 24 ? 'AM' : 'PM'}`;
}

export function fmtHourShort(h: number): string {
  return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
}

export const fmtTimeRange = (s: number, e: number) => `${fmtHour(s)} – ${fmtHour(e)}`;

export function fmtTime(t: string): string {
  const [hh, mm] = t.split(':').map(Number);
  return `${hh % 12 || 12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`;
}

export function fmtStamp(s: string): string {
  const [d, t] = s.split('T');
  return t ? `${fmtDate(d)} · ${fmtTime(t)}` : fmtDate(d);
}

/** Relative to the current (server-aligned) Manila time. */
export function fmtRelative(s: string): string {
  const [d, t = '12:00'] = s.split('T');
  const [nd, nt] = NOW.split('T');
  const days = diffDays(d, nd);
  if (days === 0) {
    const [h1, m1] = t.split(':').map(Number);
    const [h2, m2] = nt.split(':').map(Number);
    const mins = h2 * 60 + m2 - (h1 * 60 + m1);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins} min ago`;
    return `${Math.floor(mins / 60)} hr ago`;
  }
  if (days === 1) return 'Yesterday';
  if (days < 7 && days > 0) return `${days} days ago`;
  return fmtDate(d);
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
}

export const METHOD_LABEL: Record<Method, string> = {
  gcash: 'GCash',
  maya: 'Maya',
  cash: 'Cash (legacy)',
  other: 'Other (legacy)',
};

const ONES = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function words(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? '-' + ONES[n % 10] : '');
  if (n < 1000) return ONES[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' ' + words(n % 100) : '');
  if (n < 1e6) return words(Math.floor(n / 1000)) + ' thousand' + (n % 1000 ? ' ' + words(n % 1000) : '');
  return words(Math.floor(n / 1e6)) + ' million' + (n % 1e6 ? ' ' + words(n % 1e6) : '');
}

export function amountInWords(n: number): string {
  const p = Math.floor(n);
  const c = Math.round((n - p) * 100);
  let s = (p ? words(p) : 'zero') + (p === 1 ? ' peso' : ' pesos');
  if (c) s += ' and ' + words(c) + (c === 1 ? ' centavo' : ' centavos');
  s += ' only';
  return s[0].toUpperCase() + s.slice(1);
}

export const plural = (n: number, one: string, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;

export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return email;
  return `${user[0]}${'•'.repeat(Math.max(3, user.length - 2))}${user[user.length - 1]}@${domain}`;
}

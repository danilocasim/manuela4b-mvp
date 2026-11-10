/**
 * Calendar math on plain ISO strings (YYYY-MM-DD, YYYY-MM, YYYY-MM-DDTHH:MM).
 * The prototype pins "today" so server and client renders match and the mock
 * data tells a stable story. Business timezone is Asia/Manila (no DST).
 */
export const TODAY = '2026-11-10';
export const NOW = '2026-11-10T09:30';
export const CUR = '2026-11';
export const DUE_DAY = 10;

export const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function toDate(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12);
}

export const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function addDays(s: string, n: number): string {
  const d = toDate(s);
  d.setDate(d.getDate() + n);
  return iso(d);
}

export const diffDays = (a: string, b: string) => Math.round((toDate(b).getTime() - toDate(a).getTime()) / 864e5);

export function addMonths(period: string, n: number): string {
  const [y, m] = period.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1, 12);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthsBetween(a: string, b: string): string[] {
  const out: string[] = [];
  for (let p = a; p <= b; p = addMonths(p, 1)) out.push(p);
  return out;
}

export function daysInMonth(period: string): number {
  const [y, m] = period.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export const lastDay = (period: string) => `${period}-${pad(daysInMonth(period))}`;

/** Monday-based week start. */
export function weekStart(s: string): string {
  const d = toDate(s);
  const shift = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - shift);
  return iso(d);
}

export function datesBetween(a: string, b: string): string[] {
  const out: string[] = [];
  for (let d = a; d <= b; d = addDays(d, 1)) out.push(d);
  return out;
}

export const minStr = (a: string, b: string) => (a < b ? a : b);
export const maxStr = (a: string, b: string) => (a > b ? a : b);

/** Advance a stamp by minutes. */
export function stampAfter(base: string, minutes: number): string {
  const [date, time = '00:00'] = base.split('T');
  const [hh, mm] = time.split(':').map(Number);
  const total = hh * 60 + mm + minutes;
  const day = addDays(date, Math.floor(total / 1440));
  const rest = total % 1440;
  return `${day}T${pad(Math.floor(rest / 60))}:${pad(rest % 60)}`;
}

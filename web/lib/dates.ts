/**
 * Calendar math on plain ISO strings (YYYY-MM-DD, YYYY-MM, YYYY-MM-DDTHH:MM).
 * Business timezone is Asia/Manila (UTC+8, no DST).
 *
 * TODAY / NOW / CUR are live bindings: they follow the real clock and are aligned
 * with the server's request time by DataProvider (setClock) so server and client
 * renders agree.
 */
export const DUE_DAY = 10;

export const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export let TODAY = '';
export let NOW = '';
export let CUR = '';

function sync(ms: number) {
  const s = new Date(ms + 8 * 3600_000).toISOString();
  TODAY = s.slice(0, 10);
  NOW = `${TODAY}T${s.slice(11, 16)}`;
  CUR = TODAY.slice(0, 7);
}
sync(Date.now());

/** Align the module clock with a server timestamp (ISO). */
export function setClock(iso: string) {
  const ms = Date.parse(iso);
  if (Number.isFinite(ms)) sync(ms);
}

/** Manila wall-clock parts of an ISO timestamp. */
export function manilaParts(iso: string): { date: string; time: string } {
  const s = new Date(Date.parse(iso) + 8 * 3600_000).toISOString();
  return { date: s.slice(0, 10), time: s.slice(11, 16) };
}

/** A ledger period that is not later than the current Manila month. */
export function historyMonth(value: string | null, current: string): string | undefined {
  return value && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value) && value <= current ? value : undefined;
}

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

/** Current Manila hour (0–23). */
export const nowHour = () => Number(NOW.slice(11, 13));

import { CONFIG } from '../config';

const pad = (n: number) => String(n).padStart(2, '0');

export function toDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function isDateKey(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseDateKey(s);
  return toDateKey(d) === s;
}

/** Parse as a local calendar date (noon avoids DST edge cases). */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0);
}

export function addDays(key: string, days: number): string {
  const d = parseDateKey(key);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

export function daysBetween(a: string, b: string): number {
  const ua = Date.UTC(...(a.split('-').map(Number) as [number, number, number]));
  const ub = Date.UTC(...(b.split('-').map(Number) as [number, number, number]));
  return Math.round((ub - ua) / 86400000);
}

export function puzzleNumber(key: string): number {
  return daysBetween(CONFIG.puzzle.epoch, key) + 1;
}

/** 0 = Monday … 6 = Sunday */
export function weekdayIndex(key: string): number {
  return (parseDateKey(key).getDay() + 6) % 7;
}

/** Today's key, or a valid ?date=YYYY-MM-DD override (for testing/sharing archive days). */
export function resolveDateKey(search: string, now = new Date()): { key: string; overridden: boolean } {
  const q = new URLSearchParams(search).get('date');
  if (q && isDateKey(q)) return { key: q, overridden: true };
  return { key: toDateKey(now), overridden: false };
}

// A month as the calendar draws it (components/DateField.tsx). Days are
// YYYY-MM-DD, as everywhere.

import { localDate } from './format';

/** The day as a date here, or null for one that does not exist. */
export function dayOf(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return localDate(date) === iso ? date : null;
}

/** `days` later, or earlier. */
export function moveDay(iso: string, days: number): string {
  const d = dayOf(iso) ?? new Date();
  return localDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + days));
}

/** The same day some months on, or that month's last when it is shorter. */
export function moveMonth(iso: string, months: number): string {
  const d = dayOf(iso) ?? new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + months + 1, 0).getDate();
  return localDate(new Date(d.getFullYear(), d.getMonth() + months, Math.min(d.getDate(), last)));
}

/** The weeks of the month `iso` is in, from Monday; null outside of it. */
export function monthDays(iso: string): (string | null)[] {
  const d = dayOf(iso) ?? new Date();
  const [year, month] = [d.getFullYear(), d.getMonth()];
  const before = (new Date(year, month, 1).getDay() + 6) % 7;
  const count = new Date(year, month + 1, 0).getDate();
  return [
    ...Array<null>(before).fill(null),
    ...Array.from({ length: count }, (_, i) => localDate(new Date(year, month, i + 1))),
  ];
}

/** Where a key goes from a day, or null for a key that means nothing here. */
export function keyMove(iso: string, key: string): string | null {
  const weekday = ((dayOf(iso) ?? new Date()).getDay() + 6) % 7;
  switch (key) {
    case 'ArrowLeft':
      return moveDay(iso, -1);
    case 'ArrowRight':
      return moveDay(iso, 1);
    case 'ArrowUp':
      return moveDay(iso, -7);
    case 'ArrowDown':
      return moveDay(iso, 7);
    case 'Home':
      return moveDay(iso, -weekday);
    case 'End':
      return moveDay(iso, 6 - weekday);
    case 'PageUp':
      return moveMonth(iso, -1);
    case 'PageDown':
      return moveMonth(iso, 1);
    default:
      return null;
  }
}

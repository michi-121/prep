import { describe, expect, it } from 'vitest';

import { dayOf, keyMove, monthDays, moveMonth } from './calendar';

describe('calendar', () => {
  it('lays a month out from Monday', () => {
    const jan = monthDays('2027-01-15'); // the 1st is a Friday
    expect(jan.slice(0, 5)).toEqual([null, null, null, null, '2027-01-01']);
    expect(jan.at(-1)).toBe('2027-01-31');
    expect(monthDays('2028-02-01').at(-1)).toBe('2028-02-29');
    expect(monthDays('2027-02-01')[0]).toBe('2027-02-01'); // a Monday
  });

  it('moves with the keys, across months and years', () => {
    expect(keyMove('2026-12-31', 'ArrowRight')).toBe('2027-01-01');
    expect(keyMove('2027-01-03', 'ArrowUp')).toBe('2026-12-27');
    expect(keyMove('2026-12-30', 'Home')).toBe('2026-12-28');
    expect(keyMove('2026-12-30', 'End')).toBe('2027-01-03');
    expect(keyMove('2026-12-30', 'a')).toBeNull();
  });

  it('stays in a shorter month', () => {
    expect(moveMonth('2027-01-31', 1)).toBe('2027-02-28');
    expect(moveMonth('2027-01-31', -2)).toBe('2026-11-30');
  });

  it('knows days that do not exist', () => {
    expect(dayOf('2027-02-31')).toBeNull();
    expect(dayOf('')).toBeNull();
  });
});

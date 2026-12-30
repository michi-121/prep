import { describe, expect, it } from 'vitest';

import { examDay, formatDate, formatElapsed, formatSize, formatTime, localDate } from './format';

describe('formatSize', () => {
  it('uses the unit that fits', () => {
    expect(formatSize(0)).toBe('0 B');
    expect(formatSize(113_708)).toBe('111 KB');
    expect(formatSize(1_428_078)).toBe('1.4 MB');
    expect(formatSize(1024 * 1024 - 1)).toBe('1.0 MB');
  });
});

describe('examDay', () => {
  const today = new Date(2026, 10, 28, 23, 30);
  const text = (date: string) => examDay(date, today)?.text;

  it('counts whole days, whatever the time is', () => {
    expect(text('2026-11-28')).toBe('today');
    expect(text('2026-11-29')).toBe('tomorrow');
    expect(text('2026-12-04')).toBe('in 6 days');
    expect(text('2026-11-27')).toBe('1 day ago');
    // Across the change to summer time.
    expect(examDay('2027-03-29', new Date(2027, 2, 27, 0, 30))?.text).toBe('in 2 days');
  });

  it('is soon in the last days before the exam, not after it', () => {
    expect(examDay('2026-11-30', today)).toEqual({ text: 'in 2 days', soon: true, past: false, days: 2 });
    expect(examDay('2026-12-01', today)?.soon).toBe(false);
    expect(examDay('2026-11-27', today)).toEqual({ text: '1 day ago', soon: false, past: true, days: -1 });
  });

  it('is nothing without a real date', () => {
    expect(examDay(null, today)).toBeNull();
    expect(examDay('2026-99-99', today)).toBeNull();
    expect(examDay('2026-02-31', today)).toBeNull();
    expect(examDay('soon', today)).toBeNull();
  });
});

describe('localDate', () => {
  it('is the day here, not in UTC', () => {
    expect(localDate(new Date(2026, 0, 5, 0, 10))).toBe('2026-01-05');
    expect(localDate(new Date(2026, 11, 31, 23, 50))).toBe('2026-12-31');
  });
});

describe('formatDate', () => {
  it('shows the day as it was picked', () => {
    expect(formatDate('2026-12-04')).toBe('Fri, 4 Dec 2026');
  });
});

describe('formatElapsed', () => {
  it('counts like a clock', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(402.9)).toBe('6:42');
    expect(formatElapsed(3723)).toBe('1:02:03');
    // The two clocks can be a little apart.
    expect(formatElapsed(-1)).toBe('0:00');
  });
});

describe('formatTime', () => {
  const now = new Date(2026, 10, 28, 12, 0);
  const at = (day: number, hour: number) => new Date(2026, 10, day, hour, 5).getTime() / 1000;

  it('names the day only when it is not today', () => {
    expect(formatTime(at(28, 17), now)).toBe('17:05');
    expect(formatTime(at(30, 8), now)).toBe('Mon, 08:05');
  });
});

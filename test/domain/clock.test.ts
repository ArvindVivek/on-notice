import { describe, expect, it } from 'vitest';
import {
  HolidayTableExpired,
  addBusinessDays,
  computeDue,
  daysLeft,
  formatLongDate,
  localDate,
} from '../../src/domain/clock';
import { US_FEDERAL_HOLIDAYS } from '../../src/domain/holidays';
import type { Mode, Seriousness } from '../../src/domain/types';

const SERIOUS: Seriousness[] = ['hospitalization'];

/** Day zero given as a local date: noon UTC read in UTC is that same date. */
function due(mode: Mode, dayZero: string, seriousness: Seriousness[] | 'not-serious' | null = SERIOUS) {
  return computeDue({ mode, dayZeroAt: `${dayZero}T12:00:00Z`, timeZone: 'UTC', seriousness });
}

/** Independent business-day check for the property test (does not use clock.ts). */
function isBusinessDay(ymd: string): boolean {
  const dow = new Date(`${ymd}T00:00:00Z`).getUTCDay();
  return dow !== 0 && dow !== 6 && !US_FEDERAL_HOLIDAYS.has(ymd);
}

function nextDay(ymd: string): string {
  return new Date(Date.parse(`${ymd}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

describe('computeDue: us-consumer serious (cases 1 to 13)', () => {
  it.each([
    [1, '2026-12-03', '2026-12-24'],
    [2, '2026-12-04', '2026-12-28'],
    [3, '2026-12-05', '2026-12-28'],
    [4, '2026-12-06', '2026-12-28'],
    [5, '2026-12-07', '2026-12-29'],
    [6, '2026-12-25', '2027-01-19'],
    [7, '2026-11-23', '2026-12-15'],
    [8, '2026-07-01', '2026-07-23'],
    [9, '2026-09-04', '2026-09-28'],
    [10, '2027-01-18', '2027-02-08'],
    [11, '2027-02-12', '2027-03-08'],
    [12, '2027-06-15', '2027-07-08'],
    [13, '2027-11-11', '2027-12-03'],
  ])('case %i: day zero %s is due %s', (_n, dayZero, expected) => {
    const r = due('us-consumer', dayZero);
    expect(r.due).toBe(expected);
    expect(r.dueIfSerious).toBe(expected);
    expect(r.dueIfNotSerious).toBeNull();
  });
});

describe('computeDue: outside the holiday table', () => {
  it('case 14: day zero 2027-12-23 throws HolidayTableExpired (count runs into 2028)', () => {
    expect(() => due('us-consumer', '2027-12-23')).toThrow(HolidayTableExpired);
  });

  it('case 15: day zero 2025-12-31 throws HolidayTableExpired (before the table)', () => {
    expect(() => due('us-consumer', '2025-12-31')).toThrow(HolidayTableExpired);
  });
});

describe('computeDue: time zones', () => {
  const instant = '2026-12-04T03:30:00Z';

  it('case 16: New York reads the instant as Dec 3, us due Dec 24', () => {
    expect(localDate(instant, 'America/New_York')).toBe('2026-12-03');
    const r = computeDue({ mode: 'us-consumer', dayZeroAt: instant, timeZone: 'America/New_York', seriousness: SERIOUS });
    expect(r.due).toBe('2026-12-24');
  });

  it('case 17: Berlin reads the same instant as Dec 4, eu serious due Dec 19', () => {
    expect(localDate(instant, 'Europe/Berlin')).toBe('2026-12-04');
    const r = computeDue({ mode: 'eu-medicine', dayZeroAt: instant, timeZone: 'Europe/Berlin', seriousness: SERIOUS });
    expect(r.due).toBe('2026-12-19');
  });
});

describe('computeDue: eu-medicine calendar days', () => {
  it('case 18: serious, 2026-12-03 is due 2026-12-18', () => {
    expect(due('eu-medicine', '2026-12-03').due).toBe('2026-12-18');
  });

  it('case 19: not serious, 2026-12-03 is due 2027-03-03', () => {
    const r = due('eu-medicine', '2026-12-03', 'not-serious');
    expect(r.due).toBe('2027-03-03');
    expect(r.dueIfSerious).toBe('2026-12-18');
    expect(r.dueIfNotSerious).toBe('2027-03-03');
  });

  it('case 20: serious, 2026-12-20 is due 2027-01-04 (holidays count)', () => {
    expect(due('eu-medicine', '2026-12-20').due).toBe('2027-01-04');
  });

  it('case 21: serious, 2027-02-20 is due 2027-03-07', () => {
    expect(due('eu-medicine', '2027-02-20').due).toBe('2027-03-07');
  });
});

describe('computeDue: seriousness not decided as serious', () => {
  it('case 22: us not-serious has no due date and says there is no US deadline', () => {
    const r = due('us-consumer', '2026-12-03', 'not-serious');
    expect(r.due).toBeNull();
    expect(r.dueIfNotSerious).toBeNull();
    expect(r.rule).toBe('No US deadline for non-serious reports.');
  });

  it('case 23: us seriousness null has no due date but shows the serious due date', () => {
    const r = due('us-consumer', '2026-12-03', null);
    expect(r.due).toBeNull();
    expect(r.dueIfSerious).toBe('2026-12-24');
  });

  it('an empty criteria list is treated as undecided', () => {
    const r = due('us-consumer', '2026-12-03', []);
    expect(r.due).toBeNull();
    expect(r.dueIfSerious).toBe('2026-12-24');
  });

  it('eu seriousness null has no due date but shows both possible due dates', () => {
    const r = due('eu-medicine', '2026-12-03', null);
    expect(r.due).toBeNull();
    expect(r.dueIfSerious).toBe('2026-12-18');
    expect(r.dueIfNotSerious).toBe('2027-03-03');
  });
});

describe('daysLeft', () => {
  it('case 24: Dec 17 to a Dec 24 us due date is 5 business days', () => {
    expect(daysLeft('2026-12-24', '2026-12-17', 'us-consumer')).toEqual({ n: 5, unit: 'business', pastDue: false });
  });

  it('case 25: on the due date n is 0 (due today)', () => {
    expect(daysLeft('2026-12-24', '2026-12-24', 'us-consumer')).toEqual({ n: 0, unit: 'business', pastDue: false });
  });

  it('case 26: Dec 28 is one business day past a Dec 24 due date', () => {
    expect(daysLeft('2026-12-24', '2026-12-28', 'us-consumer')).toEqual({ n: -1, unit: 'business', pastDue: true });
  });

  it('case 27: eu counts calendar days', () => {
    expect(daysLeft('2026-12-18', '2026-12-17', 'eu-medicine')).toEqual({ n: 1, unit: 'calendar', pastDue: false });
  });

  it('a holiday right after the due date is still past due, never "due today"', () => {
    expect(daysLeft('2026-12-24', '2026-12-25', 'us-consumer')).toEqual({ n: -1, unit: 'business', pastDue: true });
  });

  it('eu past due is negative calendar days', () => {
    expect(daysLeft('2026-12-18', '2026-12-20', 'eu-medicine')).toEqual({ n: -2, unit: 'calendar', pastDue: true });
  });
});

describe('property (case 29)', () => {
  it('case 29: every day zero from 2026-01-01 to 2027-11-30 has a us due date on a business day with exactly 15 business days in (day zero, due]', () => {
    let checked = 0;
    for (let dz = '2026-01-01'; dz <= '2027-11-30'; dz = nextDay(dz)) {
      const d = due('us-consumer', dz).due;
      expect(d).not.toBeNull();
      const dueDate = d as string;
      expect(isBusinessDay(dueDate)).toBe(true);
      let count = 0;
      for (let x = nextDay(dz); x <= dueDate; x = nextDay(x)) {
        if (isBusinessDay(x)) count++;
      }
      expect(count).toBe(15);
      checked++;
    }
    expect(checked).toBe(699);
  });
});

describe('addBusinessDays', () => {
  it('moves forward over weekends and holidays', () => {
    expect(addBusinessDays('2026-12-03', 15)).toBe('2026-12-24');
    expect(addBusinessDays('2026-12-24', 1)).toBe('2026-12-28');
  });

  it('moves backward for negative n (the demo timeline)', () => {
    expect(addBusinessDays('2026-12-17', -10)).toBe('2026-12-03');
    expect(addBusinessDays('2026-12-28', -1)).toBe('2026-12-24');
    expect(addBusinessDays('2026-11-27', -1)).toBe('2026-11-25');
  });

  it('is the inverse of a forward move', () => {
    expect(addBusinessDays(addBusinessDays('2026-12-17', -14), 14)).toBe('2026-12-17');
  });

  it('returns the same date for n = 0, even on a weekend', () => {
    expect(addBusinessDays('2026-12-05', 0)).toBe('2026-12-05');
  });

  it('throws HolidayTableExpired when it leaves the table in either direction', () => {
    expect(() => addBusinessDays('2026-01-02', -2)).toThrow(HolidayTableExpired);
    expect(() => addBusinessDays('2027-12-30', 2)).toThrow(HolidayTableExpired);
    expect(() => addBusinessDays('2028-01-03', 0)).toThrow(HolidayTableExpired);
  });

  it('accepts a custom holiday set', () => {
    expect(addBusinessDays('2026-12-24', 1, new Set<string>())).toBe('2026-12-25');
  });

  it('rejects malformed dates', () => {
    expect(() => addBusinessDays('2026-02-30', 1)).toThrow(RangeError);
    expect(() => addBusinessDays('12/03/2026', 1)).toThrow(RangeError);
  });
});

describe('formatLongDate', () => {
  it.each([
    ['2026-12-03', 'Thu, Dec 3, 2026'],
    ['2026-12-24', 'Thu, Dec 24, 2026'],
    ['2027-01-01', 'Fri, Jan 1, 2027'],
    ['2026-02-28', 'Sat, Feb 28, 2026'],
  ])('writes %s as %s', (ymd, expected) => {
    expect(formatLongDate(ymd)).toBe(expected);
  });
});

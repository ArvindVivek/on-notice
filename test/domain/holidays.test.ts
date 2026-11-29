import { describe, expect, it } from 'vitest';
import { HolidayTableExpired, TABLE_END, TABLE_START, US_FEDERAL_HOLIDAYS, inHolidayTable } from '../../src/domain/holidays';

describe('US federal holiday table', () => {
  it('holds the 23 OPM observed dates for 2026 and 2027', () => {
    expect(US_FEDERAL_HOLIDAYS.size).toBe(23);
    expect([...US_FEDERAL_HOLIDAYS].filter((d) => d.startsWith('2026-'))).toHaveLength(11);
    expect([...US_FEDERAL_HOLIDAYS].filter((d) => d.startsWith('2027-'))).toHaveLength(12);
    for (const d of ['2026-07-03', '2027-06-18', '2027-07-05', '2027-12-24', '2027-12-31']) {
      expect(US_FEDERAL_HOLIDAYS.has(d)).toBe(true);
    }
  });

  // Case 28
  it.each([...US_FEDERAL_HOLIDAYS])('case 28: holiday %s is a weekday', (d) => {
    const dow = new Date(`${d}T00:00:00Z`).getUTCDay();
    expect(dow).toBeGreaterThanOrEqual(1);
    expect(dow).toBeLessThanOrEqual(5);
  });

  it('every holiday lies inside the table range', () => {
    for (const d of US_FEDERAL_HOLIDAYS) {
      expect(d >= TABLE_START && d <= TABLE_END).toBe(true);
    }
  });

  it('inHolidayTable checks the bounds inclusively', () => {
    expect(inHolidayTable('2025-12-31')).toBe(false);
    expect(inHolidayTable('2026-01-01')).toBe(true);
    expect(inHolidayTable('2027-12-31')).toBe(true);
    expect(inHolidayTable('2028-01-01')).toBe(false);
  });

  it('HolidayTableExpired is an Error with the date', () => {
    const e = new HolidayTableExpired('2028-01-03');
    expect(e).toBeInstanceOf(Error);
    expect(e.name).toBe('HolidayTableExpired');
    expect(e.date).toBe('2028-01-03');
  });
});

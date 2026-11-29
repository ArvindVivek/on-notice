/**
 * US federal holidays as observed (OPM), for 2026 and 2027 (build plan WP1, design 2.5).
 *
 * The statute does not define "business days". We skip weekends and these holidays, and the
 * UI says so in a tooltip. Outside the table the clock throws HolidayTableExpired; it never guesses.
 */

/** First day the table covers. Dates before it have unknown holidays to us. */
export const TABLE_START = '2026-01-01';

/** Last day the table covers. Extend the table (from OPM) before this date, never guess. */
export const TABLE_END = '2027-12-31';

export const US_FEDERAL_HOLIDAYS: ReadonlySet<string> = new Set<string>([
  // 2026
  '2026-01-01', // New Year's Day
  '2026-01-19', // Birthday of Martin Luther King, Jr.
  '2026-02-16', // Washington's Birthday
  '2026-05-25', // Memorial Day
  '2026-06-19', // Juneteenth
  '2026-07-03', // Independence Day (observed for Sat Jul 4)
  '2026-09-07', // Labor Day
  '2026-10-12', // Columbus Day
  '2026-11-11', // Veterans Day
  '2026-11-26', // Thanksgiving Day
  '2026-12-25', // Christmas Day
  // 2027
  '2027-01-01', // New Year's Day
  '2027-01-18', // Birthday of Martin Luther King, Jr.
  '2027-02-15', // Washington's Birthday
  '2027-05-31', // Memorial Day
  '2027-06-18', // Juneteenth (observed for Sat Jun 19)
  '2027-07-05', // Independence Day (observed for Sun Jul 4)
  '2027-09-06', // Labor Day
  '2027-10-11', // Columbus Day
  '2027-11-11', // Veterans Day
  '2027-11-25', // Thanksgiving Day
  '2027-12-24', // Christmas Day (observed for Sat Dec 25)
  '2027-12-31', // New Year's Day 2028 (observed for Sat Jan 1, 2028)
]);

/** Thrown when business-day math needs a date outside TABLE_START..TABLE_END. */
export class HolidayTableExpired extends Error {
  readonly date: string;

  constructor(date: string) {
    super(`The US holiday table covers ${TABLE_START} to ${TABLE_END}; ${date} is outside it.`);
    this.name = 'HolidayTableExpired';
    this.date = date;
  }
}

/** True when the yyyy-mm-dd date lies inside the table. String order equals date order here. */
export function inHolidayTable(ymd: string): boolean {
  return ymd >= TABLE_START && ymd <= TABLE_END;
}

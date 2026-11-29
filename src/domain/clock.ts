/**
 * The legal clock (design 2.5). Pure code, no AI.
 *
 * Conventions:
 * - Day zero is day 0. The due date is the 15th business day after it (us-consumer), or the
 *   15th or 90th calendar day after it (eu-medicine).
 * - A day zero on a weekend or holiday is still day 0; counting starts on the next business day.
 * - Business days skip weekends and US federal holidays (holidays.ts). Outside the holiday table
 *   the code throws HolidayTableExpired; it never guesses.
 * - eu-medicine counts calendar days, so weekends and holidays count (GVP VI.C.3).
 */
import type { DaysLeft, DueResult, Mode, Seriousness } from './types';
import { HolidayTableExpired, US_FEDERAL_HOLIDAYS, inHolidayTable } from './holidays';

export { HolidayTableExpired } from './holidays';

/** FD&C Act sections 760 and 761, and MoCRA section 605: serious reports within 15 business days. */
const US_SERIOUS_BUSINESS_DAYS = 15;
/** GVP VI.C.3: serious reports within 15 calendar days. */
const EU_SERIOUS_CALENDAR_DAYS = 15;
/** GVP VI.C.3: non-serious reports within 90 calendar days. */
const EU_NOT_SERIOUS_CALENDAR_DAYS = 90;

const MS_PER_DAY = 86_400_000;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

const RULE_US_SERIOUS = 'US: a serious report is due 15 business days after day zero (weekends and US federal holidays skipped).';
const RULE_US_NOT_SERIOUS = 'No US deadline for non-serious reports.';
const RULE_US_UNDECIDED = 'US: seriousness not decided yet. If serious, the report is due 15 business days after day zero.';
const RULE_EU_SERIOUS = 'EU: a serious report is due 15 calendar days after day zero.';
const RULE_EU_NOT_SERIOUS = 'EU: a non-serious report is due 90 calendar days after day zero.';
const RULE_EU_UNDECIDED = 'EU: seriousness not decided yet. Due 15 calendar days after day zero if serious, 90 if not.';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

// ---------------------------------------------------------------- date helpers

/** Parses a strict yyyy-mm-dd string to a UTC midnight timestamp. Throws on anything else. */
function toUtc(ymd: string): number {
  const m = YMD.exec(ymd);
  if (!m) throw new RangeError(`Not a yyyy-mm-dd date: ${ymd}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const back = new Date(t);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) {
    throw new RangeError(`Not a real calendar date: ${ymd}`);
  }
  return t;
}

function fromUtc(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

function addCalendarDays(ymd: string, n: number): string {
  return fromUtc(toUtc(ymd) + n * MS_PER_DAY);
}

function isWeekend(ymd: string): boolean {
  const dow = new Date(toUtc(ymd)).getUTCDay();
  return dow === 0 || dow === 6;
}

function isBusinessDay(ymd: string, holidays: ReadonlySet<string>): boolean {
  if (!inHolidayTable(ymd)) throw new HolidayTableExpired(ymd);
  return !isWeekend(ymd) && !holidays.has(ymd);
}

/** Business days in (from, to], for from <= to. Throws if any day needed is outside the table. */
function businessDaysBetween(from: string, to: string): number {
  if (!inHolidayTable(from)) throw new HolidayTableExpired(from);
  let count = 0;
  for (let d = addCalendarDays(from, 1); d <= to; d = addCalendarDays(d, 1)) {
    if (isBusinessDay(d, US_FEDERAL_HOLIDAYS)) count++;
  }
  return count;
}

// ---------------------------------------------------------------- public API

/** The calendar date (yyyy-mm-dd) of an instant in an IANA time zone. */
export function localDate(instantIso: string, timeZone: string): string {
  const t = Date.parse(instantIso);
  if (Number.isNaN(t)) throw new RangeError(`Not an ISO instant: ${instantIso}`);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(t));
  const get = (type: Intl.DateTimeFormatPartTypes): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year').padStart(4, '0')}-${get('month')}-${get('day')}`;
}

/**
 * Moves n business days from ymd (n may be negative or 0; 0 returns ymd unchanged).
 * The start date and every day passed over must lie inside the holiday table, or this
 * throws HolidayTableExpired. `holidays` defaults to the US federal table.
 */
export function addBusinessDays(
  ymd: string,
  n: number,
  holidays: ReadonlySet<string> = US_FEDERAL_HOLIDAYS,
): string {
  if (!Number.isInteger(n)) throw new RangeError(`Business days must be a whole number: ${n}`);
  toUtc(ymd);
  if (!inHolidayTable(ymd)) throw new HolidayTableExpired(ymd);
  const step = n < 0 ? -1 : 1;
  let left = Math.abs(n);
  let d = ymd;
  while (left > 0) {
    d = addCalendarDays(d, step);
    if (isBusinessDay(d, holidays)) left--;
  }
  return d;
}

export function computeDue(input: {
  mode: Mode;
  dayZeroAt: string;
  timeZone: string;
  seriousness: Seriousness[] | 'not-serious' | null;
}): DueResult {
  const dayZero = localDate(input.dayZeroAt, input.timeZone);
  // An empty criteria list is treated as undecided: no deadline is chosen until a person
  // picks at least one criterion or "not serious".
  const decided: 'serious' | 'not-serious' | null =
    input.seriousness === 'not-serious'
      ? 'not-serious'
      : input.seriousness !== null && input.seriousness.length > 0
        ? 'serious'
        : null;

  if (input.mode === 'us-consumer') {
    const dueIfSerious = addBusinessDays(dayZero, US_SERIOUS_BUSINESS_DAYS);
    if (decided === 'serious') return { due: dueIfSerious, dueIfSerious, dueIfNotSerious: null, rule: RULE_US_SERIOUS };
    if (decided === 'not-serious') return { due: null, dueIfSerious, dueIfNotSerious: null, rule: RULE_US_NOT_SERIOUS };
    return { due: null, dueIfSerious, dueIfNotSerious: null, rule: RULE_US_UNDECIDED };
  }

  const dueIfSerious = addCalendarDays(dayZero, EU_SERIOUS_CALENDAR_DAYS);
  const dueIfNotSerious = addCalendarDays(dayZero, EU_NOT_SERIOUS_CALENDAR_DAYS);
  if (decided === 'serious') return { due: dueIfSerious, dueIfSerious, dueIfNotSerious, rule: RULE_EU_SERIOUS };
  if (decided === 'not-serious') return { due: dueIfNotSerious, dueIfSerious, dueIfNotSerious, rule: RULE_EU_NOT_SERIOUS };
  return { due: null, dueIfSerious, dueIfNotSerious, rule: RULE_EU_UNDECIDED };
}

/**
 * Days left from today to due: business days for us-consumer, calendar days for eu-medicine.
 * n is 0 on the due date and negative after it.
 */
export function daysLeft(due: string, today: string, mode: Mode): DaysLeft {
  const pastDue = today > due;
  if (mode === 'eu-medicine') {
    const n = Math.round((toUtc(due) - toUtc(today)) / MS_PER_DAY);
    return { n, unit: 'calendar', pastDue };
  }
  toUtc(due);
  toUtc(today);
  if (!pastDue) return { n: businessDaysBetween(today, due), unit: 'business', pastDue };
  // Past due counts business days late. A weekend or holiday right after the due date still
  // counts as past due, so n is at least -1 and the UI never shows "Due today" once it has passed.
  return { n: -Math.max(1, businessDaysBetween(due, today)), unit: 'business', pastDue };
}

/** 'Thu, Dec 3, 2026'. The UI writes dates out (CLAUDE.md, UI words). */
export function formatLongDate(ymd: string): string {
  const date = new Date(toUtc(ymd));
  const weekday = WEEKDAYS[date.getUTCDay()] ?? '';
  const month = MONTHS[date.getUTCMonth()] ?? '';
  return `${weekday}, ${month} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}

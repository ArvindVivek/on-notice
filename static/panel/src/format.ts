/**
 * The words and dates the panel shows (design 1.2). Pure: no React, no I/O. Dates are always
 * written out ("Thu, Dec 3, 2026") and counts are always computed ("5 business days left").
 */
import type { CaseStatus } from '../../../src/domain/api';
import { computeDue, daysLeft, formatLongDate, localDate } from '../../../src/domain/clock';
import type { DaysLeft, DetailKey, Mode, NotACaseReason, Seriousness } from '../../../src/domain/types';

export const DETAIL_LABEL: Record<DetailKey, string> = {
  patient: 'Patient',
  reporter: 'Reporter',
  reaction: 'Reaction',
  product: 'Product',
};

export const SERIOUSNESS_LABEL: Record<Seriousness, string> = {
  death: 'Death',
  'life-threatening': 'Life-threatening',
  hospitalization: 'Hospital stay',
  disability: 'Lasting disability',
  'birth-defect': 'Birth defect',
  'important-medical-event': 'Other important medical event',
  infection: 'Infection',
  disfigurement: 'Significant disfigurement',
};

/** The only reasons a person can give. There is no "the customer says it is unrelated" choice (design 1.3 A). */
export const NOT_A_CASE_REASONS: readonly { id: NotACaseReason; label: string }[] = [
  { id: 'no-health-effect', label: 'No health effect is described' },
  { id: 'not-our-product', label: 'Not one of our products' },
  { id: 'duplicate', label: 'Duplicate of another request' },
  { id: 'test-or-spam', label: 'Test or spam message' },
  { id: 'other', label: 'Other' },
];

/** What a person reads on the status pill. On Notice never says a request is a case; a person does. */
export const STATUS_LABEL: Record<CaseStatus, string> = {
  possible: 'Possible case',
  'needs-details': 'Possible case',
  valid: 'Possible case',
  confirmed: 'Confirmed by a person',
  'not-a-case': 'Closed as not a case',
};

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** "a", "a and b", "a, b and c". */
export function listWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** "Thu, Dec 3, 2026" for an instant in a time zone, or for a yyyy-mm-dd date. An unreadable value is shown as is. */
export function longDate(value: string, timeZone: string): string {
  try {
    return formatLongDate(YMD.test(value) ? value : localDate(value, timeZone));
  } catch {
    return value;
  }
}

/** "10:14 am" in a time zone. Newer ICU versions put a narrow no-break space before am/pm; a plain space reads the same everywhere. */
export function clockTime(iso: string, timeZone: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const text = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone }).format(date);
    // \s also matches the no-break spaces.
    return text.replace(/\s/g, ' ').toLowerCase();
  } catch {
    return '';
  }
}

/** "Thu, Dec 3, 2026, 10:14 am". */
export function dateTime(iso: string, timeZone: string): string {
  const time = clockTime(iso, timeZone);
  return time ? `${longDate(iso, timeZone)}, ${time}` : longDate(iso, timeZone);
}

/** "5 business days", "1 day": the count and its unit, without "left" or "past due". */
export function dayCount(n: number, unit: DaysLeft['unit']): string {
  const word = unit === 'business' ? 'business day' : 'day';
  return plural(Math.abs(n), word, `${word}s`);
}

/** "5 business days left", "Due tomorrow", "Due today" or "Past due by 2 business days". Same words as the Cases tab. */
export function daysLeftText(d: DaysLeft): string {
  if (d.pastDue) return `Past due by ${dayCount(d.n, d.unit)}`;
  if (d.n === 0) return 'Due today';
  if (d.n === 1 && d.unit === 'calendar') return 'Due tomorrow';
  return `${dayCount(d.n, d.unit)} left`;
}

/** "description, 2 comments": where On Notice looked for a detail it did not find. */
export function lookedIn(searchedSegmentIds: readonly string[]): string {
  const comments = searchedSegmentIds.filter((id) => id !== 'desc').length;
  const parts: string[] = [];
  if (searchedSegmentIds.includes('desc')) parts.push('description');
  if (comments > 0) parts.push(plural(comments, 'comment', 'comments'));
  return parts.length > 0 ? parts.join(', ') : 'every message';
}

/**
 * How long the rule gives, counted the way "days left" is counted: 15 business days (US),
 * or 15 or 90 calendar days (EU). Read from the clock itself, so the panel never carries its
 * own copy of a legal number. Null when the clock cannot say (outside the holiday table).
 */
export function ruleSpan(mode: Mode, dayZeroAt: string, which: 'serious' | 'not-serious'): { n: number; unit: DaysLeft['unit'] } | null {
  try {
    const due = computeDue({ mode, dayZeroAt, timeZone: 'UTC', seriousness: null });
    const target = which === 'serious' ? due.dueIfSerious : due.dueIfNotSerious;
    if (!target) return null;
    const span = daysLeft(target, localDate(dayZeroAt, 'UTC'), mode);
    return span.n > 0 ? { n: span.n, unit: span.unit } : null;
  } catch {
    return null;
  }
}

const MS_PER_DAY = 86_400_000;

/**
 * EU only: the due date if the report is not serious. The backend sends the "if serious" date;
 * the other one sits a fixed number of calendar days after it, and that gap comes from the clock.
 */
export function dueIfNotSerious(mode: Mode, dayZeroAt: string, dueIfSerious: string): string | null {
  if (mode !== 'eu-medicine') return null;
  const serious = ruleSpan(mode, dayZeroAt, 'serious');
  const notSerious = ruleSpan(mode, dayZeroAt, 'not-serious');
  const from = Date.parse(`${dueIfSerious}T00:00:00.000Z`);
  if (!serious || !notSerious || Number.isNaN(from)) return null;
  return new Date(from + (notSerious.n - serious.n) * MS_PER_DAY).toISOString().slice(0, 10);
}

/** Wraps a quote in typographic quotation marks. */
export function quoted(text: string): string {
  return `“${text}”`;
}

/**
 * Shared by both resolvers: the resolver context and the CaseRecord to CaseRow mapping
 * (days left, days in review, the demo timeline flag). Pure except `toCaseRows`, which
 * reads settings and the demo timeline property.
 */
import { productShown } from '../ai/aliases';
import type { CaseRow, Settings } from '../domain/api';
import { daysLeft, HolidayTableExpired, localDate } from '../domain/clock';
import type { CaseRecord } from '../domain/types';
import { DETAIL_KEYS } from '../domain/types';
import { SAMPLE_SEED_TAG } from '../config';
import { getDemoTimeline } from '../jira/properties';
import { nowIso } from '../platform/time';
import { workingDeadline } from '../store/cases';
import { getSettings } from '../store/settings';

/** What the resolver wrapper takes from the invocation context. Never read from the payload. */
export interface ResolverCtx {
  accountId: string;
}

const MS_PER_DAY = 86_400_000;

function dayNumber(ymd: string): number {
  return Date.parse(`${ymd}T00:00:00Z`) / MS_PER_DAY;
}

/**
 * Calendar days since the case was flagged, until a person confirmed it or closed it
 * (then the count stops there). Sample data on the demo timeline is flagged "now" in
 * real time, which would always read 0, so those rows count from the earliest moment
 * the shifted story gives instead.
 */
function daysInReview(c: CaseRecord, now: string, timeZone: string, demoTimeline: boolean): number {
  let start = c.flaggedAt;
  if (demoTimeline) {
    const story = [c.dayZeroAt, ...DETAIL_KEYS.map((k) => c.body.details[k].foundAt)].filter((v): v is string => v !== null);
    for (const at of story) if (Date.parse(at) < Date.parse(start)) start = at;
  }
  let end = now;
  if (c.status === 'confirmed' && c.body.confirmedAt) end = c.body.confirmedAt;
  if (c.status === 'not-a-case' && c.body.notACase) end = c.body.notACase.at;
  const n = dayNumber(localDate(end, timeZone)) - dayNumber(localDate(start, timeZone));
  return Math.max(0, Math.round(n));
}

export function toCaseRow(c: CaseRecord, o: { now: string; timeZone: string; demoTimeline: boolean; products?: Settings['products'] }): CaseRow {
  let left: CaseRow['daysLeft'] = null;
  const deadline = workingDeadline(c);
  if (deadline) {
    try {
      left = daysLeft(deadline, localDate(o.now, o.timeZone), c.mode);
    } catch (err) {
      // Outside the holiday table the clock refuses to guess; the row shows no count.
      if (!(err instanceof HolidayTableExpired)) throw err;
    }
  }
  const product = c.body.details.product;
  return {
    issueKey: c.issueKey,
    summary: c.summary,
    ...productShown(product.state === 'found' ? product.quote : null, o.products),
    status: c.status,
    dayZero: c.dayZeroAt,
    due: c.dueDate,
    dueIfSerious: c.dueIfSerious,
    daysLeft: left,
    daysInReview: daysInReview(c, o.now, o.timeZone, o.demoTimeline),
    demoTimeline: o.demoTimeline,
  };
}

/** Only sample requests can carry the timeline; a real request is never shifted. */
async function hasDemoTimeline(c: CaseRecord): Promise<boolean> {
  if (c.seedTag !== SAMPLE_SEED_TAG) return false;
  try {
    return (await getDemoTimeline(c.issueKey)) !== null;
  } catch (err) {
    console.error('on-notice: could not read the demo timeline', err);
    return false;
  }
}

export async function toCaseRows(cases: CaseRecord[]): Promise<CaseRow[]> {
  if (cases.length === 0) return [];
  const { timeZone, products } = await getSettings();
  const now = nowIso();
  const flags = await Promise.all(cases.map(hasDemoTimeline));
  return cases.map((c, i) => toCaseRow(c, { now, timeZone, demoTimeline: flags[i] === true, products }));
}

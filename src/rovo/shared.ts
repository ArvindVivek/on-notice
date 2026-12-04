/**
 * Helpers both Rovo actions share (design 3.3, 3.4): reading the request key and the
 * caller, the no-access answer, and the plain-words formatting of dates, counts and
 * message labels. Every answer ends with the MUST_SAY fields, which `toAnswerText` adds.
 */
import { BRAND, LIMITS_LINE } from '../brand';
import { daysLeft, formatLongDate, localDate } from '../domain/clock';
import type { DaysLeft, DetailState, Mode, Segment } from '../domain/types';
import { jiraOk } from '../platform/jira';
import { nowIso } from '../platform/time';

/** Design 3.3 step 1. The same words for "no access" and "no such request", so nothing leaks. */
export const NO_ACCESS_MESSAGE = "You don't have access to that request, or it doesn't exist.";

/** Jira issue keys: a project key, a dash and a number ("SUP-140"). */
const ISSUE_KEY = /^[A-Z][A-Z0-9_]*-\d+$/;

/**
 * The request key from the action inputs. Rovo puts inputs at the top of the payload;
 * when the agent runs on an issue page, the platform also passes the key in
 * `payload.context.jira`. Any other field in the payload, an `accountId` included, is
 * untrusted and never read.
 */
export function readIssueKey(payload: unknown): string | null {
  const p = (payload ?? {}) as { issueKey?: unknown; context?: { jira?: { issueKey?: unknown } } };
  const raw = typeof p.issueKey === 'string' && p.issueKey.trim() ? p.issueKey : p.context?.jira?.issueKey;
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toUpperCase();
  return ISSUE_KEY.test(key) ? key : null;
}

/**
 * The caller, from the invocation context only (design 3.3; CLAUDE.md gotcha). Forge
 * passes it as `context.principal.accountId`. With no caller there is nobody to check
 * permissions for, so the action answers as if the person had no access.
 */
export function callerAccountId(context: unknown): string | null {
  const c = (context ?? {}) as { principal?: { accountId?: unknown }; accountId?: unknown };
  const id = c.principal?.accountId ?? c.accountId;
  return typeof id === 'string' && id.length > 0 ? id : null;
}

/** What every answer tells the calling agent about the limits line. */
export const MUST_SAY_RULE = 'End your reply to the user with the mustSay text, word for word.';

/**
 * The last fields of every answer: the limits line and the rule to repeat it. A plain
 * `limits` field was dropped by a Rovo Studio agent (S5, live), so the answer itself now
 * tells the agent to say it.
 */
export const MUST_SAY = { mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE } as const;

/** JSON text with the MUST_SAY fields last (design 3.3: "returned as JSON text"). */
export function toAnswerText(answer: object): string {
  return JSON.stringify({ ...answer, ...MUST_SAY });
}

export function noAccessText(issueKey: string | null): string {
  return toAnswerText({ issueKey, message: NO_ACCESS_MESSAGE });
}

/**
 * Link to the request. The codebase exposes no site base URL, so this is relative to the
 * Jira site; the agent shows it on the same site.
 */
export function reviewLink(issueKey: string): string {
  return `/browse/${encodeURIComponent(issueKey)}`;
}

/** The numeric issue id, which dz_case rows and job keys use. One small read as the app. */
export async function issueIdOf(issueKey: string): Promise<string> {
  const issue = (await jiraOk({
    as: 'app',
    method: 'GET',
    path: `/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary`,
  })) as { id?: unknown };
  if (typeof issue.id !== 'string' || !issue.id) throw new Error('issue has no id');
  return issue.id;
}

/** 'Thu, Dec 3, 2026' for an instant, in the site's time zone. */
export function dayText(iso: string, timeZone: string): string {
  try {
    return formatLongDate(localDate(iso, timeZone));
  } catch {
    return iso;
  }
}

/** "5 business days left", "1 day left", "due today", "2 business days past due". */
export function daysLeftText(d: DaysLeft): string {
  const unit = d.unit === 'business' ? 'business day' : 'day';
  const count = (n: number) => `${n} ${unit}${n === 1 ? '' : 's'}`;
  if (d.pastDue) return `${count(Math.abs(d.n))} past due`;
  if (d.n === 0) return 'due today';
  return `${count(d.n)} left`;
}

/** 'Thu, Dec 24, 2026 (5 business days left)'. Falls back to the date alone if the count cannot be made. */
export function dueText(ymd: string, mode: Mode, timeZone: string): string {
  let date: string;
  try {
    date = formatLongDate(ymd);
  } catch {
    return ymd;
  }
  try {
    const today = localDate(nowIso(), timeZone);
    return `${date} (${daysLeftText(daysLeft(ymd, today, mode))})`;
  } catch {
    return date;
  }
}

/**
 * Builds labels like 'message 2, Thu, Dec 3, 2026'. N is the 1-based position when the
 * messages are ordered by time (the same numbering as the handoff summary). An unknown
 * segment id (a deleted comment) gives null; nothing is invented.
 */
export function messageLabeler(segments: readonly Segment[], timeZone: string): (segmentId: string | null) => string | null {
  const ordered = segments
    .map((s, i) => ({ s, i }))
    .sort((a, b) => {
      const ta = Date.parse(a.s.createdAt);
      const tb = Date.parse(b.s.createdAt);
      if (Number.isNaN(ta) || Number.isNaN(tb) || ta === tb) return a.i - b.i;
      return ta - tb;
    });
  const labels = new Map(ordered.map(({ s }, n) => [s.id, `message ${n + 1}, ${dayText(s.createdAt, timeZone)}`]));
  return (segmentId) => (segmentId === null ? null : (labels.get(segmentId) ?? null));
}

export const DETAIL_STATE_TEXT: Record<DetailState, string> = {
  found: 'found',
  'not-found-yet': 'not found yet',
  'confirmed-missing': 'confirmed missing',
};

/** Logged to the console only; the person sees a plain answer. Never logs ticket text. */
export function logFailure(action: string, err: unknown): void {
  const message = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`${BRAND.slug}: ${action} failed: ${message}`);
}

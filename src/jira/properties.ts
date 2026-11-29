/**
 * On Notice's issue properties (design 2.3). All are written and read as the app.
 * - `dayzero`: `{ status, due }`, so JQL can find open cases and sort by due date.
 * - `dayzero.demoTimeline`: sample data only; business-day offsets per segment ref.
 * - `dayzero.checkedAt`: when a request was screened and not flagged.
 */
import type { CaseStatus } from '../domain/api';
import { jira, jiraOk, JiraError } from '../platform/jira';
import { nowIso } from '../platform/time';

export const CASE_PROPERTY = 'dayzero';
export const DEMO_TIMELINE_PROPERTY = 'dayzero.demoTimeline';
export const CHECKED_AT_PROPERTY = 'dayzero.checkedAt';

function propertyPath(issueKey: string, prop: string): string {
  return `/rest/api/3/issue/${encodeURIComponent(issueKey)}/properties/${encodeURIComponent(prop)}`;
}

export async function setCaseProperty(issueKey: string, v: { status: CaseStatus; due: string | null }): Promise<void> {
  await jiraOk({
    as: 'app',
    method: 'PUT',
    path: propertyPath(issueKey, CASE_PROPERTY),
    body: { status: v.status, due: v.due },
  });
}

/** Records that the request was screened and not flagged (design 2.6, dz.screen step 4). */
export async function setCheckedAt(issueKey: string, at: string = nowIso()): Promise<void> {
  await jiraOk({ as: 'app', method: 'PUT', path: propertyPath(issueKey, CHECKED_AT_PROPERTY), body: at });
}

/**
 * Writes the sample timeline (seeder only). Offsets are signed business days from the
 * day the request is read: `{ desc: -14, m2: -13 }` means 14 and 13 business days ago.
 */
export async function setDemoTimeline(issueKey: string, offsets: Record<string, number>): Promise<void> {
  await jiraOk({ as: 'app', method: 'PUT', path: propertyPath(issueKey, DEMO_TIMELINE_PROPERTY), body: offsets });
}

/**
 * The sample timeline offsets, for example `{ desc: -14, m2: -13 }`, or null when the
 * property is missing or holds no usable entry. Entries that are not whole numbers are
 * dropped, because addBusinessDays only takes whole days.
 */
export async function getDemoTimeline(issueKey: string): Promise<Record<string, number> | null> {
  const path = propertyPath(issueKey, DEMO_TIMELINE_PROPERTY);
  const res = await jira({ as: 'app', method: 'GET', path });
  if (res.status === 404) return null;
  if (res.status < 200 || res.status > 299) throw new JiraError(res.status, path);
  const value = (res.json as { value?: unknown } | null)?.value;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out: Record<string, number> = {};
  for (const [k, n] of Object.entries(value as Record<string, unknown>)) {
    if (typeof n === 'number' && Number.isInteger(n)) out[k] = n;
  }
  return Object.keys(out).length > 0 ? out : null;
}

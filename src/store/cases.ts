/**
 * dz_case access. Stays inside the SQL dialect in src/platform/sql.ts: no upserts, one
 * ORDER BY column, no joins. Dates go in and out through ./sqlValues.
 */
import type { CaseBody, CaseRecord, Mode } from '../domain/types';
import type { CaseStatus, Settings } from '../domain/api';
import { execute } from '../platform/sql';
import { fromSqlDate, fromSqlDateTime, nullable, parseJson, toSqlDateTime } from './sqlValues';

export type CaseFilter = 'open' | 'confirmed' | 'not-a-case' | 'all';

/**
 * 'open' means every status that still needs a person: possible, needs-details and valid.
 * A 'valid' case is still open because the person has not confirmed it yet; the clock is
 * running. Only 'confirmed' and 'not-a-case' are finished.
 */
const OPEN_STATUSES: ReadonlySet<CaseStatus> = new Set<CaseStatus>(['possible', 'needs-details', 'valid']);

function str(v: unknown): string {
  return String(v);
}

function rowToCase(r: Record<string, unknown>): CaseRecord {
  return {
    id: str(r.id),
    issueKey: str(r.issue_key),
    projectKey: str(r.project_key),
    summary: str(r.summary),
    mode: str(r.mode) as Mode,
    productType: str(r.product_type) as Settings['productType'],
    status: str(r.status) as CaseStatus,
    dayZeroAt: nullable(r.day_zero_at, fromSqlDateTime),
    dueDate: nullable(r.due_date, fromSqlDate),
    dueIfSerious: nullable(r.due_if_serious, fromSqlDate),
    flaggedAt: fromSqlDateTime(r.flagged_at),
    segmentsHash: str(r.segments_hash),
    body: parseJson<CaseBody>(r.body_json),
    seedTag: nullable(r.seed_tag, str),
    updatedAt: fromSqlDateTime(r.updated_at),
  };
}

/** Insert the case, or update it when a row with the same id exists. */
export async function upsertCase(c: CaseRecord): Promise<void> {
  const existing = await execute('SELECT id FROM dz_case WHERE id = ?', [c.id]);
  const dayZeroAt = nullable(c.dayZeroAt, toSqlDateTime);
  const flaggedAt = toSqlDateTime(c.flaggedAt);
  const updatedAt = toSqlDateTime(c.updatedAt);
  const body = JSON.stringify(c.body);
  if (existing.rows.length > 0) {
    // flagged_at and seed_tag are set once at insert and never rewritten.
    await execute(
      'UPDATE dz_case SET issue_key = ?, project_key = ?, summary = ?, mode = ?, product_type = ?, status = ?, day_zero_at = ?, due_date = ?, due_if_serious = ?, segments_hash = ?, body_json = ?, updated_at = ? WHERE id = ?',
      [
        c.issueKey,
        c.projectKey,
        c.summary,
        c.mode,
        c.productType,
        c.status,
        dayZeroAt,
        c.dueDate,
        c.dueIfSerious,
        c.segmentsHash,
        body,
        updatedAt,
        c.id,
      ],
    );
    return;
  }
  await execute(
    'INSERT INTO dz_case (id, issue_key, project_key, summary, mode, product_type, status, day_zero_at, due_date, due_if_serious, flagged_at, segments_hash, body_json, seed_tag, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      c.id,
      c.issueKey,
      c.projectKey,
      c.summary,
      c.mode,
      c.productType,
      c.status,
      dayZeroAt,
      c.dueDate,
      c.dueIfSerious,
      flaggedAt,
      c.segmentsHash,
      body,
      c.seedTag,
      updatedAt,
    ],
  );
}

export async function getCase(issueKey: string): Promise<CaseRecord | null> {
  const res = await execute('SELECT * FROM dz_case WHERE issue_key = ?', [issueKey]);
  const row = res.rows[0];
  return row ? rowToCase(row) : null;
}

/**
 * The deadline a case is worked against: its due date once seriousness is decided, and
 * the "if serious" date while it is undecided (fail toward flagging: a person sees the
 * tighter clock until they decide). A US case decided not serious has none.
 */
export function workingDeadline(c: Pick<CaseRecord, 'dueDate' | 'dueIfSerious' | 'body'>): string | null {
  if (c.dueDate) return c.dueDate;
  const decided = c.body.seriousness.decided;
  // An empty list is undecided, as in clock.ts computeDue.
  return decided === null || (Array.isArray(decided) && decided.length === 0) ? c.dueIfSerious : null;
}

/**
 * Past due first, then fewest days left. Both are the same order: working deadline
 * ascending (a past due date is simply an earlier one), cases with none last, ties by
 * flagged_at so the list does not shuffle between loads. Sorted here because the
 * dialect has one ORDER BY column and no NULLS LAST.
 */
export async function listCases(filter: CaseFilter): Promise<CaseRecord[]> {
  const res =
    filter === 'confirmed' || filter === 'not-a-case'
      ? await execute('SELECT * FROM dz_case WHERE status = ?', [filter])
      : await execute('SELECT * FROM dz_case');
  const cases = res.rows.map(rowToCase).filter((c) => filter !== 'open' || OPEN_STATUSES.has(c.status));
  return cases.sort((a, b) => {
    const da = workingDeadline(a);
    const db = workingDeadline(b);
    if (da !== db) {
      if (da === null) return 1;
      if (db === null) return -1;
      return da < db ? -1 : 1;
    }
    if (a.flaggedAt === b.flaggedAt) return 0;
    return a.flaggedAt < b.flaggedAt ? -1 : 1;
  });
}

/** How many dz_case rows carry this seed tag (the Settings "sample count"). */
export async function countBySeedTag(seedTag: string): Promise<number> {
  const res = await execute('SELECT COUNT(*) AS n FROM dz_case WHERE seed_tag = ?', [seedTag]);
  return Number(res.rows[0]?.n ?? 0);
}

/**
 * Deletes the dz_case rows with this seed tag and returns how many. dz_audit rows are
 * never touched: the audit is append-only, even for sample data. The count comes from a
 * SELECT first because the DELETE result's affected-row count is not guaranteed.
 */
export async function deleteBySeedTag(seedTag: string): Promise<number> {
  const n = await countBySeedTag(seedTag);
  if (n > 0) await execute('DELETE FROM dz_case WHERE seed_tag = ?', [seedTag]);
  return n;
}

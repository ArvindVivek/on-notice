/**
 * dz_recheck: requests whose last screen found the AI unavailable (`cap_reached`, `ai_off`
 * or `provider_error`, which is also what the Claude Console spend limit returns). One row
 * per request. The panel shows its limit state while a row exists, and the hourly recheck
 * (src/triggers/recheck.ts) screens the rows again, oldest first. Any finished screen of
 * the request deletes its row.
 */
import type { LlmFailReason } from '../domain/types';
import { execute } from '../platform/sql';
import { fromSqlDateTime, toSqlDateTime } from './sqlValues';

export interface RecheckMark {
  issueId: string;
  issueKey: string;
  reason: LlmFailReason;
  /** The first time the request could not be checked: its place in line. */
  markedAt: string;
  /** The latest time; a recheck that also fails moves this, never `markedAt`. */
  lastAt: string;
}

function rowToMark(r: Record<string, unknown>): RecheckMark {
  return {
    issueId: String(r.id),
    issueKey: String(r.issue_key),
    reason: String(r.reason) as LlmFailReason,
    markedAt: fromSqlDateTime(r.marked_at),
    lastAt: fromSqlDateTime(r.last_at),
  };
}

/** Saves the request for a recheck. A request already in line keeps its place. */
export async function markForRecheck(m: { issueId: string; issueKey: string; reason: LlmFailReason; at: string }): Promise<void> {
  const at = toSqlDateTime(m.at);
  const existing = await execute('SELECT id FROM dz_recheck WHERE id = ?', [m.issueId]);
  if (existing.rows.length > 0) {
    await execute('UPDATE dz_recheck SET reason = ?, last_at = ? WHERE id = ?', [m.reason, at, m.issueId]);
    return;
  }
  await execute('INSERT INTO dz_recheck (id, issue_key, reason, marked_at, last_at) VALUES (?, ?, ?, ?, ?)', [
    m.issueId,
    m.issueKey,
    m.reason,
    at,
    at,
  ]);
}

export async function clearRecheckMark(issueId: string): Promise<void> {
  await execute('DELETE FROM dz_recheck WHERE id = ?', [issueId]);
}

export async function getRecheckMark(issueKey: string): Promise<RecheckMark | null> {
  const res = await execute('SELECT * FROM dz_recheck WHERE issue_key = ?', [issueKey]);
  const row = res.rows[0];
  return row ? rowToMark(row) : null;
}

/**
 * The requests waiting longest come first. The limit is written into the statement as a whole
 * number: Forge SQL refuses `LIMIT ?` (ER_WRONG_ARGUMENTS 1210), which stopped every recheck live.
 */
export async function oldestRecheckMarks(limit: number): Promise<RecheckMark[]> {
  const n = Math.max(1, Math.floor(Number(limit) || 1));
  const res = await execute(`SELECT * FROM dz_recheck ORDER BY marked_at ASC LIMIT ${n}`);
  return res.rows.map(rowToMark);
}

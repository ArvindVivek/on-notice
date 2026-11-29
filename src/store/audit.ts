/**
 * dz_audit access. INSERT and SELECT only: the table is append-only (an ESLint rule and
 * a test enforce it). Nothing here may update or delete an audit row.
 */
import type { AuditAction, AuditRow, CaseBody } from '../domain/types';
import { execute } from '../platform/sql';
import { checkRowId, fromSqlDateTime, nullable, parseJson, toSqlDateTime } from './sqlValues';

export async function appendAudit(row: AuditRow): Promise<void> {
  await execute(
    'INSERT INTO dz_audit (id, issue_key, at, actor, action, before_json, after_json, model, tokens) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      checkRowId(row.id),
      row.issueKey,
      toSqlDateTime(row.at),
      row.actor,
      row.action,
      nullable(row.before, (b) => JSON.stringify(b)),
      nullable(row.after, (b) => JSON.stringify(b)),
      row.model,
      row.tokens,
    ],
  );
}

/** The audit trail of one request, oldest first. */
export async function listAudit(issueKey: string): Promise<AuditRow[]> {
  const res = await execute('SELECT * FROM dz_audit WHERE issue_key = ? ORDER BY at ASC', [issueKey]);
  return res.rows.map((r) => ({
    id: String(r.id),
    issueKey: String(r.issue_key),
    at: fromSqlDateTime(r.at),
    actor: String(r.actor),
    action: String(r.action) as AuditAction,
    before: nullable(r.before_json, (v) => parseJson<CaseBody>(v)),
    after: nullable(r.after_json, (v) => parseJson<CaseBody>(v)),
    model: nullable(r.model, String),
    tokens: nullable(r.tokens, Number),
  }));
}

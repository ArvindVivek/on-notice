/**
 * Forge SQL adapter. Statements use `?` placeholders only, never string-built values.
 *
 * Dialect contract (the fake in test/fakes/sql.ts implements exactly this subset, so
 * store code must stay inside it):
 * - `CREATE TABLE IF NOT EXISTS t (col TYPE ..., PRIMARY KEY (col))` and `CREATE INDEX ...` (ignored by the fake)
 * - `INSERT INTO t (a, b) VALUES (?, ?)`
 * - `SELECT * | a, b | COUNT(*) AS n FROM t [WHERE a = ? [AND b = ?] | WHERE a IN (?, ?)] [ORDER BY a [ASC|DESC]] [LIMIT n]`
 * - `UPDATE t SET a = ?, b = ? WHERE c = ? [AND d = ?]`
 * - `DELETE FROM t WHERE a = ? [AND b = ?]`
 * JSON lives in TEXT columns as strings; the store parses it. No joins, no upserts.
 */
export interface SqlResult {
  rows: Record<string, unknown>[];
  affectedRows?: number;
}

export type SqlExecutor = (statement: string, params?: unknown[]) => Promise<SqlResult>;

let executor: SqlExecutor | null = null;

export function setSqlExecutor(e: SqlExecutor): void {
  executor = e;
}

export function execute(statement: string, params: unknown[] = []): Promise<SqlResult> {
  if (!executor) throw new Error('sql adapter used before setSqlExecutor()');
  return executor(statement, params);
}

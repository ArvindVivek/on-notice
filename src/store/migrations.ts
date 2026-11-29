/**
 * The ordered dz_ migrations (design 2.3). They run only in the kit's install trigger
 * (`runMigrations`, C11), on install and on upgrade, never lazily from a resolver.
 *
 * Every statement is CREATE TABLE IF NOT EXISTS, so running them twice is harmless. That
 * also means a later column change needs a NEW migration entry (an ALTER), never an edit
 * of an entry that has already shipped.
 *
 * Differences from design 2.3, on purpose:
 * - dz_case has a `summary` column: CaseRecord carries the issue summary and the Cases
 *   list shows it without a Jira call per row.
 * - JSON fields are TEXT, not JSON: the SQL fake (and the dialect in src/platform/sql.ts)
 *   keeps JSON as strings, and the store parses it.
 * - DATETIME(3) keeps milliseconds so an ISO instant round-trips exactly.
 * No SQL comments inside the DDL: the statements are matched as one line.
 */
import { registerMigrations } from '../platform/kit';

export interface DzMigration {
  name: string;
  ddl: string;
}

export const DZ_MIGRATIONS: DzMigration[] = [
  {
    name: 'dz-001-case',
    ddl: `CREATE TABLE IF NOT EXISTS dz_case (
  id VARCHAR(64) PRIMARY KEY,
  issue_key VARCHAR(32) NOT NULL,
  project_key VARCHAR(32) NOT NULL,
  summary TEXT NOT NULL,
  mode VARCHAR(16) NOT NULL,
  product_type VARCHAR(16) NOT NULL,
  status VARCHAR(16) NOT NULL,
  day_zero_at DATETIME(3) NULL,
  due_date DATE NULL,
  due_if_serious DATE NULL,
  flagged_at DATETIME(3) NOT NULL,
  segments_hash CHAR(64) NOT NULL,
  body_json TEXT NOT NULL,
  seed_tag VARCHAR(32) NULL,
  updated_at DATETIME(3) NOT NULL,
  INDEX dz_case_status_due (status, due_date),
  INDEX dz_case_project (project_key),
  INDEX dz_case_issue (issue_key)
)`,
  },
  {
    name: 'dz-002-audit',
    ddl: `CREATE TABLE IF NOT EXISTS dz_audit (
  id VARCHAR(36) PRIMARY KEY,
  issue_key VARCHAR(32) NOT NULL,
  at DATETIME(3) NOT NULL,
  actor VARCHAR(128) NOT NULL,
  action VARCHAR(48) NOT NULL,
  before_json TEXT NULL,
  after_json TEXT NULL,
  model VARCHAR(48) NULL,
  tokens INT NULL,
  INDEX dz_audit_issue (issue_key, at)
)`,
  },
  {
    name: 'dz-003-eval-run',
    ddl: `CREATE TABLE IF NOT EXISTS dz_eval_run (
  id VARCHAR(36) PRIMARY KEY,
  site_id VARCHAR(64) NOT NULL,
  started_at DATETIME(3) NOT NULL,
  variant VARCHAR(16) NOT NULL,
  status VARCHAR(24) NOT NULL,
  recall_num INT NOT NULL,
  recall_den INT NOT NULL,
  flagged INT NOT NULL,
  false_alarms INT NOT NULL,
  traps_handled INT NOT NULL,
  traps_total INT NOT NULL,
  traps_wrongly_cleared INT NOT NULL,
  day_zero_correct INT NULL,
  quotes_shown INT NULL,
  quotes_in_text INT NULL,
  quotes_dropped INT NULL,
  labels_hash CHAR(64) NOT NULL,
  prompt_hash CHAR(64) NOT NULL,
  per_ticket_json TEXT NOT NULL,
  INDEX dz_eval_run_variant (site_id, variant, started_at)
)`,
  },
  {
    name: 'dz-004-recheck',
    ddl: `CREATE TABLE IF NOT EXISTS dz_recheck (
  id VARCHAR(64) PRIMARY KEY,
  issue_key VARCHAR(32) NOT NULL,
  reason VARCHAR(24) NOT NULL,
  marked_at DATETIME(3) NOT NULL,
  last_at DATETIME(3) NOT NULL,
  INDEX dz_recheck_marked (marked_at),
  INDEX dz_recheck_issue (issue_key)
)`,
  },
];

/** Call once at module load in src/index.ts (the orchestrator wires it). */
export function registerDzMigrations(): void {
  registerMigrations(DZ_MIGRATIONS);
}

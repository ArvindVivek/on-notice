/** dz_eval_run access: one row per variant per on-site run (design 2.3, 5.4). */
import type { EvalRunRecord } from '../domain/types';
import { siteId } from '../platform/context';
import { execute } from '../platform/sql';
import { checkRowId, fromSqlDateTime, nullable, parseJson, toSqlDateTime } from './sqlValues';

const VARIANTS: EvalRunRecord['variant'][] = ['dayzero', 'baseline'];

export async function insertEvalRun(r: EvalRunRecord): Promise<void> {
  await execute(
    'INSERT INTO dz_eval_run (id, site_id, started_at, variant, status, recall_num, recall_den, flagged, false_alarms, traps_handled, traps_total, traps_wrongly_cleared, day_zero_correct, quotes_shown, quotes_in_text, quotes_dropped, labels_hash, prompt_hash, per_ticket_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      checkRowId(r.id),
      r.siteId,
      toSqlDateTime(r.startedAt),
      r.variant,
      r.status,
      r.recallNum,
      r.recallDen,
      r.flagged,
      r.falseAlarms,
      r.trapsHandled,
      r.trapsTotal,
      r.trapsWronglyCleared,
      r.dayZeroCorrect,
      r.quotesShown,
      r.quotesInText,
      r.quotesDropped,
      r.labelsHash,
      r.promptHash,
      JSON.stringify(r.perTicket),
    ],
  );
}

function rowToRun(r: Record<string, unknown>): EvalRunRecord {
  return {
    id: String(r.id),
    siteId: String(r.site_id),
    startedAt: fromSqlDateTime(r.started_at),
    variant: String(r.variant) as EvalRunRecord['variant'],
    status: String(r.status) as EvalRunRecord['status'],
    recallNum: Number(r.recall_num),
    recallDen: Number(r.recall_den),
    flagged: Number(r.flagged),
    falseAlarms: Number(r.false_alarms),
    trapsHandled: Number(r.traps_handled),
    trapsTotal: Number(r.traps_total),
    trapsWronglyCleared: Number(r.traps_wrongly_cleared),
    dayZeroCorrect: nullable(r.day_zero_correct, Number),
    quotesShown: nullable(r.quotes_shown, Number),
    quotesInText: nullable(r.quotes_in_text, Number),
    quotesDropped: nullable(r.quotes_dropped, Number),
    labelsHash: String(r.labels_hash),
    promptHash: String(r.prompt_hash),
    perTicket: parseJson<unknown[]>(r.per_ticket_json),
  };
}

/** The newest run of each variant on this site; null when that variant has never run. */
export async function latestEvalRuns(): Promise<Record<EvalRunRecord['variant'], EvalRunRecord | null>> {
  const out: Record<EvalRunRecord['variant'], EvalRunRecord | null> = { dayzero: null, baseline: null };
  for (const variant of VARIANTS) {
    const res = await execute(
      'SELECT * FROM dz_eval_run WHERE site_id = ? AND variant = ? ORDER BY started_at DESC LIMIT 1',
      [siteId(), variant],
    );
    const row = res.rows[0];
    out[variant] = row ? rowToRun(row) : null;
  }
  return out;
}

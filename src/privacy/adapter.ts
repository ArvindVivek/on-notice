/**
 * On Notice's half of personal data reporting (kit contract C20). The kit reports the ids
 * this adapter collects, plus its own kit_job owners, every week, and calls `erase` with the
 * accounts Atlassian says are closed.
 *
 * Where On Notice keeps account ids (nowhere else: issue properties, KVS keys, dz_eval_run
 * and dz_recheck hold none):
 * - dz_audit.actor: the person who made a change ('on-notice' when the app made it).
 * - The case body (dz_case.body_json, and the before/after copies in dz_audit): who decided
 *   seriousness, sent a follow-up, confirmed a detail missing, confirmed the case or closed
 *   it as not a case.
 *
 * Erasing swaps each closed account's id for ERASED_ACCOUNT and keeps every row, so the
 * audit trail still shows that a person made each change and when. The marker is not blank
 * on purpose: rules.ts reads `confirmedBy` as truthy to keep a case confirmed.
 *
 * Both steps read whole tables. That is fine at this app's size (one support project), and
 * both run in the weekly trigger, never on a page load.
 */
import type { CaseBody } from '../domain/types';
import { APP_ACTOR } from '../platform/context';
import type { AccountRef, PrivacyAdapter } from '../platform/kit';
import { execute } from '../platform/sql';
import { fromSqlDateTime, parseJson } from '../store/sqlValues';

/** What an erased account id becomes. Plain words, because the request summary prints it. */
export const ERASED_ACCOUNT = 'a removed account';

function isPersonId(id: unknown): id is string {
  return typeof id === 'string' && id.trim() !== '' && id !== APP_ACTOR && id !== ERASED_ACCOUNT;
}

/** Every account id a case body names. */
export function bodyAccountIds(body: CaseBody | null): string[] {
  if (!body) return [];
  const ids: unknown[] = [
    body.seriousness?.decidedBy,
    body.confirmedBy,
    body.notACase?.by,
    ...(body.followUps ?? []).map((f) => f.byAccountId),
    ...Object.values(body.details ?? {}).map((d) => d?.confirmedMissingBy),
  ];
  return ids.filter(isPersonId);
}

/** The body with every id in `erase` swapped for ERASED_ACCOUNT; the same object when none is. */
export function scrubBody(body: CaseBody, erase: ReadonlySet<string>): CaseBody {
  if (!bodyAccountIds(body).some((id) => erase.has(id))) return body;
  const swap = <T extends string | undefined>(id: T): T => (id !== undefined && erase.has(id) ? (ERASED_ACCOUNT as T) : id);
  const out: CaseBody = {
    ...body,
    seriousness: { ...body.seriousness },
    followUps: body.followUps.map((f) => ({ ...f, byAccountId: swap(f.byAccountId) })),
    details: Object.fromEntries(
      Object.entries(body.details).map(([k, d]) => [k, d.confirmedMissingBy === undefined ? d : { ...d, confirmedMissingBy: swap(d.confirmedMissingBy) }]),
    ) as CaseBody['details'],
  };
  if (out.seriousness.decidedBy !== undefined) out.seriousness.decidedBy = swap(out.seriousness.decidedBy);
  if (out.confirmedBy !== undefined) out.confirmedBy = swap(out.confirmedBy);
  if (out.notACase) out.notACase = { ...out.notACase, by: swap(out.notACase.by) };
  return out;
}

function readBody(v: unknown): CaseBody | null {
  return v === null || v === undefined ? null : parseJson<CaseBody>(v);
}

/** Every account id On Notice stores, each with the time of its latest write. */
export async function collect(): Promise<AccountRef[]> {
  const latest = new Map<string, string>();
  const note = (ids: string[], at: string): void => {
    for (const id of ids) {
      const prev = latest.get(id);
      if (prev === undefined || Date.parse(at) > Date.parse(prev)) latest.set(id, at);
    }
  };

  const audit = await execute('SELECT actor, at, before_json, after_json FROM dz_audit');
  for (const r of audit.rows) {
    const at = fromSqlDateTime(r.at);
    note([r.actor].filter(isPersonId), at);
    note([...bodyAccountIds(readBody(r.before_json)), ...bodyAccountIds(readBody(r.after_json))], at);
  }

  const cases = await execute('SELECT body_json, updated_at FROM dz_case');
  for (const r of cases.rows) note(bodyAccountIds(readBody(r.body_json)), fromSqlDateTime(r.updated_at));

  return [...latest].map(([accountId, updatedAt]) => ({ accountId, updatedAt }));
}

/** Replaces the given account ids everywhere On Notice stores them. Idempotent; keeps every row. */
export async function erase(accountIds: string[]): Promise<void> {
  const gone = new Set(accountIds.filter(isPersonId));
  if (gone.size === 0) return;

  const audit = await execute('SELECT id, actor, before_json, after_json FROM dz_audit');
  for (const r of audit.rows) {
    const before = readBody(r.before_json);
    const after = readBody(r.after_json);
    const actor = String(r.actor);
    const newBefore = before && scrubBody(before, gone);
    const newAfter = after && scrubBody(after, gone);
    if (!gone.has(actor) && newBefore === before && newAfter === after) continue;
    // The one write dz_audit allows besides INSERT: Atlassian requires closed accounts' ids
    // to be deleted. Only the person is replaced; the row, its action and its time stay.
    await execute(
      // eslint-disable-next-line no-restricted-syntax -- personal data erasure (C20), see above
      'UPDATE dz_audit SET actor = ?, before_json = ?, after_json = ? WHERE id = ?',
      [
        gone.has(actor) ? ERASED_ACCOUNT : actor,
        newBefore === null ? null : JSON.stringify(newBefore),
        newAfter === null ? null : JSON.stringify(newAfter),
        String(r.id),
      ],
    );
  }

  const cases = await execute('SELECT id, body_json FROM dz_case');
  for (const r of cases.rows) {
    const body = readBody(r.body_json);
    if (!body) continue;
    const scrubbed = scrubBody(body, gone);
    if (scrubbed === body) continue;
    await execute('UPDATE dz_case SET body_json = ? WHERE id = ?', [JSON.stringify(scrubbed), String(r.id)]);
  }
}

export const privacyAdapter: PrivacyAdapter = { collect, erase };

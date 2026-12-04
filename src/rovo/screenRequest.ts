/**
 * Rovo action `screen-request` (GET, design 3.3): the pre-close check any agent,
 * Automation rule or person can run. It never closes or changes a request.
 *
 * 1. Permission first, as the caller (from the invocation context, never the inputs).
 *    No access answers with one plain line and reads nothing else.
 * 2. Load the thread as the app and hash it.
 * 3. A case with the same hash is returned as it is: no AI call.
 * 4. Otherwise the fast-tier `screen` runs inside `runInRovoAction` (C7). A new flag
 *    records the case exactly as `dz.screen` does and queues `dz.extract`; the extract
 *    never runs here.
 * 5. Any AI failure or unexpected error answers "not safe to close" (fail safe).
 */
import { BRAND } from '../brand';
import { evaluate } from '../domain/rules';
import { DETAIL_KEYS, type CaseRecord, type DetailKey, type LlmFailReason, type Segment } from '../domain/types';
import type { Settings } from '../domain/api';
import { formatDateTimeUtc } from '../domain/summary';
import { SCREEN_FAILSAFE_MODEL, SCREEN_FAILSAFE_REASON, screen } from '../ai/screen';
import { canUserView, loadSegments } from '../jira/segments';
import { setCaseProperty, setCheckedAt } from '../jira/properties';
import { enqueueExtract, segmentsHash } from '../jobs/extractJob';
import { APP_ACTOR } from '../platform/context';
import { runInRovoAction } from '../platform/kit';
import { nowIso } from '../platform/time';
import { appendAudit } from '../store/audit';
import { getCase, upsertCase } from '../store/cases';
import { getSettings } from '../store/settings';
import { rowId } from '../store/sqlValues';
import {
  DETAIL_STATE_TEXT,
  MUST_SAY,
  callerAccountId,
  dayText,
  dueText,
  issueIdOf,
  logFailure,
  messageLabeler,
  noAccessText,
  readIssueKey,
  reviewLink,
} from './shared';

/** Design 3.3 step 5: a timeout or AI failure fails safe. */
export const NOT_FINISHED_REASON = `${BRAND.name} could not finish checking in time. Treat it as not safe to close.`;
/** The AI is switched off or the daily limit is reached: equally plain, equally not safe. */
export const NOT_CHECKED_REASON = `${BRAND.name} could not check this request right now. Treat it as not safe to close.`;

export const VERDICT_DO_NOT_CLOSE = 'Do not close without review';
export const VERDICT_CLEAR = 'No possible side effect found';
/** Reports a person's decision; On Notice itself never says a request is or is not a case. */
export const VERDICT_REVIEWED = `A person reviewed this request in ${BRAND.name} and marked it not a case`;

/**
 * The answer, in design 3.3's key order. `reason` (why a check failed safe) and
 * `checkedAt` (when a clear check ran) carry the two facts the design asks for beyond
 * the sample; both are null when they do not apply. Unknown values are null.
 */
export interface ScreenAnswer {
  issueKey: string;
  flagged: boolean;
  safeToClose: boolean;
  verdict: string;
  reason: string | null;
  checkedAt: string | null;
  quotes: { message: string | null; text: string }[];
  details: Record<DetailKey, string | null>;
  dayZero: string | null;
  dueIfSerious: string | null;
  reviewLink: string;
  /** The limits line, and the rule telling the calling agent to repeat it word for word. */
  mustSay: string;
  mustSayRule: string;
}

const NO_DETAILS = (): Record<DetailKey, string | null> =>
  Object.fromEntries(DETAIL_KEYS.map((k) => [k, null])) as Record<DetailKey, string | null>;

function failSafeAnswer(issueKey: string, reason: string): ScreenAnswer {
  return {
    issueKey,
    flagged: true,
    safeToClose: false,
    verdict: VERDICT_DO_NOT_CLOSE,
    reason,
    checkedAt: null,
    quotes: [],
    details: NO_DETAILS(),
    dayZero: null,
    dueIfSerious: null,
    reviewLink: reviewLink(issueKey),
    ...MUST_SAY,
  };
}

function clearAnswer(issueKey: string, checkedAt: string): ScreenAnswer {
  return {
    ...failSafeAnswer(issueKey, ''),
    flagged: false,
    safeToClose: true,
    verdict: VERDICT_CLEAR,
    reason: null,
    checkedAt: formatDateTimeUtc(checkedAt),
  };
}

/**
 * A stored case as an answer. `flaggedAgain` is set when a `not-a-case` request was just
 * flagged by a new message: it is not safe to close until a person looks again.
 */
function caseAnswer(c: CaseRecord, segments: readonly Segment[], settings: Settings, flaggedAgain = false): ScreenAnswer {
  const label = messageLabeler(segments, settings.timeZone);
  const reviewed = c.status === 'not-a-case' && !flaggedAgain;
  return {
    issueKey: c.issueKey,
    flagged: true,
    safeToClose: reviewed,
    verdict: reviewed ? VERDICT_REVIEWED : VERDICT_DO_NOT_CLOSE,
    reason: c.body.models.screen === SCREEN_FAILSAFE_MODEL ? SCREEN_FAILSAFE_REASON : null,
    checkedAt: null,
    quotes: c.body.screenQuotes.map((q) => ({ message: label(q.segmentId), text: q.text })),
    details: Object.fromEntries(DETAIL_KEYS.map((k) => [k, DETAIL_STATE_TEXT[c.body.details[k].state]])) as Record<
      DetailKey,
      string
    >,
    dayZero: c.dayZeroAt ? dayText(c.dayZeroAt, settings.timeZone) : null,
    dueIfSerious: c.dueIfSerious ? dueText(c.dueIfSerious, c.mode, settings.timeZone) : null,
    reviewLink: reviewLink(c.issueKey),
    ...MUST_SAY,
  };
}

function failReasonText(reason: Exclude<LlmFailReason, 'refused' | 'invalid_output'>): string {
  return reason === 'timeout' || reason === 'provider_error' ? NOT_FINISHED_REASON : NOT_CHECKED_REASON;
}

/** dz_audit ids are VARCHAR(36); this one is fixed per request, so a repeat cannot add a row. */
function flaggedAuditId(issueId: string): string {
  return rowId('rovo', issueId, 'flagged');
}

async function run(issueKey: string | null, context: unknown): Promise<string> {
  if (!issueKey || !callerAccountId(context)) return noAccessText(issueKey);
  if (!(await canUserView(issueKey))) return noAccessText(issueKey);

  const loaded = await loadSegments(issueKey);
  const settings = await getSettings();
  const hash = segmentsHash(loaded.segments);
  const existing = await getCase(issueKey);
  const text = (a: ScreenAnswer) => JSON.stringify(a);

  // Same rules as dz.screen: unchanged thread is cached; an open case with a changed thread
  // gets a fresh extract, never a second screen (a re-flag would reset a `valid` case).
  if (existing && existing.segmentsHash === hash) return text(caseAnswer(existing, loaded.segments, settings));
  if (existing && existing.status !== 'not-a-case') {
    await enqueueExtract({ id: existing.id, key: issueKey }, hash);
    return text(caseAnswer(existing, loaded.segments, settings));
  }

  const checkedAt = nowIso();
  if (loaded.segments.length === 0) {
    if (existing) return text(caseAnswer(existing, loaded.segments, settings));
    await setCheckedAt(issueKey, checkedAt);
    return text(clearAnswer(issueKey, checkedAt));
  }

  // Fast tier only: screen() never asks for the smart tier.
  const res = await screen(loaded.segments, settings.products);
  if (!res.ok) return text(failSafeAnswer(issueKey, failReasonText(res.reason)));

  if (!res.flagged) {
    if (existing) return text(caseAnswer(existing, loaded.segments, settings));
    await setCheckedAt(issueKey, checkedAt);
    return text(clearAnswer(issueKey, checkedAt));
  }

  if (existing) {
    // A `not-a-case` request flagged again: the extract decides whether it reopens (rules.ts rule 5).
    await enqueueExtract({ id: existing.id, key: issueKey }, hash);
    return text(caseAnswer(existing, loaded.segments, settings, true));
  }

  // A new flag: the same record dz.screen writes on its `flagged` path.
  const issueId = await issueIdOf(issueKey);
  const flaggedAt = checkedAt;
  const { body, status } = evaluate({ segments: loaded.segments, extract: null, settings, prior: null, flaggedAt });
  body.screenQuotes = res.quotes;
  body.models = { screen: res.model };
  const record: CaseRecord = {
    id: issueId,
    issueKey,
    projectKey: loaded.projectKey,
    summary: loaded.summary,
    mode: settings.mode,
    productType: settings.productType,
    status,
    dayZeroAt: null,
    dueDate: null,
    dueIfSerious: null,
    flaggedAt,
    // Empty until an extract succeeds, so the cached path never skips a missing extract.
    segmentsHash: '',
    body,
    seedTag: loaded.seedTag,
    updatedAt: flaggedAt,
  };
  // Checked again right before the write: a dz.screen job may have recorded it meanwhile.
  const raced = await getCase(issueKey);
  if (raced) return text(caseAnswer(raced, loaded.segments, settings));
  await upsertCase(record);
  await appendAudit({
    id: flaggedAuditId(issueId),
    issueKey,
    at: flaggedAt,
    actor: APP_ACTOR,
    action: 'flagged',
    before: null,
    after: body,
    model: res.model,
    tokens: res.tokens,
  });
  await setCaseProperty(issueKey, { status, due: null });
  await enqueueExtract({ id: issueId, key: issueKey }, hash);
  return text(caseAnswer(record, loaded.segments, settings));
}

/** Forge Rovo action handler. Returns JSON text; the agent formats it. */
export async function screenRequest(payload: unknown, context: unknown): Promise<string> {
  const issueKey = readIssueKey(payload);
  try {
    return await runInRovoAction(() => run(issueKey, context));
  } catch (err) {
    logFailure('screen-request', err);
    return JSON.stringify(failSafeAnswer(issueKey ?? '', NOT_FINISHED_REASON));
  }
}

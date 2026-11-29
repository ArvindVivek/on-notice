/**
 * Resolvers for the issue panel (PanelApi, src/domain/api.ts). No AI here: the model only
 * runs in the jobs. Every method checks that the person can see the request before it
 * reads or writes anything else. Writes go through rules.ts and the store, are audited
 * with the accountId from the invocation context (never the payload), and update the
 * `dayzero` issue property so JQL stays current.
 */
import { randomUUID } from 'node:crypto';
import type { PanelApi, PanelView } from '../domain/api';
import { computeDue } from '../domain/clock';
import { draftFollowUp } from '../domain/followup';
import { DetailAlreadyFound, NoFollowUpLogged, confirmMissing as confirmMissingRule } from '../domain/rules';
import { handoffText } from '../domain/summary';
import type { AuditAction, CaseBody, CaseRecord, DetailKey, NotACaseReason, Segment, Seriousness } from '../domain/types';
import { COSMETIC_ONLY_SERIOUSNESS, DETAIL_KEYS, SERIOUSNESS } from '../domain/types';
import { fetchAllComments, postPublicReply } from '../jira/comments';
import { CHECKED_AT_PROPERTY, setCaseProperty } from '../jira/properties';
import { canUserView, loadSegments } from '../jira/segments';
import { enqueueScreen } from '../jobs/screenJob';
import { jira, jiraOk } from '../platform/jira';
import { getJob, kitUserError } from '../platform/kit';
import { buildResolver, type ResolverDefinitions, type ResolverHandler } from '../platform/resolver';
import { kvs } from '../platform/kvs';
import { nowIso } from '../platform/time';
import { appendAudit } from '../store/audit';
import { getCase, upsertCase } from '../store/cases';
import { getRecheckMark } from '../store/recheck';
import { defaultSettings, getSettings } from '../store/settings';
import { toCaseRows, type ResolverCtx } from './caseRow';
import { kitResolverOptions } from './kitAccess';

export type { ResolverCtx } from './caseRow';

const NO_ACCESS = "You don't have access to that request.";
const NOT_FLAGGED = 'On Notice has not flagged this request yet. Use "Check now" first.';
const NO_ACTOR = 'We could not tell who you are. Reload the page and try again.';

const NOT_A_CASE_REASONS: readonly NotACaseReason[] = ['no-health-effect', 'not-our-product', 'duplicate', 'test-or-spam', 'other'];

/** "Other" needs a real sentence, as the panel dialog asks for (design 1.3). */
const OTHER_NOTE_MIN_CHARS = 10;

/** KVS: the manual check a person started on one request, so the panel can say "checking". */
function checkingKey(issueKey: string): string {
  return `dz:checking:${issueKey}`;
}

// ---------------------------------------------------------------- helpers

async function requireAccess(issueKey: unknown): Promise<string> {
  if (typeof issueKey !== 'string' || issueKey.trim() === '' || !(await canUserView(issueKey))) throw kitUserError(NO_ACCESS);
  return issueKey;
}

function requireActor(ctx: ResolverCtx): string {
  if (!ctx.accountId) throw kitUserError(NO_ACTOR);
  return ctx.accountId;
}

async function needCase(issueKey: string): Promise<CaseRecord> {
  const record = await getCase(issueKey);
  if (!record) throw kitUserError(NOT_FLAGGED);
  return record;
}

function isDetailKey(v: unknown): v is DetailKey {
  return typeof v === 'string' && (DETAIL_KEYS as readonly string[]).includes(v);
}

/** Message order for display and citations: oldest first, ties keep their loaded order. */
function inOrder(segments: Segment[]): Segment[] {
  return [...segments].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
}

/** The rule text does not depend on the date, so an undecided or unstarted clock still gets its sentence. */
function ruleTextFor(record: CaseRecord | null, settings: { mode: CaseRecord['mode']; timeZone: string }, now: string): string {
  try {
    return computeDue({
      mode: record?.mode ?? settings.mode,
      dayZeroAt: record?.dayZeroAt ?? now,
      timeZone: settings.timeZone,
      seriousness: record?.body.seriousness.decided ?? null,
    }).rule;
  } catch (err) {
    console.error('on-notice: could not build the rule text', err);
    return '';
  }
}

/** True while the manual check this person started is still queued or running. */
async function isChecking(issueKey: string): Promise<boolean> {
  const run = await kvs().get<{ jobId: string }>(checkingKey(issueKey));
  if (!run) return false;
  const job = await getJob(run.jobId);
  return job.status === 'queued' || job.status === 'running';
}

/**
 * The last screen found the AI off or at its limit, and the request waits for the hourly
 * recheck (src/triggers/recheck.ts). A provider error, which is also what the Claude Console
 * spend limit returns, reads as the daily limit.
 */
async function limitReason(issueKey: string): Promise<PanelView['limitReason'] | null> {
  const mark = await getRecheckMark(issueKey);
  if (!mark) return null;
  return mark.reason === 'ai_off' ? 'ai-off' : 'daily-limit';
}

async function readCheckedAt(issueKey: string): Promise<string | undefined> {
  const res = await jira({
    as: 'app',
    method: 'GET',
    path: `/rest/api/3/issue/${encodeURIComponent(issueKey)}/properties/${encodeURIComponent(CHECKED_AT_PROPERTY)}`,
  });
  if (res.status < 200 || res.status > 299) return undefined;
  const value = (res.json as { value?: unknown } | null)?.value;
  return typeof value === 'string' ? value : undefined;
}

async function buildView(issueKey: string): Promise<PanelView> {
  const settings = await getSettings();
  const record = await getCase(issueKey);
  const loaded = await loadSegments(issueKey);
  const now = nowIso();
  const segments = inOrder(loaded.segments).map((s, i) => ({
    id: s.id,
    label: `Message ${i + 1}`,
    createdAt: s.createdAt,
    authorRole: s.authorRole,
    text: s.text,
  }));
  const base = {
    mode: record?.mode ?? settings.mode,
    productType: record?.productType ?? settings.productType,
    segments,
    ruleText: ruleTextFor(record, settings, now),
  };
  if (record) {
    const [caseRow] = await toCaseRows([record]);
    return { state: 'case', caseRow, body: record.body, ...base };
  }
  const checkedAt = await readCheckedAt(issueKey);
  if (checkedAt) return { state: 'clear', checkedAt, ...base };
  if (await isChecking(issueKey)) return { state: 'checking', ...base };
  const reason = await limitReason(issueKey);
  if (reason) return { state: 'limit', limitReason: reason, ...base };
  return { state: 'not-checked', ...base };
}

/** The themed error state. The real error goes to the console only. */
async function errorView(): Promise<PanelView> {
  let mode = defaultSettings().mode;
  let productType = defaultSettings().productType;
  try {
    ({ mode, productType } = await getSettings());
  } catch {
    // Settings are unreadable too; the defaults are fine for an error screen.
  }
  return { state: 'error', mode, productType, segments: [], ruleText: '' };
}

/** The view after a write. A failure to rebuild it must not hide that the write happened. */
async function viewAfterWrite(issueKey: string): Promise<PanelView> {
  try {
    return await buildView(issueKey);
  } catch (err) {
    console.error('on-notice: could not rebuild the panel after a change', err);
    return errorView();
  }
}

/** Saves the case, appends the audit row, then refreshes the issue property. */
async function commit(
  record: CaseRecord,
  body: CaseBody,
  action: AuditAction,
  actor: string,
  at: string,
  patch: Partial<CaseRecord> = {},
): Promise<void> {
  const next: CaseRecord = { ...record, ...patch, body, updatedAt: at };
  await upsertCase(next);
  await appendAudit({
    id: randomUUID(),
    issueKey: record.issueKey,
    at,
    actor,
    action,
    before: record.body,
    after: body,
    model: null,
    tokens: null,
  });
  await setCaseProperty(record.issueKey, { status: next.status, due: next.dueDate });
}

function parseDecided(decided: unknown, productType: CaseRecord['productType']): Seriousness[] | 'not-serious' | null {
  if (decided === 'not-serious') return 'not-serious';
  if (!Array.isArray(decided)) throw kitUserError('Pick the seriousness criteria, or choose not serious.');
  const picked = [...new Set(decided)] as unknown[];
  for (const c of picked) {
    if (typeof c !== 'string' || !(SERIOUSNESS as readonly string[]).includes(c)) throw kitUserError('That seriousness choice is not one we know.');
    if ((COSMETIC_ONLY_SERIOUSNESS as readonly string[]).includes(c) && productType !== 'cosmetic') {
      throw kitUserError('Infection and significant disfigurement apply to cosmetics only.');
    }
  }
  // An empty list clears the decision, which puts the case back to "not decided yet".
  return picked.length === 0 ? null : (picked as Seriousness[]);
}

// ---------------------------------------------------------------- handlers

export const panelHandlers: { [K in keyof PanelApi]: (p: Parameters<PanelApi[K]>[0], ctx: ResolverCtx) => ReturnType<PanelApi[K]> } = {
  async getPanel(p) {
    const issueKey = await requireAccess(p?.issueKey);
    try {
      return await buildView(issueKey);
    } catch (err) {
      console.error('on-notice: getPanel failed', err);
      return errorView();
    }
  },

  async checkNow(p, ctx) {
    const issueKey = await requireAccess(p?.issueKey);
    const running = await kvs().get<{ jobId: string }>(checkingKey(issueKey));
    if (running && (await isChecking(issueKey))) return { jobId: running.jobId };
    const issue = (await jiraOk({
      as: 'app',
      method: 'GET',
      path: `/rest/api/3/issue/${encodeURIComponent(issueKey)}?fields=summary`,
    })) as { id: string; key: string };
    // The newest message a trigger would have keyed on, plus a fresh suffix: the trigger's
    // own key would hand back its finished job and a manual check would never run.
    const comments = await fetchAllComments(issue.id);
    const fromPeople = comments.filter((c) => c.author?.accountType !== 'app');
    const last = fromPeople[fromPeople.length - 1];
    const segmentId = `${last ? String(last.id) : 'desc'}:check:${nowIso()}`;
    const { jobId } = await enqueueScreen({ id: String(issue.id), key: issue.key }, segmentId, ctx.accountId || null);
    await kvs().set(checkingKey(issueKey), { jobId, startedAt: nowIso() });
    return { jobId };
  },

  async saveSeriousness(p, ctx) {
    const issueKey = await requireAccess(p?.issueKey);
    const actor = requireActor(ctx);
    const record = await needCase(issueKey);
    const decided = parseDecided(p.decided, record.productType);
    const at = nowIso();
    const { decidedBy: _by, decidedAt: _at, ...rest } = record.body.seriousness;
    const body: CaseBody = {
      ...record.body,
      seriousness: decided === null ? { ...rest, decided: null } : { ...rest, decided, decidedBy: actor, decidedAt: at },
    };
    let patch: Partial<CaseRecord> = {};
    if (record.dayZeroAt) {
      try {
        const due = computeDue({ mode: record.mode, dayZeroAt: record.dayZeroAt, timeZone: (await getSettings()).timeZone, seriousness: decided });
        patch = { dueDate: due.due, dueIfSerious: due.dueIfSerious };
      } catch (err) {
        console.error('on-notice: could not compute the due date', err);
        throw kitUserError('On Notice cannot work out a due date for that day yet, because it falls outside the holiday table.');
      }
    }
    await commit(record, body, 'seriousness-decided', actor, at, patch);
    return viewAfterWrite(issueKey);
  },

  async draftReply(p) {
    const issueKey = await requireAccess(p?.issueKey);
    const record = await needCase(issueKey);
    const product = record.body.details.product;
    // The customer's own words for the product, as they wrote them.
    return draftFollowUp(record.body, product.state === 'found' ? product.quote : null);
  },

  async sendReply(p, ctx) {
    const issueKey = await requireAccess(p?.issueKey);
    const actor = requireActor(ctx);
    const record = await needCase(issueKey);
    const text = typeof p.text === 'string' ? p.text.trim() : '';
    if (text === '') throw kitUserError('Write a reply before sending it.');
    if (!Array.isArray(p.askedFor) || !p.askedFor.every(isDetailKey)) throw kitUserError('That reply names a detail we do not know.');
    const askedFor = [...new Set(p.askedFor)];
    const { commentId } = await postPublicReply(issueKey, text);
    const at = nowIso();
    const body: CaseBody = { ...record.body, followUps: [...record.body.followUps, { at, byAccountId: actor, commentId, askedFor }] };
    await commit(record, body, 'follow-up-sent', actor, at);
    return viewAfterWrite(issueKey);
  },

  async confirmMissing(p, ctx) {
    const issueKey = await requireAccess(p?.issueKey);
    const actor = requireActor(ctx);
    const record = await needCase(issueKey);
    if (!isDetailKey(p.detail)) throw kitUserError('That detail is not one we know.');
    const at = nowIso();
    let body: CaseBody;
    try {
      body = confirmMissingRule(record.body, p.detail, actor, at);
    } catch (err) {
      if (err instanceof NoFollowUpLogged) throw kitUserError('Ask the customer first. The rules require a recorded attempt.');
      if (err instanceof DetailAlreadyFound) throw kitUserError('That detail is already found, so there is nothing to mark as missing.');
      throw err;
    }
    await commit(record, body, 'confirmed-missing', actor, at);
    return viewAfterWrite(issueKey);
  },

  async confirmCase(p, ctx) {
    const issueKey = await requireAccess(p?.issueKey);
    const actor = requireActor(ctx);
    const record = await needCase(issueKey);
    if (record.status === 'confirmed') return viewAfterWrite(issueKey);
    if (record.status === 'not-a-case') throw kitUserError('This request was closed as not a case.');
    if (DETAIL_KEYS.some((k) => record.body.details[k].state === 'not-found-yet')) {
      throw kitUserError('Find each of the four details, or mark it as missing, before you confirm the case.');
    }
    if (record.body.seriousness.decided === null) throw kitUserError('Decide the seriousness before you confirm the case.');
    const at = nowIso();
    const body: CaseBody = { ...record.body, confirmedBy: actor, confirmedAt: at };
    await commit(record, body, 'confirmed', actor, at, { status: 'confirmed' });
    return viewAfterWrite(issueKey);
  },

  async markNotACase(p, ctx) {
    const issueKey = await requireAccess(p?.issueKey);
    const actor = requireActor(ctx);
    const record = await needCase(issueKey);
    if (!NOT_A_CASE_REASONS.includes(p.reason)) throw kitUserError('Choose a reason from the list.');
    const note = typeof p.note === 'string' ? p.note.trim() : '';
    const duplicateOf = typeof p.duplicateOf === 'string' ? p.duplicateOf.trim() : '';
    if (p.reason === 'duplicate' && duplicateOf === '') throw kitUserError('Enter the key of the request this duplicates.');
    if (p.reason === 'other' && note.length < OTHER_NOTE_MIN_CHARS) {
      throw kitUserError(`Write at least ${OTHER_NOTE_MIN_CHARS} characters to say why.`);
    }
    const at = nowIso();
    const body: CaseBody = {
      ...record.body,
      notACase: {
        reason: p.reason,
        ...(note ? { note } : {}),
        ...(p.reason === 'duplicate' ? { duplicateOf } : {}),
        by: actor,
        at,
      },
    };
    await commit(record, body, 'not-a-case', actor, at, { status: 'not-a-case' });
    return viewAfterWrite(issueKey);
  },

  async handoffSummary(p) {
    const issueKey = await requireAccess(p?.issueKey);
    const record = await needCase(issueKey);
    const settings = await getSettings();
    const { segments } = await loadSegments(issueKey);
    return { text: handoffText(record.body, segments, issueKey, ruleTextFor(record, settings, nowIso())) };
  },
};

// ---------------------------------------------------------------- Forge wiring

/** One resolver function per PanelApi method; the function key is the method name. */
export function createPanelResolver(): ResolverDefinitions {
  return buildResolver(panelHandlers as unknown as Record<string, ResolverHandler>, kitResolverOptions);
}

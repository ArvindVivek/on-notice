/** WP9: the Rovo actions `screen-request` and `get-case-evidence` over the fakes. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LIMITS_LINE } from '../../src/brand';
import type { ExtractOutput } from '../../src/domain/types';
import { SCREEN_FAILSAFE_REASON } from '../../src/ai/screen';
import { CASE_PROPERTY, CHECKED_AT_PROPERTY } from '../../src/jira/properties';
import { EXTRACT_JOB } from '../../src/jobs/extractJob';
import { registerJobs } from '../../src/jobs/register';
import {
  COULD_NOT_LOAD_MESSAGE,
  NO_CASE_MESSAGE,
  REPORTER_VIEW_NOTE,
  getCaseEvidence,
} from '../../src/rovo/getCaseEvidence';
import {
  NOT_CHECKED_REASON,
  NOT_FINISHED_REASON,
  VERDICT_CLEAR,
  VERDICT_DO_NOT_CLOSE,
  screenRequest,
} from '../../src/rovo/screenRequest';
import { MUST_SAY_RULE, NO_ACCESS_MESSAGE, daysLeftText, readIssueKey } from '../../src/rovo/shared';
import { setJiraClient } from '../../src/platform/jira';
import { listAudit } from '../../src/store/audit';
import { getCase, upsertCase } from '../../src/store/cases';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { defaultSettings, saveSettings } from '../../src/store/settings';
import { llmFail, llmOk, setupFakes, type Fakes } from '../fakes';

const DESC = 'I bought Restwell Sleep Gummies and someone in my house broke out in hives.';
const AGE = "It's my husband, 64. I don't think the gummies caused it.";
/** A request with no health word: a clear screen on it stays clear (the recall net, src/ai/aliases.ts, does not fire). */
const SHIPPING = 'Where is my order? It was due on Monday.';
const CTX = { principal: { accountId: 'user-1' } };

const SCREEN_KEYS = [
  'issueKey',
  'flagged',
  'safeToClose',
  'verdict',
  'reason',
  'checkedAt',
  'quotes',
  'details',
  'dayZero',
  'dueIfSerious',
  'reviewLink',
  'mustSay',
  'mustSayRule',
];

let f: Fakes;

beforeEach(async () => {
  f = setupFakes({ now: '2026-12-17T15:00:00.000Z' });
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
  await saveSettings({ ...defaultSettings(), projectKey: 'CF' });
  registerJobs();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const NF = { found: false, quote: '', segmentId: '' };

const flaggedScreen = () =>
  llmOk({ possibleSideEffect: true, quotes: [{ segmentId: 'desc', text: 'broke out in hives' }], reason: 'Hives after the gummies.' });
const clearScreen = () => llmOk({ possibleSideEffect: false, quotes: [], reason: 'A shipping question.' });

const llmCalls = () => f.kit.llm.calls.length;
const extractJobs = () => f.kit.jobs.filter((j) => j.type === EXTRACT_JOB);

/** CF-1: hives in the description (Thu, Dec 3), the patient's age in a comment (Fri, Dec 4). */
function addRequest(key = 'CF-1') {
  const issue = f.jira.addIssue({ key, description: DESC, created: '2026-12-03T15:00:00.000Z' });
  const comment = f.jira.addComment(key, { text: AGE, created: '2026-12-04T15:00:00.000Z' });
  return { issue, comment };
}

function fullExtract(commentId: string): ExtractOutput {
  return {
    patient: { found: true, quote: 'my husband, 64', segmentId: commentId },
    reporter: { ...NF },
    product: { found: true, quote: 'Restwell Sleep Gummies', segmentId: 'desc' },
    reactions: [{ term: 'hives', quote: 'broke out in hives', segmentId: 'desc' }],
    seriousnessHints: [],
    reporterView: { present: true, quote: "I don't think the gummies caused it", segmentId: commentId },
    hearsay: false,
    outcomeOnly: false,
  };
}

async function screenJson(payload: unknown, context: unknown = CTX): Promise<Record<string, unknown>> {
  return JSON.parse(await screenRequest(payload, context)) as Record<string, unknown>;
}

async function evidenceJson(payload: unknown, context: unknown = CTX): Promise<Record<string, unknown>> {
  return JSON.parse(await getCaseEvidence(payload, context)) as Record<string, unknown>;
}

/** Flags CF-1 through the action, then runs the queued extract so the case is complete. */
async function flagAndExtract(): Promise<string> {
  const { comment } = addRequest();
  f.kit.llm.on('dz.screen', flaggedScreen);
  f.kit.llm.on('dz.extract', () => llmOk(fullExtract(comment.id)));
  await screenJson({ issueKey: 'CF-1' });
  await f.kit.drain();
  return comment.id;
}

describe('screen-request: permission first', () => {
  it('answers the plain no-access line and reads nothing else', async () => {
    addRequest();
    f.jira.denyView('user-1', 'CF-1');
    const a = await screenJson({ issueKey: 'CF-1' });
    expect(a).toEqual({ issueKey: 'CF-1', message: NO_ACCESS_MESSAGE, mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE });
    expect(f.jira.calls).toHaveLength(1);
    expect(f.jira.calls[0]!.as).toBe('user');
    expect(f.jira.calls[0]!.path).toContain('/rest/api/3/mypermissions');
    expect(llmCalls()).toBe(0);
    expect(await getCase('CF-1')).toBeNull();
  });

  it('gives the same line for a request that does not exist or a key that is not a key', async () => {
    expect((await screenJson({ issueKey: 'CF-999' })).message).toBe(NO_ACCESS_MESSAGE);
    expect((await screenJson({ issueKey: 'not a key' })).message).toBe(NO_ACCESS_MESSAGE);
    expect(llmCalls()).toBe(0);
  });

  it('ignores an accountId in the inputs: the caller comes from the invocation context', async () => {
    addRequest();
    f.kit.llm.on('dz.screen', clearScreen);
    // The real caller (user-1) has no access; naming someone else in the inputs does not help.
    f.jira.denyView('user-1', 'CF-1');
    const denied = await screenJson({ issueKey: 'CF-1', accountId: 'admin-1' });
    expect(denied.message).toBe(NO_ACCESS_MESSAGE);
    expect(llmCalls()).toBe(0);

    // And the other way round: naming a denied account in the inputs does not block the real caller.
    const g = setupFakes({ now: '2026-12-17T15:00:00.000Z' });
    await g.kit.api.runMigrations(DZ_MIGRATIONS);
    await saveSettings({ ...defaultSettings(), projectKey: 'CF' });
    registerJobs();
    g.jira.addIssue({ key: 'CF-1', description: SHIPPING, created: '2026-12-03T15:00:00.000Z' });
    g.jira.denyView('admin-1', 'CF-1');
    g.kit.llm.on('dz.screen', clearScreen);
    const allowed = JSON.parse(await screenRequest({ issueKey: 'CF-1', accountId: 'admin-1' }, CTX)) as Record<string, unknown>;
    expect(allowed.verdict).toBe(VERDICT_CLEAR);
  });

  it('treats a call with no caller in the context as no access', async () => {
    addRequest();
    const a = await screenJson({ issueKey: 'CF-1', accountId: 'user-1' }, {});
    expect(a.message).toBe(NO_ACCESS_MESSAGE);
    expect(f.jira.calls).toHaveLength(0);
  });

  it('reads the key from the issue-page context when the inputs have none', () => {
    expect(readIssueKey({ context: { jira: { issueKey: 'cf-7' } } })).toBe('CF-7');
    expect(readIssueKey({ issueKey: ' SUP-140 ' })).toBe('SUP-140');
    expect(readIssueKey({})).toBeNull();
  });
});

describe('screen-request: fresh flag', () => {
  it('records the case like dz.screen, queues the extract and never runs it', async () => {
    addRequest();
    f.kit.llm.on('dz.screen', flaggedScreen);
    const a = await screenJson({ issueKey: 'CF-1' });

    expect(Object.keys(a)).toEqual(SCREEN_KEYS);
    expect(a).toMatchObject({
      issueKey: 'CF-1',
      flagged: true,
      safeToClose: false,
      verdict: VERDICT_DO_NOT_CLOSE,
      reason: null,
      quotes: [{ message: 'message 1, Thu, Dec 3, 2026', text: 'broke out in hives' }],
      dayZero: null,
      dueIfSerious: null,
      reviewLink: '/browse/CF-1',
      mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE,
    });
    expect(Object.keys(a.details as object)).toEqual(['patient', 'reporter', 'reaction', 'product']);

    // Fast tier only, one call, and no extract call inside the action.
    expect(f.kit.llm.calls.map((c) => [c.job, c.tier])).toEqual([['dz.screen', 'fast']]);
    const c = await getCase('CF-1');
    expect(c?.status).toBe('possible');
    expect(c?.segmentsHash).toBe('');
    expect((await listAudit('CF-1')).map((r) => [r.action, r.actor])).toEqual([['flagged', 'on-notice']]);
    expect(f.jira.issues[0]!.properties[CASE_PROPERTY]).toEqual({ status: 'possible', due: null });
    expect(extractJobs()).toHaveLength(1);
    expect(extractJobs()[0]!.status).toBe('queued');
  });

  it('is idempotent: a second call writes no second case or audit row and makes no AI call', async () => {
    addRequest();
    f.kit.llm.on('dz.screen', flaggedScreen);
    await screenJson({ issueKey: 'CF-1' });
    const again = await screenJson({ issueKey: 'CF-1' });
    expect(again.flagged).toBe(true);
    expect(llmCalls()).toBe(1);
    expect(await listAudit('CF-1')).toHaveLength(1);
    expect(extractJobs()).toHaveLength(1);
  });

  it('a refused screen is flagged with the "a person should look" reason', async () => {
    addRequest();
    f.kit.llm.on('dz.screen', () => llmFail('refused'));
    const a = await screenJson({ issueKey: 'CF-1' });
    expect(a).toMatchObject({ flagged: true, safeToClose: false, reason: SCREEN_FAILSAFE_REASON });
    expect((await getCase('CF-1'))?.status).toBe('possible');
  });
});

describe('screen-request: cached', () => {
  it('returns a case with the same thread hash with no AI call, in under 1 s', async () => {
    await flagAndExtract();
    const before = llmCalls();
    const t0 = Date.now();
    const a = await screenJson({ issueKey: 'CF-1' });
    const ms = Date.now() - t0;

    expect(llmCalls()).toBe(before);
    expect(ms).toBeLessThan(1000);
    expect(a.flagged).toBe(true);
    expect(a.safeToClose).toBe(false);
    expect(a.details).toEqual({ patient: 'found', reporter: 'found', reaction: 'found', product: 'found' });
    expect(a.dayZero).toBe('Fri, Dec 4, 2026');
    expect(a.dueIfSerious).toMatch(/^[A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{4} \(\d+ business days? left\)$/);
    expect(extractJobs()).toHaveLength(1);
  });

  it('a changed thread on an open case queues a new extract and returns the case, with no new screen', async () => {
    await flagAndExtract();
    f.jira.addComment('CF-1', { text: 'It got worse today.', created: '2026-12-16T15:00:00.000Z' });
    const before = llmCalls();
    const a = await screenJson({ issueKey: 'CF-1' });
    expect(llmCalls()).toBe(before);
    expect(a.verdict).toBe(VERDICT_DO_NOT_CLOSE);
    expect(extractJobs()).toHaveLength(2);
    expect(await listAudit('CF-1').then((rows) => rows.filter((r) => r.action === 'flagged'))).toHaveLength(1);
  });
});

describe('screen-request: fresh clear', () => {
  it('says safe to close, writes the checked time and records no case', async () => {
    f.jira.addIssue({ key: 'CF-2', description: 'Where is my order?', created: '2026-12-16T15:00:00.000Z' });
    f.kit.llm.on('dz.screen', clearScreen);
    const a = await screenJson({ issueKey: 'CF-2' });
    expect(Object.keys(a)).toEqual(SCREEN_KEYS);
    expect(a).toMatchObject({
      issueKey: 'CF-2',
      flagged: false,
      safeToClose: true,
      verdict: VERDICT_CLEAR,
      reason: null,
      checkedAt: 'Thu, Dec 17, 2026 3:00 pm UTC',
      quotes: [],
      details: { patient: null, reporter: null, reaction: null, product: null },
      dayZero: null,
      dueIfSerious: null,
      mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE,
    });
    expect(await getCase('CF-2')).toBeNull();
    expect(f.jira.issues[0]!.properties[CHECKED_AT_PROPERTY]).toBeDefined();
    expect(f.kit.jobs).toHaveLength(0);
  });
});

describe('screen-request: fails safe', () => {
  it.each(['timeout', 'provider_error'] as const)('%s answers "not safe to close" and writes nothing', async (reason) => {
    addRequest();
    f.kit.llm.on('dz.screen', () => llmFail(reason));
    const a = await screenJson({ issueKey: 'CF-1' });
    expect(Object.keys(a)).toEqual(SCREEN_KEYS);
    expect(a).toMatchObject({
      flagged: true,
      safeToClose: false,
      verdict: VERDICT_DO_NOT_CLOSE,
      reason: 'On Notice could not finish checking in time. Treat it as not safe to close.',
      mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE,
    });
    expect(a.reason).toBe(NOT_FINISHED_REASON);
    expect(await getCase('CF-1')).toBeNull();
    expect(f.kit.jobs).toHaveLength(0);
    expect(f.jira.issues[0]!.properties[CHECKED_AT_PROPERTY]).toBeUndefined();
  });

  it.each(['cap_reached', 'ai_off'] as const)('%s also answers "not safe to close"', async (reason) => {
    addRequest();
    f.kit.llm.on('dz.screen', () => llmFail(reason));
    const a = await screenJson({ issueKey: 'CF-1' });
    expect(a).toMatchObject({ flagged: true, safeToClose: false, reason: NOT_CHECKED_REASON });
    expect(JSON.stringify(a)).not.toMatch(/"safeToClose":true/);
  });

  it('an unexpected error is logged and answers "not safe to close", never a raw error', async () => {
    addRequest();
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    f.kit.llm.on('dz.screen', () => {
      throw new Error('boom');
    });
    const a = await screenJson({ issueKey: 'CF-1' });
    expect(a).toMatchObject({ issueKey: 'CF-1', flagged: true, safeToClose: false, reason: NOT_FINISHED_REASON, mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE });
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]![0])).toContain('screen-request failed');
  });
});

describe('both handlers run inside runInRovoAction (C7)', () => {
  it('wraps each call exactly once', async () => {
    addRequest();
    f.kit.llm.on('dz.screen', clearScreen);
    const spy = vi.spyOn(f.kit.api, 'runInRovoAction');
    await screenRequest({ issueKey: 'CF-1' }, CTX);
    expect(spy).toHaveBeenCalledTimes(1);
    await getCaseEvidence({ issueKey: 'CF-1' }, CTX);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('does all of its work inside the wrapper: a wrapper that refuses means no reads at all', async () => {
    addRequest();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(f.kit.api, 'runInRovoAction').mockRejectedValue(new Error('time limit'));
    const s = await screenJson({ issueKey: 'CF-1' });
    expect(s).toMatchObject({ flagged: true, safeToClose: false, reason: NOT_FINISHED_REASON });
    const e = await evidenceJson({ issueKey: 'CF-1' });
    expect(e).toEqual({ issueKey: 'CF-1', message: COULD_NOT_LOAD_MESSAGE, mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE });
    expect(f.jira.calls).toHaveLength(0);
    expect(llmCalls()).toBe(0);
  });
});

describe('get-case-evidence', () => {
  it('checks permission first and reads nothing else without access', async () => {
    await flagAndExtract();
    const callsBefore = f.jira.calls.length;
    f.jira.denyView('user-1', 'CF-1');
    const a = await evidenceJson({ issueKey: 'CF-1', accountId: 'admin-1' });
    expect(a).toEqual({ issueKey: 'CF-1', message: NO_ACCESS_MESSAGE, mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE });
    expect(f.jira.calls.length - callsBefore).toBe(1);
  });

  it('says plainly when there is no case', async () => {
    addRequest();
    const a = await evidenceJson({ issueKey: 'CF-1' });
    expect(a).toEqual({ issueKey: 'CF-1', message: NO_CASE_MESSAGE, mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE });
    expect(a.message).toMatch(/^On Notice has no case for this request/);
    expect(llmCalls()).toBe(0);
  });

  it('explains a full case from stored evidence, with no AI call', async () => {
    const commentId = await flagAndExtract();
    // A person decided seriousness and sent a follow-up (written as the panel would).
    const c = (await getCase('CF-1'))!;
    c.body.seriousness.suggested = [{ criterion: 'hospitalization', quote: 'broke out in hives', segmentId: 'desc' }];
    c.body.seriousness.decided = ['hospitalization'];
    c.body.followUps = [{ at: '2026-12-08T15:00:00.000Z', byAccountId: 'user-1', commentId: '99', askedFor: ['patient'] }];
    await upsertCase(c);

    const before = llmCalls();
    const a = await evidenceJson({ issueKey: 'CF-1' });
    expect(llmCalls()).toBe(before);

    expect(a.issueKey).toBe('CF-1');
    expect(a.status).toEqual(expect.any(String));
    const details = a.details as Record<string, { state: string; quote: string | null; message: string | null }>;
    expect(details.patient).toMatchObject({ state: 'found', quote: 'my husband, 64', message: 'message 2, Fri, Dec 4, 2026' });
    expect(details.product).toMatchObject({ state: 'found', quote: 'Restwell Sleep Gummies', message: 'message 1, Thu, Dec 3, 2026' });
    expect(details.reporter!.state).toBe('found');
    expect(a.dayZero).toBe('Fri, Dec 4, 2026');
    expect(a.dayZeroReason).toBe('The last of the four details to arrive (patient) came in message 2, Fri, Dec 4, 2026.');
    expect(a.due).toMatch(/\(\d+ business days? (left|past due)\)$|\(due today\)$/);
    expect(a.dueIfSerious).toEqual(a.due);
    expect(typeof a.rule).toBe('string');
    expect((a.rule as string).length).toBeGreaterThan(0);
    expect(a.reporterView).toEqual({
      quote: "I don't think the gummies caused it",
      message: `message 2, Fri, Dec 4, 2026`,
      note: REPORTER_VIEW_NOTE,
    });
    expect(REPORTER_VIEW_NOTE).toBe('Recorded. It does not change whether this is a case.');
    expect(a.seriousness).toEqual({
      suggested: [{ criterion: 'Hospital stay', quote: 'broke out in hives', message: 'message 1, Thu, Dec 3, 2026' }],
      decided: ['Hospital stay'],
    });
    expect(a.followUps).toEqual([{ sentOn: 'Tue, Dec 8, 2026', askedFor: ['patient'] }]);
    expect(a.reviewLink).toBe('/browse/CF-1');
    expect(a.mustSay).toBe(LIMITS_LINE);
    expect(a.mustSayRule).toBe(MUST_SAY_RULE);
    expect(commentId).toBeTruthy();
    // Copy rules: no "adverse event" and the full limits line.
    expect(JSON.stringify(a)).not.toMatch(/adverse\s+event/i);
  });

  it('an unexpected error is logged and gives the plain "could not load" answer', async () => {
    addRequest();
    f.kit.llm.on('dz.screen', flaggedScreen);
    await screenJson({ issueKey: 'CF-1' });
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    // The permission check still passes, but the thread can no longer be read as the app.
    setJiraClient(async (req) => (req.as === 'app' ? { status: 500, json: null } : f.jira.client(req)));
    const a = await evidenceJson({ issueKey: 'CF-1' });
    expect(a).toEqual({ issueKey: 'CF-1', message: COULD_NOT_LOAD_MESSAGE, mustSay: LIMITS_LINE, mustSayRule: MUST_SAY_RULE });
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]![0])).toContain('get-case-evidence failed');
    expect(JSON.stringify(log.mock.calls)).not.toContain('hives');
  });
});

describe('daysLeftText', () => {
  it('writes counts out in plain words', () => {
    expect(daysLeftText({ n: 5, unit: 'business', pastDue: false })).toBe('5 business days left');
    expect(daysLeftText({ n: 1, unit: 'calendar', pastDue: false })).toBe('1 day left');
    expect(daysLeftText({ n: 0, unit: 'business', pastDue: false })).toBe('due today');
    expect(daysLeftText({ n: -2, unit: 'business', pastDue: true })).toBe('2 business days past due');
  });
});

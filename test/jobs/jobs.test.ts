/** WP8: dz.screen, dz.extract, dz.sweep and both triggers, end to end over the fakes. */
import { beforeEach, describe, expect, it } from 'vitest';
import type { ExtractOutput, Segment } from '../../src/domain/types';
import { EVAL_JOB } from '../../src/jobs/evalJob';
import { EXTRACT_JOB } from '../../src/jobs/extractJob';
import { registerJobs } from '../../src/jobs/register';
import { SCREEN_JOB, enqueueScreen, screenKey, segmentsHash } from '../../src/jobs/screenJob';
import { SWEEP_JOB, enqueueSweep, getSweepRun, sweepFoundKey, sweepKey } from '../../src/jobs/sweepJob';
import { SEED_JOB } from '../../src/jobs/seedJob';
import { CASE_PROPERTY, CHECKED_AT_PROPERTY } from '../../src/jira/properties';
import { listAudit } from '../../src/store/audit';
import { getCase, upsertCase } from '../../src/store/cases';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { getRecheckMark } from '../../src/store/recheck';
import { defaultSettings, saveSettings } from '../../src/store/settings';
import { onComment } from '../../src/triggers/onComment';
import { onIssueCreated } from '../../src/triggers/onIssueCreated';
import { llmFail, llmOk, setupFakes, type Fakes } from '../fakes';
import type { FakeIssue } from '../fakes/jira';

const DESC = 'I bought Restwell Sleep Gummies and someone in my house broke out in hives.';
const AGE = "It's my husband, 64.";
/** A request with no health word: a clear screen on it stays clear (the recall net, src/ai/aliases.ts, does not fire). */
const SHIPPING = 'Where is my order? It was due on Monday.';
/** A reaction with no product named: flaggable by the model, but not by the recall net. */
const NO_PRODUCT = 'Someone in my house broke out in hives last night.';

let f: Fakes;

beforeEach(async () => {
  f = setupFakes({ now: '2026-12-17T15:00:00.000Z' });
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
  await saveSettings({ ...defaultSettings(), projectKey: 'CF' });
  registerJobs();
});

const NF = { found: false, quote: '', segmentId: '' };

function extractOut(over: Partial<ExtractOutput> = {}): ExtractOutput {
  return {
    patient: { ...NF },
    reporter: { ...NF },
    product: { ...NF },
    reactions: [],
    seriousnessHints: [],
    reporterView: { present: false, quote: '', segmentId: '' },
    hearsay: false,
    outcomeOnly: false,
    ...over,
  };
}

/** The T1 request's first answer: everything but the patient, all in the description. */
function extractWithoutPatient(): ExtractOutput {
  return extractOut({
    product: { found: true, quote: 'Restwell Sleep Gummies', segmentId: 'desc' },
    reactions: [{ term: 'hives', quote: 'broke out in hives', segmentId: 'desc' }],
  });
}

const flaggedScreen = () =>
  llmOk({ possibleSideEffect: true, quotes: [{ segmentId: 'desc', text: 'broke out in hives' }], reason: 'Hives after the gummies.' });
const clearScreen = () => llmOk({ possibleSideEffect: false, quotes: [], reason: 'A shipping question.' });

const calls = (job: string) => f.kit.llm.calls.filter((c) => c.job === job).length;
const jobsOf = (type: string) => f.kit.jobs.filter((j) => j.type === type);

function addRequest(key = 'CF-1', description = DESC, labels: string[] = []): FakeIssue {
  return f.jira.addIssue({ key, description, created: '2026-12-03T15:00:00.000Z', labels });
}

function createdEvent(issue: FakeIssue) {
  return { issue: { id: issue.id, key: issue.key, fields: { project: { key: issue.fields.project.key }, labels: [...issue.fields.labels] } } };
}

function commentEvent(issue: FakeIssue, comment: { id: string; author: { accountId: string; accountType: string } }) {
  return { ...createdEvent(issue), comment: { id: comment.id, author: { ...comment.author } } };
}

async function auditActions(issueKey: string): Promise<string[]> {
  return (await listAudit(issueKey)).map((r) => r.action);
}

describe('segmentsHash', () => {
  const seg = (over: Partial<Segment> = {}): Segment => ({ id: 'desc', authorRole: 'customer', createdAt: '2026-12-03T15:00:00.000Z', text: 'a rash', ...over });

  it('is stable, ignores dates (the demo timeline shifts them daily) and changes with content', () => {
    const h = segmentsHash([seg()]);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(segmentsHash([seg()])).toBe(h);
    expect(segmentsHash([seg({ createdAt: '2026-12-04T15:00:00.000Z' })])).toBe(h);
    expect(segmentsHash([seg({ text: 'a rash and hives' })])).not.toBe(h);
    expect(segmentsHash([seg({ authorRole: 'agent' })])).not.toBe(h);
    expect(segmentsHash([seg(), seg({ id: '20000' })])).not.toBe(h);
  });
});

describe('registerJobs', () => {
  it('defines screen, extract, sweep, seed and eval', async () => {
    for (const type of [SCREEN_JOB, EXTRACT_JOB, SWEEP_JOB, SEED_JOB, EVAL_JOB]) {
      await f.kit.api.enqueue(type, {}, `probe:${type}`);
    }
    // A defined type reports its step count; an unknown one has 0.
    expect(f.kit.jobs.map((j) => j.total)).toEqual([3, 3, 2, 2, 3]);
  });
});

describe('dz.screen and dz.extract', () => {
  it('creates a case for a flagged request, with audit rows and the dayzero property', async () => {
    f.kit.llm.on('dz.screen', flaggedScreen);
    f.kit.llm.on('dz.extract', () => llmOk(extractWithoutPatient()));
    const issue = addRequest();
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();

    expect(jobsOf(SCREEN_JOB)[0]!.idemKey).toBe(`screen:${issue.id}:desc`);
    expect(jobsOf(EXTRACT_JOB)[0]!.idemKey).toMatch(new RegExp(`^extract:${issue.id}:[0-9a-f]{64}$`));
    const c = await getCase('CF-1');
    expect(c).not.toBeNull();
    expect(c!.id).toBe(issue.id);
    expect(c!.status).toBe('needs-details');
    expect(c!.body.screenQuotes).toEqual([{ segmentId: 'desc', text: 'broke out in hives' }]);
    expect(c!.body.models).toEqual({ screen: 'claude-haiku-5-5', extract: 'claude-haiku-5-5' });
    expect(c!.body.details.reporter.source).toBe('requester');
    expect(c!.segmentsHash).toMatch(/^[0-9a-f]{64}$/);

    const audit = await listAudit('CF-1');
    expect(audit.map((r) => r.action).sort()).toEqual(['details-updated', 'flagged']);
    const flagged = audit.find((r) => r.action === 'flagged')!;
    expect(flagged.before).toBeNull();
    expect(flagged.actor).toBe('on-notice');
    expect(flagged.tokens).toBe(1100);
    const updated = audit.find((r) => r.action === 'details-updated')!;
    expect(updated.before!.details.product.state).toBe('not-found-yet');
    expect(updated.after!.details.product.state).toBe('found');

    expect(issue.properties[CASE_PROPERTY]).toEqual({ status: 'needs-details', due: null });
    expect(issue.properties[CHECKED_AT_PROPERTY]).toBeUndefined();
  });

  it('makes no AI call when the case exists with an unchanged segments hash', async () => {
    f.kit.llm.on('dz.screen', flaggedScreen);
    f.kit.llm.on('dz.extract', () => llmOk(extractWithoutPatient()));
    const issue = addRequest();
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();
    const before = f.kit.llm.calls.length;
    const auditBefore = (await listAudit('CF-1')).length;

    await enqueueScreen({ id: issue.id, key: issue.key }, 'manual-recheck', 'agent-1');
    await f.kit.drain();

    expect(f.kit.llm.calls.length).toBe(before);
    expect((await listAudit('CF-1')).length).toBe(auditBefore);
    expect(jobsOf(SCREEN_JOB).at(-1)!.status).toBe('done');
    expect((jobsOf(SCREEN_JOB).at(-1)!.state as { outcome: string }).outcome).toBe('unchanged');
    expect(jobsOf(EXTRACT_JOB)).toHaveLength(1);

    // Even a not-a-case request (which a changed thread would screen again) stops early.
    const c = (await getCase('CF-1'))!;
    await upsertCase({ ...c, status: 'not-a-case', body: { ...c.body, notACase: { reason: 'other', by: 'agent-1', at: '2026-12-08T15:00:00.000Z' } } });
    await enqueueScreen({ id: issue.id, key: issue.key }, 'manual-recheck-2', 'agent-1');
    await f.kit.drain();
    expect(f.kit.llm.calls.length).toBe(before);
  });

  it('T1: a new comment with the patient age moves day zero to that comment', async () => {
    f.kit.llm.on('dz.screen', flaggedScreen);
    let answer = extractWithoutPatient();
    f.kit.llm.on('dz.extract', () => llmOk(answer));
    const issue = addRequest();
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();
    expect((await getCase('CF-1'))!.dayZeroAt).toBeNull();

    const comment = f.jira.addComment('CF-1', { text: AGE, created: '2026-12-07T15:00:00.000Z', role: 'customer' });
    answer = extractOut({
      ...extractWithoutPatient(),
      patient: { found: true, quote: 'my husband, 64', segmentId: comment.id },
    });
    await onComment(commentEvent(issue, comment));
    await f.kit.drain();

    expect(jobsOf(SCREEN_JOB).map((j) => j.idemKey)).toEqual([`screen:${issue.id}:desc`, `screen:${issue.id}:${comment.id}`]);
    // An open case goes straight to the extract: no second screen call.
    expect(calls('dz.screen')).toBe(1);
    expect(calls('dz.extract')).toBe(2);
    const c = (await getCase('CF-1'))!;
    expect(c.status).toBe('valid');
    expect(c.dayZeroAt).toBe('2026-12-07T15:00:00.000Z');
    expect(c.body.dayZero).toEqual({ at: '2026-12-07T15:00:00.000Z', segmentId: comment.id });
    // Seriousness not decided yet: no due date, but the serious due date is shown.
    // Mon Dec 7 + 15 business days, skipping Fri Dec 25: Tue Dec 29, 2026.
    expect(c.dueDate).toBeNull();
    expect(c.dueIfSerious).toBe('2026-12-29');
    expect(issue.properties[CASE_PROPERTY]).toEqual({ status: 'valid', due: null });
    expect((await auditActions('CF-1')).sort()).toEqual(['details-updated', 'details-updated', 'flagged']);
  });

  it('turns a refused screen into a flagged case (fail toward flagging)', async () => {
    f.kit.llm.on('dz.screen', () => llmFail('refused'));
    const issue = addRequest();
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();

    const c = (await getCase('CF-1'))!;
    expect(c.status).toBe('possible');
    expect(c.body.screenQuotes).toEqual([]);
    expect(c.body.models.screen).toBe('none');
    expect(await auditActions('CF-1')).toEqual(['flagged']);
    expect(issue.properties[CASE_PROPERTY]).toEqual({ status: 'possible', due: null });
    // The extract ran but the AI was off (no handler): the case stays possible and flagged.
    expect(jobsOf(EXTRACT_JOB)).toHaveLength(1);
    expect(jobsOf(EXTRACT_JOB)[0]!.status).toBe('done');
  });

  it('turns an invalid screen answer into a flagged case', async () => {
    f.kit.llm.on('dz.screen', () => llmFail('invalid_output'));
    addRequest();
    await onIssueCreated(createdEvent(f.jira.issues[0]!));
    await f.kit.drain();
    expect((await getCase('CF-1'))!.status).toBe('possible');
  });

  it('retries a provider_error screen and extract (kit v0.2 says it when its spend lock is busy)', async () => {
    // Live, 40 parallel Sweep screens lost the kit's lock race at 1% of the day's tokens; after the
    // v0.2.2 sync those answers were not retried and six requests waited for the hourly recheck.
    let screens = 0;
    let extracts = 0;
    f.kit.llm.on('dz.screen', () => (++screens === 1 ? llmFail('provider_error') : flaggedScreen()));
    f.kit.llm.on('dz.extract', () => (++extracts === 1 ? llmFail('provider_error') : llmOk(extractWithoutPatient())));
    addRequest();
    await onIssueCreated(createdEvent(f.jira.issues[0]!));
    await f.kit.drain();

    expect([screens, extracts]).toEqual([2, 2]);
    expect((await getCase('CF-1'))!.status).toBe('needs-details');
    expect(await getRecheckMark('CF-1')).toBeNull();
  });

  it('records cap_reached at once: since kit v0.2 it means the day is spent, not a busy lock', async () => {
    let screens = 0;
    f.kit.llm.on('dz.screen', () => (++screens, llmFail('cap_reached')));
    addRequest();
    await onIssueCreated(createdEvent(f.jira.issues[0]!));
    await f.kit.drain();

    expect(screens).toBe(1);
    expect((await getRecheckMark('CF-1'))?.reason).toBe('cap_reached');
  });

  it.each(['cap_reached', 'ai_off', 'provider_error'] as const)('%s leaves the request not checked: no property, no case', async (reason) => {
    f.kit.llm.on('dz.screen', () => llmFail(reason));
    const issue = addRequest();
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();

    expect(jobsOf(SCREEN_JOB)[0]!.status).toBe('done');
    expect(await getCase('CF-1')).toBeNull();
    expect(issue.properties).toEqual({});
    expect(await listAudit('CF-1')).toEqual([]);
    expect(jobsOf(EXTRACT_JOB)).toHaveLength(0);
    // The recheck line: the panel reads it to show its limit state, the hourly recheck works through it.
    expect(await getRecheckMark('CF-1')).toEqual({
      issueId: issue.id,
      issueKey: 'CF-1',
      reason,
      markedAt: '2026-12-17T15:00:00.000Z',
      lastAt: '2026-12-17T15:00:00.000Z',
    });

    // The next comment retries once the AI is back, and the request leaves the line.
    // The extract answers too: an extract the AI could not run would put the request back in the line.
    f.kit.llm.on('dz.screen', flaggedScreen);
    f.kit.llm.on('dz.extract', () => llmOk(extractWithoutPatient()));
    const comment = f.jira.addComment('CF-1', { text: 'Any update?', created: '2026-12-04T15:00:00.000Z', role: 'customer' });
    await onComment(commentEvent(issue, comment));
    await f.kit.drain();
    expect((await getCase('CF-1'))!.status).toBe('needs-details');
    expect(await getRecheckMark('CF-1')).toBeNull();
  });

  it('retries a timed-out screen step instead of giving up', async () => {
    let n = 0;
    f.kit.llm.on('dz.screen', () => (++n === 1 ? llmFail('timeout') : clearScreen()));
    const issue = addRequest('CF-1', SHIPPING);
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();
    expect(n).toBe(2);
    expect(issue.properties[CHECKED_AT_PROPERTY]).toBe('2026-12-17T15:00:00.000Z');
  });

  it('writes dayzero.checkedAt and no case when the screen is clear', async () => {
    f.kit.llm.on('dz.screen', clearScreen);
    const issue = addRequest('CF-1', 'Where is my order?');
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();
    expect(await getCase('CF-1')).toBeNull();
    expect(issue.properties[CHECKED_AT_PROPERTY]).toBe('2026-12-17T15:00:00.000Z');
    expect(issue.properties[CASE_PROPERTY]).toBeUndefined();
    expect(calls('dz.extract')).toBe(0);
  });

  it('reopens a not-a-case request when a newer message brings a reaction, with a reopened audit row', async () => {
    f.kit.llm.on('dz.screen', flaggedScreen);
    f.kit.llm.on('dz.extract', () => llmOk(extractWithoutPatient()));
    const issue = addRequest();
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();
    const c = (await getCase('CF-1'))!;
    await upsertCase({
      ...c,
      status: 'not-a-case',
      body: { ...c.body, notACase: { reason: 'no-health-effect', by: 'agent-1', at: '2026-12-08T15:00:00.000Z' } },
    });

    const comment = f.jira.addComment('CF-1', { text: 'Now I have a rash too.', created: '2026-12-10T15:00:00.000Z', role: 'customer' });
    f.kit.llm.on('dz.extract', () =>
      llmOk(
        extractOut({
          ...extractWithoutPatient(),
          reactions: [{ term: 'rash', quote: 'I have a rash', segmentId: comment.id }],
        }),
      ),
    );
    await onComment(commentEvent(issue, comment));
    await f.kit.drain();

    // A not-a-case request is screened again before the extract runs.
    expect(calls('dz.screen')).toBe(2);
    const after = (await getCase('CF-1'))!;
    expect(after.body.notACase).toBeUndefined();
    expect(after.status).not.toBe('not-a-case');
    const audit = await listAudit('CF-1');
    const reopened = audit.find((r) => r.action === 'reopened')!;
    expect(reopened.before!.notACase?.reason).toBe('no-health-effect');
    expect(reopened.after!.notACase).toBeUndefined();
    expect(issue.properties[CASE_PROPERTY]).toEqual({ status: after.status, due: after.dueDate });
  });

  it('leaves a not-a-case request alone when the new screen is clear', async () => {
    f.kit.llm.on('dz.screen', flaggedScreen);
    f.kit.llm.on('dz.extract', () => llmOk(extractWithoutPatient()));
    // No product named, so the recall net cannot overrule the clear screen below.
    const issue = addRequest('CF-1', NO_PRODUCT);
    await onIssueCreated(createdEvent(issue));
    await f.kit.drain();
    const c = (await getCase('CF-1'))!;
    await upsertCase({ ...c, status: 'not-a-case', body: { ...c.body, notACase: { reason: 'other', by: 'agent-1', at: '2026-12-08T15:00:00.000Z' } } });

    f.kit.llm.on('dz.screen', clearScreen);
    const comment = f.jira.addComment('CF-1', { text: 'Thanks, all good.', created: '2026-12-10T15:00:00.000Z', role: 'customer' });
    await onComment(commentEvent(issue, comment));
    await f.kit.drain();
    expect((await getCase('CF-1'))!.status).toBe('not-a-case');
    expect(calls('dz.extract')).toBe(1);
    expect(issue.properties[CHECKED_AT_PROPERTY]).toBeUndefined();
  });
});

describe('dz.sweep', () => {
  it('uses one key per site per UTC hour', async () => {
    expect(sweepKey('site-test', '2026-12-17T15:59:59.000Z')).toBe('sweep:site-test:2026-12-17-15');
    const a = await enqueueSweep('agent-1');
    const b = await enqueueSweep('agent-1');
    expect(b.jobId).toBe(a.jobId);
    f.setNow('2026-12-17T16:00:00.000Z');
    expect((await enqueueSweep('agent-1')).jobId).not.toBe(a.jobId);
  });

  it('caps at 200 requests and records the child jobs', async () => {
    for (let i = 1; i <= 205; i++) {
      f.jira.addIssue({ key: `CF-${i}`, description: `Request ${i}`, created: `2026-12-01T00:00:${String(i % 60).padStart(2, '0')}.${String(i).padStart(3, '0')}Z` });
    }
    f.jira.addIssue({ key: 'OTHER-1', description: DESC, created: '2026-12-01T00:00:00.000Z' });
    f.kit.llm.on('dz.screen', clearScreen);
    const { jobId } = await enqueueSweep('agent-1');
    await f.kit.drain();

    expect(f.kit.jobs.find((j) => j.id === jobId)!.status).toBe('done');
    // The person who started it owns the sweep (only they see its saved state); its child
    // screens have no owner, as no one watches them one by one.
    expect(f.kit.jobs.find((j) => j.id === jobId)!.owner).toBe('agent-1');
    // kit.getJob hands the saved state to the owner, and the search ran with app permissions:
    // the state holds counts only, never an issue key.
    const state = f.kit.jobs.find((j) => j.id === jobId)!.state;
    expect(state).toEqual({ found: 200, capped: true, queued: 200 });
    expect(JSON.stringify(state)).not.toMatch(/CF-|"id"/);
    expect(await f.kvs.get(sweepFoundKey(jobId))).toBeUndefined();
    expect(jobsOf(SCREEN_JOB).every((j) => j.owner === null)).toBe(true);
    expect(jobsOf(SCREEN_JOB)).toHaveLength(200);
    expect(calls('dz.screen')).toBe(200);
    const run = (await getSweepRun(jobId))!;
    expect(run.screenJobIds).toHaveLength(200);
    expect(run.capped).toBe(true);
    expect(run.issueKeys).not.toContain('OTHER-1');
    const search = f.jira.calls.filter((c) => c.path === '/rest/api/3/search/jql');
    expect(search.map((c) => (c.body as { maxResults: number }).maxResults)).toEqual([100, 100]);
    expect((search[0]!.body as { jql: string }).jql).toBe('project = "CF" AND created >= -30d ORDER BY created ASC');
  });

  it('reuses the trigger keys, so a request already screened is not screened again', async () => {
    f.kit.llm.on('dz.screen', clearScreen);
    const screened = addRequest('CF-1', 'Where is my order?');
    await onIssueCreated(createdEvent(screened));
    const commented = addRequest('CF-2', 'Is this vegan?');
    const c = f.jira.addComment('CF-2', { text: 'Also gluten free?', created: '2026-12-04T15:00:00.000Z', role: 'customer' });
    await onComment(commentEvent(commented, c));
    // The app's own comment after it does not change the key a trigger would use.
    f.jira.addComment('CF-2', { text: 'On Notice note', created: '2026-12-05T15:00:00.000Z', role: 'app' });
    // A sample request: the triggers skip it, and the sweep finds it.
    const sample = addRequest('CF-3', 'Sample text', ['dz-sample']);
    await onIssueCreated(createdEvent(sample));
    await f.kit.drain();
    expect(calls('dz.screen')).toBe(2);

    const { jobId } = await enqueueSweep('agent-1');
    await f.kit.drain();

    expect(calls('dz.screen')).toBe(3);
    expect(jobsOf(SCREEN_JOB).map((j) => j.idemKey).sort()).toEqual(
      [screenKey(screened.id, 'desc'), screenKey(commented.id, c.id), screenKey(sample.id, 'desc')].sort(),
    );
    const run = (await getSweepRun(jobId))!;
    expect(run.capped).toBe(false);
    expect(run.issueKeys).toEqual(['CF-1', 'CF-2', 'CF-3']);
  });

  it('fails with a plain message when no project is chosen', async () => {
    await saveSettings({ ...defaultSettings(), projectKey: null });
    const { jobId } = await enqueueSweep('agent-1');
    await f.kit.drain();
    const job = f.kit.jobs.find((j) => j.id === jobId)!;
    expect(job.status).toBe('failed');
    expect(job.message).toBe('Choose a project in Settings before running a sweep.');
  });
});

describe('triggers', () => {
  it('skip requests outside the chosen project without any Jira call', async () => {
    const issue = f.jira.addIssue({ key: 'OTHER-1', description: DESC, created: '2026-12-03T15:00:00.000Z' });
    await onIssueCreated(createdEvent(issue));
    const comment = f.jira.addComment('OTHER-1', { text: 'Hello', created: '2026-12-04T15:00:00.000Z' });
    await onComment(commentEvent(issue, comment));
    expect(f.kit.jobs).toHaveLength(0);
    expect(f.jira.calls).toHaveLength(0);
  });

  it('skip a foreign project even when the key prefix matches (moved issue)', async () => {
    const issue = addRequest();
    await onIssueCreated({ issue: { id: issue.id, key: 'CF-1', fields: { project: { key: 'OTHER' }, labels: [] } } });
    expect(f.kit.jobs).toHaveLength(0);
  });

  it('skip sample requests from the event labels alone, with no Jira call', async () => {
    const issue = addRequest('CF-1', DESC, ['dz-sample']);
    await onIssueCreated(createdEvent(issue));
    const comment = f.jira.addComment('CF-1', { text: AGE, created: '2026-12-04T15:00:00.000Z', role: 'agent' });
    await onComment(commentEvent(issue, comment));
    expect(f.kit.jobs).toHaveLength(0);
    expect(f.jira.calls).toHaveLength(0);
  });

  it('read only project and labels when the event lacks them', async () => {
    const issue = addRequest('CF-1', DESC, ['dz-sample']);
    const comment = f.jira.addComment('CF-1', { text: AGE, created: '2026-12-04T15:00:00.000Z', role: 'customer' });
    await onComment({ issue: { id: issue.id, key: issue.key }, comment: { id: comment.id, author: { accountId: 'customer-1' } } });
    expect(f.kit.jobs).toHaveLength(0);
    expect(f.jira.calls.map((c) => c.path)).toEqual([`/rest/api/3/issue/${issue.id}?fields=project,labels`]);

    const real = addRequest('CF-2');
    await onIssueCreated({ issue: { id: real.id, key: real.key } });
    expect(f.kit.jobs.map((j) => j.idemKey)).toEqual([`screen:${real.id}:desc`]);
  });

  it('skip comments the app wrote', async () => {
    const issue = addRequest();
    const comment = f.jira.addComment('CF-1', { text: 'Thanks for telling us.', created: '2026-12-04T15:00:00.000Z', role: 'app' });
    await onComment(commentEvent(issue, comment));
    expect(f.kit.jobs).toHaveLength(0);
  });

  it('screen agent comments too, keyed by the comment id', async () => {
    const issue = addRequest();
    const comment = f.jira.addComment('CF-1', { text: 'Customer called, says she got a rash.', created: '2026-12-04T15:00:00.000Z', role: 'agent' });
    await onComment(commentEvent(issue, comment));
    expect(f.kit.jobs.map((j) => [j.type, j.idemKey])).toEqual([[SCREEN_JOB, `screen:${issue.id}:${comment.id}`]]);
    expect(f.kit.jobs[0]!.payload).toEqual({ issueId: issue.id, issueKey: 'CF-1' });
  });

  it('skip everything until a project is chosen', async () => {
    await saveSettings({ ...defaultSettings(), projectKey: null });
    await onIssueCreated(createdEvent(addRequest()));
    expect(f.kit.jobs).toHaveLength(0);
  });

  it('enqueue one screen per event even if the event repeats', async () => {
    const issue = addRequest();
    await onIssueCreated(createdEvent(issue));
    await onIssueCreated(createdEvent(issue));
    expect(f.kit.jobs).toHaveLength(1);
  });
});

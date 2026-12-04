/** WP10: the home resolvers over the fakes. No test here may reach a model. */
import Resolver from '@forge/resolver';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import reference from '../../eval/reference-result.json';
import { SAMPLE_SEED_TAG } from '../../src/config';
import type { HomeApi, Settings } from '../../src/domain/api';
import type { EvalRunRecord } from '../../src/domain/types';
import { DEMO_TIMELINE_PROPERTY } from '../../src/jira/properties';
import { registerJobs } from '../../src/jobs/register';
import { getSweepRun, sweepRunKey } from '../../src/jobs/sweepJob';
import { setJiraClient } from '../../src/platform/jira';
import {
  ADMIN_ONLY_MESSAGE,
  RERUN_ADMIN_ONLY_MESSAGE,
  SWEEP_NO_ACCESS_MESSAGE,
  VISIBILITY_FAILED_MESSAGE,
  createHomeResolver, homeHandlers } from '../../src/resolvers/home';
import { upsertCase } from '../../src/store/cases';
import { insertEvalRun } from '../../src/store/evalRuns';
import { defaultSettings, getSettings, saveSettings } from '../../src/store/settings';
import { llmFail, llmOk } from '../fakes';
import { ACCOUNT, DAY_ZERO, NOW, bodyValid, caseRecord, flagCase, found, setupSite, type Site } from './helpers';

const ctx = { accountId: ACCOUNT };

let s: Site;

beforeEach(async () => {
  s = await setupSite();
  registerJobs();
});

const llmCalls = () => s.f.kit.llm.calls.length;
const jobsOf = (type: string) => s.f.kit.jobs.filter((j) => j.type === type);

describe('listCases', () => {
  it('filters by status and sorts by due date, with computed days left and in review', async () => {
    for (const key of ['CF-2', 'CF-3', 'CF-4']) s.f.jira.addIssue({ key, created: DAY_ZERO });
    await upsertCase(caseRecord({ id: '1', issueKey: 'CF-1', status: 'valid', dayZeroAt: DAY_ZERO, dueDate: '2026-12-24', dueIfSerious: '2026-12-24', body: bodyValid() }));
    await upsertCase(caseRecord({ id: '2', issueKey: 'CF-2', status: 'valid', dayZeroAt: DAY_ZERO, dueDate: '2026-12-16', dueIfSerious: '2026-12-16', body: bodyValid() }));
    await upsertCase(caseRecord({ id: '3', issueKey: 'CF-3', status: 'not-a-case' }));
    await upsertCase(caseRecord({ id: '4', issueKey: 'CF-4', status: 'needs-details' }));

    const open = await homeHandlers.listCases({ filter: 'open' }, ctx);
    expect(open.map((r) => r.issueKey)).toEqual(['CF-2', 'CF-1', 'CF-4']);
    expect(open[0]?.daysLeft).toEqual({ n: -1, unit: 'business', pastDue: true });
    expect(open[1]?.daysLeft).toEqual({ n: 5, unit: 'business', pastDue: false });
    expect(open[2]?.daysLeft).toBeNull();
    expect(open[1]?.daysInReview).toBe(14);
    expect((await homeHandlers.listCases({ filter: 'not-a-case' }, ctx)).map((r) => r.issueKey)).toEqual(['CF-3']);
    expect(await homeHandlers.listCases({ filter: 'all' }, ctx)).toHaveLength(4);
    expect(await homeHandlers.listCases({ filter: 'confirmed' }, ctx)).toEqual([]);
  });

  it('flags the demo timeline only on sample requests that carry the property', async () => {
    s.issue.properties[DEMO_TIMELINE_PROPERTY] = { desc: -10 };
    const sample = caseRecord({ id: '1', issueKey: 'CF-1', seedTag: SAMPLE_SEED_TAG, flaggedAt: NOW, dayZeroAt: DAY_ZERO, body: bodyValid() });
    await upsertCase(sample);
    const other = s.f.jira.addIssue({ key: 'CF-2', created: DAY_ZERO });
    other.properties[DEMO_TIMELINE_PROPERTY] = { desc: -3 };
    // A real request is never shifted, whatever its property says.
    await upsertCase(caseRecord({ id: '2', issueKey: 'CF-2', seedTag: null, flaggedAt: NOW }));

    const rows = await homeHandlers.listCases({ filter: 'all' }, ctx);
    const byKey = Object.fromEntries(rows.map((r) => [r.issueKey, r]));
    expect(byKey['CF-1']?.demoTimeline).toBe(true);
    // Flagged "now", but the shifted story began on Dec 3: 14 days in review, not 0.
    expect(byKey['CF-1']?.daysInReview).toBe(14);
    expect(byKey['CF-2']?.demoTimeline).toBe(false);
    expect(byKey['CF-2']?.daysInReview).toBe(0);
  });
});

describe('startSweep', () => {
  it('refuses with no project', async () => {
    await saveSettings({ ...defaultSettings(), projectKey: null });
    expect(await homeHandlers.startSweep(undefined, ctx)).toEqual({ refused: 'no-project' });
    expect(jobsOf('dz.sweep')).toHaveLength(0);
  });

  it('refuses while running, refuses in the same UTC hour, and runs again in the next hour', async () => {
    const first = await homeHandlers.startSweep(undefined, ctx);
    expect(first).toEqual({ jobId: expect.any(String) });
    expect(await homeHandlers.startSweep(undefined, ctx)).toEqual({ refused: 'running' });

    await s.f.kit.drain();
    expect(await homeHandlers.startSweep(undefined, ctx)).toEqual({ refused: 'hourly-limit' });

    s.f.setNow('2026-12-17T16:00:00.000Z');
    const next = await homeHandlers.startSweep(undefined, ctx);
    expect(next).toEqual({ jobId: expect.any(String) });
    expect(next).not.toEqual(first);
    expect(await s.f.kvs.get('dz:lastSweep')).toMatchObject({ startedAt: '2026-12-17T16:00:00.000Z' });
  });

  it('sweepResult reports checked, cases and the earliest day zero', async () => {
    const started = (await homeHandlers.startSweep(undefined, ctx)) as { jobId: string };
    // No app getJob: progress comes only from kit.getJob, which checks the job's owner.
    expect('getJob' in homeHandlers).toBe(false);

    // Nothing recorded yet for an unknown run.
    expect(await homeHandlers.sweepResult({ jobId: 'job-404' }, ctx)).toEqual({ total: 0, checked: 0, pending: 0, waiting: 0, failed: 0, cases: [] });

    for (const key of ['CF-2', 'CF-3', 'CF-5']) s.f.jira.addIssue({ key, created: DAY_ZERO });
    await s.f.kvs.set(sweepRunKey(started.jobId), { screenJobIds: [], issueKeys: ['CF-1', 'CF-2', 'CF-5'], capped: false, startedAt: NOW });
    await flagCase({ id: '1', issueKey: 'CF-1', status: 'valid', dayZeroAt: '2026-12-08T15:00:00.000Z', body: bodyValid() });
    const earlyBody = bodyValid();
    earlyBody.details.patient.quote = 'my husband, 64';
    await upsertCase(
      caseRecord({
        id: '2',
        issueKey: 'CF-2',
        status: 'valid',
        dayZeroAt: DAY_ZERO,
        body: { ...earlyBody, dayZero: { at: DAY_ZERO, segmentId: 'desc' } },
      }),
    );
    await upsertCase(caseRecord({ id: '3', issueKey: 'CF-3' })); // not part of this sweep
    const r = await homeHandlers.sweepResult({ jobId: started.jobId }, ctx);
    expect(r.checked).toBe(3);
    expect(r.cases.map((c) => c.issueKey).sort()).toEqual(['CF-1', 'CF-2']);
    expect(r.earliest).toEqual({ issueKey: 'CF-2', dayZero: DAY_ZERO, quote: expect.any(String) });
    expect(r.earliest?.quote).not.toBe('');
  });

  it('sweepResult quotes the message that started the clock: what happened, else the detail that arrived with it', async () => {
    const started = (await homeHandlers.startSweep(undefined, ctx)) as { jobId: string };
    await s.f.kvs.set(sweepRunKey(started.jobId), { screenJobIds: [], issueKeys: ['CF-1'], capped: false, startedAt: NOW });
    const quoteOf = async (body: ReturnType<typeof bodyValid>) => {
      await upsertCase(caseRecord({ id: '1', issueKey: 'CF-1', status: 'valid', dayZeroAt: DAY_ZERO, body }));
      return (await homeHandlers.sweepResult({ jobId: started.jobId }, ctx)).earliest?.quote;
    };

    // Everything in the description: the reaction, not the patient's age.
    expect(await quoteOf(bodyValid())).toBe('broke out in hives');

    // The patient arrived in a later message, and that message started the clock.
    const later = bodyValid();
    later.details.patient = found('my husband, 64', '10412', DAY_ZERO);
    later.dayZero = { at: DAY_ZERO, segmentId: '10412' };
    expect(await quoteOf(later)).toBe('my husband, 64');

    // No quote in the clock's message (the reporter is the requester): the first quote found.
    const none = bodyValid();
    none.dayZero = { at: DAY_ZERO, segmentId: '99999' };
    expect(await quoteOf(none)).not.toBe('');
  });
});

/**
 * The sweep job ends once it has queued one check per request. The checks run after it, so
 * the counts come from the kit status of each check, never from the size of the queue.
 */
describe('sweepResult while the checks run', () => {
  const SHIPPING = 'Where is my order? It was due on Monday.';
  const NF = { found: false, quote: '', segmentId: '' };
  const flagged = () => llmOk({ possibleSideEffect: true, quotes: [{ segmentId: 'desc', text: 'broke out in hives' }], reason: 'Hives after the gummies.' });
  const clear = () => llmOk({ possibleSideEffect: false, quotes: [], reason: 'A shipping question.' });
  const extracted = () =>
    llmOk({
      patient: { ...NF },
      reporter: { ...NF },
      product: { found: true, quote: 'Restwell Sleep Gummies', segmentId: 'desc' },
      reactions: [{ term: 'hives', quote: 'broke out in hives', segmentId: 'desc' }],
      seriousnessHints: [],
      reporterView: { present: false, quote: '', segmentId: '' },
      hearsay: false,
      outcomeOnly: false,
    });
  /** CF-1 (helpers DESC) is the request about hives; the system prompt is the same for every request. */
  const aboutHives = (req: { user: string }) => req.user.includes('broke out in hives');
  const screenOf = (issueKey: string) => jobsOf('dz.screen').find((j) => (j.payload as { issueKey: string }).issueKey === issueKey)!;

  /** Starts a sweep and runs only the sweep job: every check is queued and none has run. */
  async function sweepQueued(): Promise<() => ReturnType<typeof homeHandlers.sweepResult>> {
    const started = (await homeHandlers.startSweep(undefined, ctx)) as { jobId: string };
    await s.f.kit.runOnly(started.jobId);
    expect((await s.f.kit.api.getJob(started.jobId)).status).toBe('done');
    return () => homeHandlers.sweepResult({ jobId: started.jobId }, ctx);
  }

  it('counts a request only when its screen, and the extract that screen started, have finished', async () => {
    for (const key of ['CF-2', 'CF-3']) s.f.jira.addIssue({ key, description: SHIPPING, created: DAY_ZERO });
    s.f.kit.llm.on('dz.screen', (req) => (aboutHives(req) ? flagged() : clear()));
    s.f.kit.llm.on('dz.extract', extracted);
    const read = await sweepQueued();
    expect(await read()).toEqual({ total: 3, checked: 0, pending: 3, waiting: 0, failed: 0, cases: [] });

    await s.f.kit.runOnly(screenOf('CF-2').id);
    expect(await read()).toMatchObject({ total: 3, checked: 1, pending: 2 });

    // CF-1 is flagged: its case is listed at once, and it stays pending until its extract ends.
    await s.f.kit.runOnly(screenOf('CF-1').id);
    expect(jobsOf('dz.extract').map((j) => j.status)).toEqual(['queued']);
    const mid = await read();
    expect(mid).toMatchObject({ total: 3, checked: 1, pending: 2 });
    expect(mid.cases.map((c) => c.issueKey)).toEqual(['CF-1']);

    await s.f.kit.drain();
    const end = await read();
    expect(end).toMatchObject({ total: 3, checked: 3, pending: 0, waiting: 0, failed: 0 });
    expect(end.cases.map((c) => c.issueKey)).toEqual(['CF-1']);
  });

  it('counts a request the AI could not read as checked and waiting for the recheck', async () => {
    s.f.jira.addIssue({ key: 'CF-2', description: SHIPPING, created: DAY_ZERO });
    s.f.kit.llm.on('dz.screen', (req) => (aboutHives(req) ? llmFail('cap_reached') : clear()));
    const read = await sweepQueued();
    await s.f.kit.drain();
    expect(await read()).toEqual({ total: 2, checked: 2, pending: 0, waiting: 1, failed: 0, cases: [] });
  });

  it('counts a check that gave up as failed, so the page never waits for it', async () => {
    // A timeout makes the step throw; the kit retries, then fails the job.
    s.f.kit.llm.on('dz.screen', () => llmFail('timeout'));
    const read = await sweepQueued();
    await s.f.kit.drain();
    expect(screenOf('CF-1').status).toBe('failed');
    expect(await read()).toEqual({ total: 1, checked: 1, pending: 0, waiting: 0, failed: 1, cases: [] });
  });

  it('leaves a request the caller cannot browse out of every count, and never reads its jobs', async () => {
    s.f.jira.addIssue({ key: 'CF-2', created: DAY_ZERO });
    s.f.jira.denyView(s.f.jira.actingAccountId, 'CF-2');
    const read = await sweepQueued();
    const getJob = vi.spyOn(s.f.kit.api, 'getJob');
    expect(await read()).toMatchObject({ total: 1, checked: 0, pending: 1, waiting: 0 });

    // The hidden request's check finishing changes nothing the caller sees.
    await s.f.kit.runOnly(screenOf('CF-2').id);
    expect(await read()).toMatchObject({ total: 1, checked: 0, pending: 1, waiting: 0 });

    // No AI answer is set up here, so both requests end up waiting; only the visible one counts.
    await s.f.kit.drain();
    expect(await read()).toMatchObject({ total: 1, checked: 1, pending: 0, waiting: 1 });
    expect(getJob.mock.calls.map(([jobId]) => jobId)).not.toContain(screenOf('CF-2').id);
    expect(getJob.mock.calls.map(([jobId]) => jobId)).toContain(screenOf('CF-1').id);
  });

  it('does not read a finished check again', async () => {
    s.f.jira.addIssue({ key: 'CF-2', description: SHIPPING, created: DAY_ZERO });
    s.f.kit.llm.on('dz.screen', clear);
    const read = await sweepQueued();
    await s.f.kit.runOnly(screenOf('CF-2').id);
    await read();

    const getJob = vi.spyOn(s.f.kit.api, 'getJob');
    expect(await read()).toMatchObject({ total: 2, checked: 1, pending: 1 });
    expect(getJob.mock.calls.map(([jobId]) => jobId)).toEqual([screenOf('CF-1').id]);

    await s.f.kit.drain();
    await read();
    getJob.mockClear();
    expect(await read()).toMatchObject({ total: 2, checked: 2, pending: 0 });
    expect(getJob).not.toHaveBeenCalled();
  });
});

describe('getQuality and rerunEval', () => {
  it('shows the bundled reference at once with no AI call, and no site row yet', async () => {
    const q = await homeHandlers.getQuality(undefined, ctx);
    // Every bundled number, under the product's current name (the frozen file has the first one).
    expect(q.reference).toEqual({ ...reference.reference, label: 'On Notice' });
    expect(q.careful).toEqual(reference.careful);
    expect(q.baseline).toEqual(reference.baseline);
    expect(q.traps).toEqual(reference.traps);
    expect(q.labelsHash).toBe(reference.labelsHash);
    expect(q.promptHash).toBe(reference.promptHash);
    expect(q.site).toBeNull();
    expect(q.canRerun).toBe(true);
    expect(q.jobId).toBeUndefined();
    expect(llmCalls()).toBe(0);
    expect(jobsOf('dz.eval')).toHaveLength(0);
  });

  it('shows the site row, and the site baseline when it is newer', async () => {
    const run = (variant: EvalRunRecord['variant'], startedAt: string): EvalRunRecord => ({
      id: `run-${variant}`,
      siteId: s.f.siteId,
      startedAt,
      variant,
      status: 'done',
      recallNum: 18,
      recallDen: 20,
      flagged: 18,
      falseAlarms: 1,
      trapsHandled: 9,
      trapsTotal: 11,
      trapsWronglyCleared: 2,
      dayZeroCorrect: variant === 'dayzero' ? 15 : null,
      quotesShown: variant === 'dayzero' ? 60 : null,
      quotesInText: variant === 'dayzero' ? 60 : null,
      quotesDropped: variant === 'dayzero' ? 0 : null,
      labelsHash: 'l',
      promptHash: 'p',
      perTicket: [{}, {}, {}],
    });
    await insertEvalRun(run('dayzero', '2026-12-17T14:00:00.000Z'));
    await insertEvalRun(run('baseline', '2026-12-17T14:00:00.000Z'));
    const q = await homeHandlers.getQuality(undefined, ctx);
    expect(q.site).toMatchObject({ label: 'On Notice', found: [18, 20], dayZeroRight: [15, 20], ticketsChecked: 3, falseAlarms: 1 });
    expect(q.baseline).toMatchObject({ label: 'Plain prompt', ranAt: '2026-12-17T14:00:00.000Z', found: [18, 20] });
    // The reference rows stay the bundled ones. The frozen file still carries the product's
    // first name as the row label; the resolver sends the current one.
    expect(reference.reference.label).toBe('Day Zero');
    expect(q.reference).toEqual({ ...reference.reference, label: 'On Notice' });
    expect(llmCalls()).toBe(0);
  });

  it('rerunEval refuses with no project and when today is used up, and is the only way dz.eval starts', async () => {
    await saveSettings({ ...defaultSettings(), projectKey: null });
    expect(await homeHandlers.rerunEval(undefined, ctx)).toEqual({ refused: 'no-project' });
    await saveSettings({ ...defaultSettings(), projectKey: 'CF' });

    // One run a day (the kit's v0.1.0 default, EVAL_RUNS_PER_DAY): after the first, today is used up.
    s.f.kit.evalRuns.push({ setId: 'golden', n: 100, metrics: {}, labelsHash: 'l', promptHash: 'p', ranAt: NOW, meta: {} });
    expect(await homeHandlers.rerunEval(undefined, ctx)).toEqual({ refused: 'already-today' });
    expect((await homeHandlers.getQuality(undefined, ctx)).canRerun).toBe(false);
    expect(jobsOf('dz.eval')).toHaveLength(0);
  });

  it('rerunEval starts the job, remembers it, and getQuality follows it until it finishes', async () => {
    const r = (await homeHandlers.rerunEval(undefined, ctx)) as { jobId: string };
    expect(r.jobId).toEqual(expect.any(String));
    expect(jobsOf('dz.eval').map((j) => j.id)).toEqual([r.jobId]);
    expect(await s.f.kvs.get('dz:evalRerun')).toMatchObject({ jobId: r.jobId, startedAt: NOW });
    expect((await homeHandlers.getQuality(undefined, ctx)).jobId).toBe(r.jobId);

    // Mark the job finished (the real run needs the AI, which this test never calls).
    s.f.kit.jobs.find((j) => j.id === r.jobId)!.status = 'done';
    expect((await homeHandlers.getQuality(undefined, ctx)).jobId).toBeUndefined();
  });
});

describe('settings', () => {
  it('round-trips, trims, and refuses values it does not know', async () => {
    const before = await homeHandlers.getSettings(undefined, ctx);
    expect(before).toMatchObject({ projectKey: 'CF', mode: 'us-consumer', sampleCount: 0 });

    const saved = await homeHandlers.saveSettings(
      {
        projectKey: ' SUP ',
        mode: 'eu-medicine',
        productType: 'cosmetic',
        timeZone: 'Europe/Berlin',
        products: [{ name: '  Restwell  ', nicknames: [' gummies ', ''] }],
        sampleDates: 'shifted',
      },
      ctx,
    );
    expect(saved).toEqual({
      projectKey: 'SUP',
      mode: 'eu-medicine',
      productType: 'cosmetic',
      timeZone: 'Europe/Berlin',
      products: [{ name: 'Restwell', nicknames: ['gummies'] }],
      sampleDates: 'shifted',
    });
    expect(await getSettings()).toEqual(saved);
    expect(await homeHandlers.getSettings(undefined, ctx)).toEqual({ ...saved, sampleCount: 0, canEdit: true });

    const bad = (over: Partial<Settings>) => homeHandlers.saveSettings({ ...saved, ...over }, ctx);
    await expect(bad({ mode: 'mars' as never })).rejects.toThrow('mode');
    await expect(bad({ productType: 'toy' as never })).rejects.toThrow('product type');
    await expect(bad({ timeZone: 'Nowhere/Land' })).rejects.toThrow('not a time zone');
    await expect(bad({ products: [{ name: '   ', nicknames: [] }] })).rejects.toThrow('needs a name');
    expect(await getSettings()).toEqual(saved);
  });

  it('turns an empty project key into no project', async () => {
    const saved = await homeHandlers.saveSettings({ ...defaultSettings(), projectKey: '  ' }, ctx);
    expect(saved.projectKey).toBeNull();
  });

  it('lists the projects the app can see', async () => {
    expect(await homeHandlers.listProjects(undefined, ctx)).toEqual([{ key: 'CF', name: 'CF support' }]);
  });
});

describe('sample data', () => {
  function bindRequestTypes(): void {
    setJiraClient(async (req) => {
      if (req.path.startsWith('/rest/servicedeskapi/servicedesk/')) {
        return { status: 200, json: { values: [{ id: '10', name: 'Get help' }] } };
      }
      return s.f.jira.client(req);
    });
  }

  it('refuses to add sample data with no project', async () => {
    await saveSettings({ ...defaultSettings(), projectKey: null });
    await expect(homeHandlers.addSampleData(undefined, ctx)).rejects.toThrow('Choose a project');
    expect(jobsOf('dz.seed')).toHaveLength(0);
  });

  it('adds the sample set, counts its requests, and removes requests and cases with the counts', async () => {
    bindRequestTypes();
    const { jobId } = await homeHandlers.addSampleData(undefined, ctx);
    expect(jobsOf('dz.seed').map((j) => j.id)).toEqual([jobId]);
    expect(jobsOf('dz.seed')[0]?.payload).toEqual({ demoTimeline: true });
    await s.f.kit.drain();
    expect(jobsOf('dz.eval')).toHaveLength(0);
    expect(jobsOf('dz.screen')).toHaveLength(0);

    // Settings counts the seeded requests, not flagged cases: 40 right after the add, with no
    // case rows yet (live, the old case count said "No sample data" next to "Sample data added").
    const sampleKeys = s.f.jira.issues.filter((i) => i.fields.labels.length > 0).map((i) => i.key);
    expect(sampleKeys).toHaveLength(40);
    expect((await homeHandlers.getSettings(undefined, ctx)).sampleCount).toBe(40);

    // A Sweep then flags a few of them; the count stays 40 (live it said "6 sample requests").
    await upsertCase(caseRecord({ id: '501', issueKey: sampleKeys[0]!, seedTag: SAMPLE_SEED_TAG }));
    await upsertCase(caseRecord({ id: '502', issueKey: sampleKeys[1]!, seedTag: SAMPLE_SEED_TAG }));
    await upsertCase(caseRecord({ id: '503', issueKey: 'CF-1', seedTag: null }));
    expect((await homeHandlers.getSettings(undefined, ctx)).sampleCount).toBe(40);

    const seeded = (await s.f.sql.execute('SELECT external_key FROM kit_seed_object')).rows.length;
    const out = await homeHandlers.removeSampleData(undefined, ctx);
    expect(out).toEqual({ removed: seeded, cases: 2 });
    expect(out.removed).toBeGreaterThanOrEqual(40);
    expect((await homeHandlers.getSettings(undefined, ctx)).sampleCount).toBe(0);
    expect((await homeHandlers.listCases({ filter: 'all' }, ctx)).map((r) => r.issueKey)).toEqual(['CF-1']);
  });

  it('uses real dates when Settings say so', async () => {
    bindRequestTypes();
    await saveSettings({ ...defaultSettings(), projectKey: 'CF', sampleDates: 'real' });
    await homeHandlers.addSampleData(undefined, ctx);
    expect(jobsOf('dz.seed')[0]?.payload).toEqual({ demoTimeline: false });
  });
});

describe('visibility: only requests the person can browse', () => {
  const user = () => s.f.jira.actingAccountId;

  async function twoCases(): Promise<void> {
    s.f.jira.addIssue({ key: 'CF-2', created: DAY_ZERO });
    await flagCase({ id: '1', issueKey: 'CF-1', status: 'valid', dayZeroAt: '2026-12-08T15:00:00.000Z', body: bodyValid() });
    // CF-2 has the earlier day zero, so it would be the "earliest" entry if it leaked.
    const hiddenBody = bodyValid();
    hiddenBody.details.patient.quote = 'HIDDEN-QUOTE';
    hiddenBody.dayZero = { at: DAY_ZERO, segmentId: 'desc' };
    await upsertCase(caseRecord({ id: '2', issueKey: 'CF-2', summary: 'HIDDEN-SUMMARY', status: 'valid', dayZeroAt: DAY_ZERO, body: hiddenBody }));
  }

  it('never returns a hidden request from listCases or sweepResult, in rows, counts, earliest or quotes', async () => {
    await twoCases();
    s.f.jira.denyView(user(), 'CF-2');
    for (const filter of ['open', 'confirmed', 'not-a-case', 'all'] as const) {
      const rows = await homeHandlers.listCases({ filter }, ctx);
      expect(rows.map((r) => r.issueKey)).not.toContain('CF-2');
      expect(JSON.stringify(rows)).not.toContain('HIDDEN');
    }
    expect((await homeHandlers.listCases({ filter: 'all' }, ctx)).map((r) => r.issueKey)).toEqual(['CF-1']);

    const started = (await homeHandlers.startSweep(undefined, ctx)) as { jobId: string };
    await s.f.kvs.set(sweepRunKey(started.jobId), { screenJobIds: [], issueKeys: ['CF-1', 'CF-2'], capped: false, startedAt: NOW });
    const r = await homeHandlers.sweepResult({ jobId: started.jobId }, ctx);
    expect(r.checked).toBe(1);
    expect(r.cases.map((c) => c.issueKey)).toEqual(['CF-1']);
    expect(r.earliest?.issueKey).toBe('CF-1');
    expect(JSON.stringify(r)).not.toContain('HIDDEN');
    expect(JSON.stringify(r)).not.toContain('CF-2');

    // The check runs as the user, never as the app.
    const checks = s.f.jira.calls.filter((c) => c.path === '/rest/api/3/issue/bulkfetch');
    expect(checks.length).toBeGreaterThan(0);
    expect(checks.every((c) => c.as === 'user')).toBe(true);
  });

  it('fails closed: a check error returns no rows, a plain KitUserError, and a console-only log', async () => {
    await twoCases();
    const started = (await homeHandlers.startSweep(undefined, ctx)) as { jobId: string };
    await s.f.kvs.set(sweepRunKey(started.jobId), { screenJobIds: [], issueKeys: ['CF-1', 'CF-2'], capped: false, startedAt: NOW });
    s.f.jira.failBulkFetchWith = 503;
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const list = homeHandlers.listCases({ filter: 'all' }, ctx);
    await expect(list).rejects.toMatchObject({ name: 'KitUserError', message: VISIBILITY_FAILED_MESSAGE });
    const sweep = homeHandlers.sweepResult({ jobId: started.jobId }, ctx);
    await expect(sweep).rejects.toMatchObject({ name: 'KitUserError', message: VISIBILITY_FAILED_MESSAGE });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('checks in batches of at most 100 keys', async () => {
    for (let n = 2; n <= 150; n++) {
      s.f.jira.addIssue({ key: `CF-${n}`, created: DAY_ZERO });
      await upsertCase(caseRecord({ id: String(n), issueKey: `CF-${n}` }));
    }
    s.f.jira.denyView(user(), 'CF-150');
    const rows = await homeHandlers.listCases({ filter: 'all' }, ctx);
    expect(rows).toHaveLength(148);
    expect(rows.map((r) => r.issueKey)).not.toContain('CF-150');
    const batches = s.f.jira.calls.filter((c) => c.path === '/rest/api/3/issue/bulkfetch');
    expect(batches.map((c) => (c.body as { issueIdsOrKeys: string[] }).issueIdsOrKeys.length)).toEqual([100, 49]);
  });
});

describe('admin: settings and sample data', () => {
  const ADMIN_ONLY = { name: 'KitUserError', message: ADMIN_ONLY_MESSAGE };
  const nonAdmin = () => s.f.jira.siteAdmins.clear();

  it('refuses a person who is neither a Jira admin nor a project admin, and changes nothing', async () => {
    nonAdmin();
    const before = await getSettings();
    await expect(homeHandlers.saveSettings({ ...before, mode: 'eu-medicine' }, ctx)).rejects.toMatchObject(ADMIN_ONLY);
    await expect(homeHandlers.addSampleData(undefined, ctx)).rejects.toMatchObject(ADMIN_ONLY);
    await expect(homeHandlers.removeSampleData(undefined, ctx)).rejects.toMatchObject(ADMIN_ONLY);
    expect(await getSettings()).toEqual(before);
    expect(jobsOf('dz.seed')).toHaveLength(0);
    expect((await homeHandlers.getSettings(undefined, ctx)).canEdit).toBe(false);
    // The admin check comes before validation, so bad input gets the same answer.
    await expect(homeHandlers.saveSettings({ ...before, mode: 'mars' as never }, ctx)).rejects.toMatchObject(ADMIN_ONLY);
  });

  it('lets a Jira admin save', async () => {
    const before = await getSettings();
    expect((await homeHandlers.getSettings(undefined, ctx)).canEdit).toBe(true);
    expect(await homeHandlers.saveSettings({ ...before, mode: 'eu-medicine' }, ctx)).toMatchObject({ mode: 'eu-medicine' });
    const checks = s.f.jira.calls.filter((c) => c.path.startsWith('/rest/api/3/mypermissions'));
    expect(checks.every((c) => c.as === 'user')).toBe(true);
  });

  it('lets a project admin on the configured project save, but not move On Notice to a project they do not run', async () => {
    nonAdmin();
    s.f.jira.projectAdmins.add(`${s.f.jira.actingAccountId}|CF`);
    const before = await getSettings();
    expect((await homeHandlers.getSettings(undefined, ctx)).canEdit).toBe(true);
    expect(await homeHandlers.saveSettings({ ...before, mode: 'eu-medicine' }, ctx)).toMatchObject({ projectKey: 'CF', mode: 'eu-medicine' });
    await expect(homeHandlers.saveSettings({ ...before, projectKey: 'SUP' }, ctx)).rejects.toMatchObject(ADMIN_ONLY);
    expect((await getSettings()).projectKey).toBe('CF');
  });

  it('allows only a Jira admin when no project is configured yet', async () => {
    nonAdmin();
    s.f.jira.projectAdmins.add(`${s.f.jira.actingAccountId}|CF`);
    await saveSettings({ ...defaultSettings(), projectKey: null });
    await expect(homeHandlers.saveSettings({ ...defaultSettings(), projectKey: 'CF' }, ctx)).rejects.toMatchObject(ADMIN_ONLY);
  });

  it('makes the quality re-run admin only, and reports isAdmin in getQuality', async () => {
    nonAdmin();
    expect((await homeHandlers.getQuality(undefined, ctx)).isAdmin).toBe(false);
    await expect(homeHandlers.rerunEval(undefined, ctx)).rejects.toMatchObject({ name: 'KitUserError', message: RERUN_ADMIN_ONLY_MESSAGE });
    expect(jobsOf('dz.eval')).toHaveLength(0);

    s.f.jira.siteAdmins.add(s.f.jira.actingAccountId);
    expect((await homeHandlers.getQuality(undefined, ctx)).isAdmin).toBe(true);
    expect(await homeHandlers.rerunEval(undefined, ctx)).toEqual({ jobId: expect.any(String) });
    expect(jobsOf('dz.eval')).toHaveLength(1);
  });

  it('keeps the sweep open to a non-admin who can browse the project, and refuses one who cannot', async () => {
    nonAdmin();
    s.f.jira.projectBrowseDenied.add(`${s.f.jira.actingAccountId}|CF`);
    await expect(homeHandlers.startSweep(undefined, ctx)).rejects.toMatchObject({ name: 'KitUserError', message: SWEEP_NO_ACCESS_MESSAGE });
    expect(jobsOf('dz.sweep')).toHaveLength(0);

    s.f.jira.projectBrowseDenied.clear();
    expect(await homeHandlers.startSweep(undefined, ctx)).toEqual({ jobId: expect.any(String) });
  });

  it('fails closed when the permission check errors', async () => {
    setJiraClient(async (req) => (req.path.startsWith('/rest/api/3/mypermissions') ? Promise.reject(new Error('network')) : s.f.jira.client(req)));
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(homeHandlers.saveSettings(await getSettings(), ctx)).rejects.toMatchObject(ADMIN_ONLY);
    expect((await homeHandlers.getSettings(undefined, ctx)).canEdit).toBe(false);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe('createHomeResolver', () => {
  const invokeAs = (definitions: ReturnType<typeof createHomeResolver>, functionKey: string, payload: unknown, accountId: string) =>
    definitions({ call: { functionKey, payload }, context: {} } as never, { principal: { accountId } }) as Promise<unknown>;

  it('lets an On Notice admin turn AI off and on through kit.setAiEnabled, and refuses anyone else', async () => {
    const definitions = createHomeResolver();
    // A project admin on the configured project, not a Jira admin: the same rule as Settings.
    s.f.jira.siteAdmins.clear();
    s.f.jira.projectAdmins.add(`${s.f.jira.actingAccountId}|CF`);
    expect(await invokeAs(definitions, 'kit.setAiEnabled', { enabled: false }, ACCOUNT)).toEqual({ ok: true, aiOn: false });
    expect(s.f.kit.limitsInfo.aiOn).toBe(false);
    expect(await invokeAs(definitions, 'kit.setAiEnabled', { enabled: true }, ACCOUNT)).toEqual({ ok: true, aiOn: true });

    s.f.jira.projectAdmins.clear();
    expect(await invokeAs(definitions, 'kit.setAiEnabled', { enabled: false }, ACCOUNT)).toEqual({ ok: false });
    expect(s.f.kit.limitsInfo.aiOn).toBe(true);
  });

  it('shows a quality run in full to any admin, and a Sweep only to the person who started it', async () => {
    const definitions = createHomeResolver();
    const evalRun = (await homeHandlers.rerunEval(undefined, { accountId: 'admin-a' })) as { jobId: string };
    const sweep = (await homeHandlers.startSweep(undefined, { accountId: 'agent-a' })) as { jobId: string };
    await s.f.kit.drain();
    expect(s.f.kit.jobs.find((j) => j.id === evalRun.jobId)!.owner).toBe('admin-a');
    expect(s.f.kit.jobs.find((j) => j.id === sweep.jobId)!.owner).toBe('agent-a');

    const asOther = (jobId: string) => invokeAs(definitions, 'kit.getJob', { jobId }, 'someone-else') as Promise<{ message: string }>;
    // The acting Jira user is a site admin here (setupSite), so the eval run's own words show.
    expect((await asOther(evalRun.jobId)).message).not.toBe('Working on it.');
    expect((await asOther(sweep.jobId)).message).toBe('Working on it.');
    expect((await invokeAs(definitions, 'kit.getJob', { jobId: sweep.jobId }, 'agent-a')) as { message: string }).not.toMatchObject({
      message: 'Working on it.',
    });

    // Not an admin: the eval run is status words only too.
    s.f.jira.siteAdmins.clear();
    expect((await asOther(evalRun.jobId)).message).toBe('Working on it.');
  });

  it('never shows a request the Sweep starter cannot browse, through kit.getJob or sweepResult', async () => {
    const definitions = createHomeResolver();
    s.f.jira.addIssue({ key: 'CF-2', created: DAY_ZERO });
    s.f.jira.denyView(s.f.jira.actingAccountId, 'CF-2');
    const started = (await homeHandlers.startSweep(undefined, ctx)) as { jobId: string };
    await s.f.kit.drain();
    // The search ran with app permissions and found both; the starter owns the job.
    expect((await getSweepRun(started.jobId))?.issueKeys).toEqual(['CF-1', 'CF-2']);
    const asOwner = (await invokeAs(definitions, 'kit.getJob', { jobId: started.jobId }, ACCOUNT)) as { status: string; state?: unknown };
    expect(asOwner.status).toBe('done');
    expect(asOwner.state).toEqual({ found: 2, capped: false, queued: 2 });
    expect(JSON.stringify(asOwner)).not.toContain('CF-');
    const result = await invokeAs(definitions, 'sweepResult', { jobId: started.jobId }, ACCOUNT);
    expect(result).toMatchObject({ checked: 1 });
    expect(JSON.stringify(result)).not.toContain('CF-2');
  });

  it('defines every HomeApi key and the kit keys, and no kit.getAiEnabled', async () => {
    const keys: string[] = [];
    const proto = Resolver.prototype as unknown as { define: (k: string, cb: unknown) => unknown };
    const original = proto.define;
    vi.spyOn(proto, 'define').mockImplementation(function (this: unknown, k: string, cb: unknown) {
      keys.push(k);
      return original.call(this, k, cb);
    });
    const definitions = createHomeResolver();
    const api: (keyof HomeApi)[] = [
      'listCases',
      'startSweep',
      'sweepResult',
      'getQuality',
      'rerunEval',
      'getSettings',
      'saveSettings',
      'listProjects',
      'addSampleData',
      'removeSampleData',
    ];
    for (const k of api) expect(keys).toContain(k);
    for (const k of ['kit.getJob', 'kit.limits', 'kit.setAiEnabled']) expect(keys).toContain(k);
    expect(keys).not.toContain('kit.getAiEnabled');

    // Through the real Forge wrapper, with no payload for a no-argument method.
    const out = (await definitions({ call: { functionKey: 'getSettings' }, context: {} } as never, { principal: { accountId: ACCOUNT } })) as {
      projectKey: string;
    };
    expect(out.projectKey).toBe('CF');
  });
});

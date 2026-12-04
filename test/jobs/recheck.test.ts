/**
 * The hourly recheck (src/triggers/recheck.ts), end to end over the fakes: requests the AI
 * could not check wait in dz_recheck, and the trigger screens them oldest first, stops at
 * the cap, and each finished screen takes its request out of the line.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RECHECK_MAX_PER_RUN, RECHECK_RESERVE_TOKENS, RECHECK_TOKENS_PER_REQUEST } from '../../src/config';
import { EXTRACT_JOB } from '../../src/jobs/extractJob';
import { registerJobs } from '../../src/jobs/register';
import { SCREEN_JOB, enqueueScreen } from '../../src/jobs/screenJob';
import { panelHandlers } from '../../src/resolvers/panel';
import { getCase } from '../../src/store/cases';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { clearRecheckMark, getRecheckMark, oldestRecheckMarks } from '../../src/store/recheck';
import { defaultSettings, saveSettings } from '../../src/store/settings';
import { recheckTrigger, runRecheck } from '../../src/triggers/recheck';
import { KIT_SEED_OBJECT_DDL, llmFail, llmOk, setupFakes, type Fakes } from '../fakes';

const RASH = 'I bought Restwell Sleep Gummies and someone in my house broke out in hives.';
const SHIPPING = 'Where is my order? It was due on Monday.';
const flaggedScreen = () =>
  llmOk({ possibleSideEffect: true, quotes: [{ segmentId: 'desc', text: 'broke out in hives' }], reason: 'Hives after the gummies.' });
const clearScreen = () => llmOk({ possibleSideEffect: false, quotes: [], reason: 'A shipping question.' });

let f: Fakes;

beforeEach(async () => {
  f = setupFakes({ now: '2026-12-17T15:00:00.000Z' });
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
  await saveSettings({ ...defaultSettings(), projectKey: 'CF' });
  await f.sql.execute(KIT_SEED_OBJECT_DDL);
  registerJobs();
});

const screensOf = (key: string) => f.kit.jobs.filter((j) => j.type === SCREEN_JOB && (j.payload as { issueKey: string }).issueKey === key);

/** Adds a request and screens it once while the AI is at its cap, at the given time. */
async function capped(key: string, at: string, description = SHIPPING): Promise<{ id: string; key: string }> {
  const issue = f.jira.addIssue({ key, description, created: '2026-12-03T15:00:00.000Z' });
  f.setNow(at);
  f.kit.llm.on(SCREEN_JOB, () => llmFail('cap_reached'));
  await enqueueScreen({ id: issue.id, key }, 'desc', null);
  await f.kit.drain();
  return { id: issue.id, key };
}

describe('the recheck line', () => {
  it('keeps a request in its first place when a later check fails again', async () => {
    const one = await capped('CF-1', '2026-12-17T10:00:00.000Z');
    await capped('CF-2', '2026-12-17T11:00:00.000Z');
    f.setNow('2026-12-17T12:00:00.000Z');
    await enqueueScreen(one, 'again', null);
    await f.kit.drain();
    expect(await getRecheckMark('CF-1')).toMatchObject({ markedAt: '2026-12-17T10:00:00.000Z', lastAt: '2026-12-17T12:00:00.000Z' });
    expect((await oldestRecheckMarks(10)).map((m) => m.issueKey)).toEqual(['CF-1', 'CF-2']);
  });

  it('writes the limit as a number, since Forge SQL refuses LIMIT ?', async () => {
    await capped('CF-1', '2026-12-17T10:00:00.000Z');
    await capped('CF-2', '2026-12-17T11:00:00.000Z');
    expect((await oldestRecheckMarks(1)).map((m) => m.issueKey)).toEqual(['CF-1']);
    const read = f.sql.log.filter((l) => l.statement.includes('FROM dz_recheck ORDER BY'));
    expect(read.at(-1)!.statement).toMatch(/ LIMIT 1$/);
    await expect(f.sql.execute('SELECT * FROM dz_recheck ORDER BY marked_at ASC LIMIT ?', [1])).rejects.toThrow(/LIMIT/);
  });
});

describe('runRecheck', () => {
  it('does nothing while AI is off', async () => {
    await capped('CF-1', '2026-12-17T10:00:00.000Z');
    f.kit.limitsInfo.aiOn = false;
    const jobs = f.kit.jobs.length;
    expect(await runRecheck()).toEqual({ queued: [], stopped: 'ai-off' });
    expect(f.kit.jobs).toHaveLength(jobs);
    expect(await getRecheckMark('CF-1')).not.toBeNull();
  });

  it('screens waiting requests oldest first, with no owner, and each finished screen clears its mark', async () => {
    // Marked out of key order, so the order can only come from the mark times.
    await capped('CF-3', '2026-12-17T09:00:00.000Z', RASH);
    await capped('CF-1', '2026-12-17T10:00:00.000Z');
    await capped('CF-2', '2026-12-17T11:00:00.000Z');

    f.setNow('2026-12-18T00:30:00.000Z');
    f.kit.llm.on(SCREEN_JOB, (req) => (JSON.stringify(req).includes('Where is my order') ? clearScreen() : flaggedScreen()));
    // The AI is back for the extract too; one it could not run would put CF-3 back in the line.
    f.kit.llm.on(EXTRACT_JOB, () => llmFail('refused'));
    const res = await runRecheck();
    expect(res).toEqual({ queued: ['CF-3', 'CF-1', 'CF-2'], stopped: 'done' });
    const recheckJobs = f.kit.jobs.filter((j) => j.idemKey.startsWith('recheck:'));
    expect(recheckJobs.map((j) => (j.payload as { issueKey: string }).issueKey)).toEqual(['CF-3', 'CF-1', 'CF-2']);
    expect(recheckJobs.every((j) => j.owner === null)).toBe(true);

    await f.kit.drain();
    expect(await oldestRecheckMarks(10)).toEqual([]);
    expect((await getCase('CF-3'))!.status).toBe('possible');
    expect(await getCase('CF-1')).toBeNull();
    // Nothing left to do: the next hour starts no job.
    const jobs = f.kit.jobs.length;
    expect(await runRecheck()).toEqual({ queued: [], stopped: 'done' });
    expect(f.kit.jobs).toHaveLength(jobs);
  });

  it('stops at the cap: nothing on a day that used its limit, and never into the reserve', async () => {
    await capped('CF-1', '2026-12-17T10:00:00.000Z');
    await capped('CF-2', '2026-12-17T11:00:00.000Z');
    await capped('CF-3', '2026-12-17T12:00:00.000Z');
    f.kit.llm.on(SCREEN_JOB, clearScreen);

    // The same day the cap was hit: no tokens left, so the line waits for the reset.
    f.kit.limitsInfo.usedTokens = f.kit.limitsInfo.dailyLimit;
    expect(await runRecheck()).toEqual({ queued: [], stopped: 'cap' });

    // After the reset, with room for exactly two more above the reserve.
    f.kit.limitsInfo.usedTokens = f.kit.limitsInfo.dailyLimit - RECHECK_RESERVE_TOKENS - 2 * RECHECK_TOKENS_PER_REQUEST;
    expect(await runRecheck()).toEqual({ queued: ['CF-1', 'CF-2'], stopped: 'cap' });
    await f.kit.drain();
    expect((await oldestRecheckMarks(10)).map((m) => m.issueKey)).toEqual(['CF-3']);

    // The next hour, after the reset proper, the last one goes.
    f.kit.limitsInfo.usedTokens = 0;
    expect(await runRecheck()).toEqual({ queued: ['CF-3'], stopped: 'done' });
  });

  it(`starts at most ${RECHECK_MAX_PER_RUN} screens a run`, async () => {
    for (let i = 1; i <= RECHECK_MAX_PER_RUN + 2; i++) {
      await capped(`CF-${i}`, `2026-12-17T10:${String(i).padStart(2, '0')}:00.000Z`);
    }
    f.kit.limitsInfo.usedTokens = 0;
    const res = await runRecheck();
    expect(res.queued).toHaveLength(RECHECK_MAX_PER_RUN);
    expect(res.queued[0]).toBe('CF-1');
    expect(res.stopped).toBe('done');
  });

  it('never starts a second job for a mark whose job is still queued', async () => {
    await capped('CF-1', '2026-12-17T10:00:00.000Z');
    await runRecheck();
    await runRecheck();
    expect(screensOf('CF-1').filter((j) => j.idemKey.startsWith('recheck:'))).toHaveLength(1);
  });

  it('puts a request that fails again back in line with a new key, so the next run tries it again', async () => {
    await capped('CF-1', '2026-12-17T10:00:00.000Z');
    f.setNow('2026-12-18T00:30:00.000Z');
    f.kit.llm.on(SCREEN_JOB, () => llmFail('provider_error'));
    await runRecheck();
    await f.kit.drain();
    expect(await getRecheckMark('CF-1')).toMatchObject({ reason: 'provider_error', markedAt: '2026-12-17T10:00:00.000Z' });
    f.setNow('2026-12-18T01:30:00.000Z');
    f.kit.llm.on(SCREEN_JOB, clearScreen);
    expect((await runRecheck()).queued).toEqual(['CF-1']);
    await f.kit.drain();
    expect(await getRecheckMark('CF-1')).toBeNull();
  });

  it('takes out a mark whose screen failed outright instead of holding a place forever', async () => {
    const one = await capped('CF-1', '2026-12-17T10:00:00.000Z');
    await capped('CF-2', '2026-12-17T11:00:00.000Z');
    // The job for CF-1's current mark already failed (say the request was deleted).
    const mark = (await getRecheckMark('CF-1'))!;
    await f.kit.api.enqueue(SCREEN_JOB, { issueId: one.id, issueKey: 'CF-1' }, `recheck:${one.id}:${mark.lastAt}`, { owner: null });
    f.kit.jobs.at(-1)!.status = 'failed';
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await runRecheck()).toEqual({ queued: ['CF-2'], stopped: 'done' });
    expect(await getRecheckMark('CF-1')).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('the trigger handler logs an error and never throws', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(f.kit.api, 'limits').mockRejectedValueOnce(new Error('boom'));
    await expect(recheckTrigger()).resolves.toBeUndefined();
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('an extract the AI could not run', () => {
  const NF = { found: false, quote: '', segmentId: '' };
  const extractOk = () =>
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

  it('waits in the recheck line, and the recheck redoes it under a fresh key (live: SUP-1 stuck)', async () => {
    const issue = f.jira.addIssue({ key: 'CF-1', description: RASH, created: '2026-12-03T15:00:00.000Z' });
    f.setNow('2026-12-17T10:00:00.000Z');
    f.kit.llm.on(SCREEN_JOB, flaggedScreen);
    f.kit.llm.on(EXTRACT_JOB, () => llmFail('cap_reached'));
    await enqueueScreen({ id: issue.id, key: 'CF-1' }, 'desc', null);
    await f.kit.drain();
    expect(await getCase('CF-1')).toMatchObject({ status: 'possible', segmentsHash: '' });
    expect((await getCase('CF-1'))!.body.models.extract).toBeFalsy();
    expect(await getRecheckMark('CF-1')).toMatchObject({ reason: 'cap_reached' });

    // A plain Sweep re-screen reuses the old extract key: the kit hands back the failed job.
    f.kit.llm.on(EXTRACT_JOB, extractOk);
    await enqueueScreen({ id: issue.id, key: 'CF-1' }, 'sweep-again', null);
    await f.kit.drain();
    expect(f.kit.jobs.filter((j) => j.type === EXTRACT_JOB)).toHaveLength(1);

    f.setNow('2026-12-17T11:30:00.000Z');
    await runRecheck();
    await f.kit.drain();
    const extracts = f.kit.jobs.filter((j) => j.type === EXTRACT_JOB);
    expect(extracts).toHaveLength(2);
    expect(extracts[1]!.idemKey).toMatch(new RegExp(`^extract:${issue.id}:[0-9a-f]{64}:2026-12-17T10:00:00.000Z$`));
    const c = await getCase('CF-1');
    expect(c!.body.models.extract).toBe('claude-haiku-5-5');
    expect(c!.status).toBe('needs-details');
    expect(await getRecheckMark('CF-1')).toBeNull();
  });

  it('puts an extract that failed before this fix back in the line when a Sweep re-screens it', async () => {
    const issue = f.jira.addIssue({ key: 'CF-1', description: RASH, created: '2026-12-03T15:00:00.000Z' });
    f.setNow('2026-12-17T10:00:00.000Z');
    f.kit.llm.on(SCREEN_JOB, flaggedScreen);
    f.kit.llm.on(EXTRACT_JOB, () => llmFail('cap_reached'));
    await enqueueScreen({ id: issue.id, key: 'CF-1' }, 'desc', null);
    await f.kit.drain();
    // Before the fix nothing marked the failed extract.
    await clearRecheckMark(issue.id);

    f.kit.llm.on(EXTRACT_JOB, extractOk);
    f.setNow('2026-12-17T11:00:00.000Z');
    await enqueueScreen({ id: issue.id, key: 'CF-1' }, 'sweep-again', null);
    await f.kit.drain();
    expect(await getRecheckMark('CF-1')).toMatchObject({ markedAt: '2026-12-17T11:00:00.000Z' });

    f.setNow('2026-12-17T12:30:00.000Z');
    await runRecheck();
    await f.kit.drain();
    expect((await getCase('CF-1'))!.status).toBe('needs-details');
    expect(await getRecheckMark('CF-1')).toBeNull();
  });

  it('does not wait in the line when the AI answered badly', async () => {
    const issue = f.jira.addIssue({ key: 'CF-1', description: RASH, created: '2026-12-03T15:00:00.000Z' });
    f.kit.llm.on(SCREEN_JOB, flaggedScreen);
    f.kit.llm.on(EXTRACT_JOB, () => llmFail('invalid_output'));
    await enqueueScreen({ id: issue.id, key: 'CF-1' }, 'desc', null);
    await f.kit.drain();
    expect(await getRecheckMark('CF-1')).toBeNull();
  });
});

describe('the panel while a request waits', () => {
  const ctx = { accountId: 'agent-1' };

  it('reads a cap or provider error as the daily limit, until a recheck checks it', async () => {
    await capped('CF-1', '2026-12-17T10:00:00.000Z');
    expect(await panelHandlers.getPanel({ issueKey: 'CF-1' }, ctx)).toMatchObject({ state: 'limit', limitReason: 'daily-limit' });

    f.setNow('2026-12-18T00:30:00.000Z');
    f.kit.llm.on(SCREEN_JOB, clearScreen);
    await runRecheck();
    await f.kit.drain();
    expect((await panelHandlers.getPanel({ issueKey: 'CF-1' }, ctx)).state).toBe('clear');
  });
});

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { recordToRow } from '../../eval/score';
import {
  enqueueEval,
  EVAL_JOB,
  loadGolden,
  parseEvalSet,
  registerEvalJob,
  setGoldenLoader,
  toSegments,
} from '../../src/jobs/evalJob';
import type { EvalSet, EvalTicket } from '../../src/domain/types';
import { latestEvalRuns } from '../../src/store/evalRuns';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { llmFail, llmOk, setupFakes, type Fakes } from '../fakes';

const NONE = { found: false, quote: '', segmentId: '' };

function ticket(id: string, text: string, label: EvalTicket['label'], kind: EvalTicket['kind']): EvalTicket {
  return { id, kind, segments: [{ id: 'desc', authorRole: 'customer', offsetMinutes: 0, text }], label };
}

const CASE: EvalTicket = ticket(
  'e-1',
  'I got a rash after the gummies.',
  { isCase: true, dayZeroSegmentId: 'desc', details: { patient: 'desc', reporter: 'requester', reaction: 'desc', product: 'desc' }, trap: null },
  'case',
);
const SHIPPING = ticket('e-2', 'Where is my order?', { isCase: false, dayZeroSegmentId: null, details: null, trap: null }, 'ordinary');
const INGREDIENT = ticket('e-3', 'Is there gluten in the gummies?', { isCase: false, dayZeroSegmentId: null, details: null, trap: 'T9' }, 'near-miss');
const SET: EvalSet = { setId: 'golden', tickets: [CASE, SHIPPING, INGREDIENT] };

let f: Fakes;

beforeEach(async () => {
  f = setupFakes();
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
  setGoldenLoader(async () => SET);
  registerEvalJob();
  // On Notice flags the rash ticket. The plain prompt also says yes to the gluten question (a false alarm).
  f.kit.llm.on('dz.screen', (req) =>
    llmOk({ possibleSideEffect: req.user.includes('rash'), quotes: req.user.includes('rash') ? [{ segmentId: 'desc', text: 'a rash' }] : [], reason: 'r' }),
  );
  f.kit.llm.on('dz.extract', () =>
    llmOk({
      patient: { found: true, quote: 'I got', segmentId: 'desc' },
      reporter: NONE,
      product: { found: true, quote: 'the gummies', segmentId: 'desc' },
      reactions: [{ term: 'rash', quote: 'a rash', segmentId: 'desc' }],
      seriousnessHints: [],
      reporterView: { present: false, quote: '', segmentId: '' },
      hearsay: false,
      outcomeOnly: false,
    }),
  );
  f.kit.llm.on('dz.baseline', (req) => llmOk({ answer: req.user.includes('rash') || req.user.includes('gluten') ? 'yes' : 'no' }));
});

afterEach(() => setGoldenLoader(null));

describe('dz.eval', () => {
  it('runs nothing until enqueued, then saves an On Notice row and a plain-prompt row', async () => {
    expect(f.kit.jobs).toHaveLength(0);
    expect(f.kit.llm.calls).toHaveLength(0);
    const { jobId } = await enqueueEval('admin-1');
    expect(f.kit.jobs[0]!.type).toBe(EVAL_JOB);
    await f.kit.drain();
    expect(await f.kit.api.getJob(jobId)).toMatchObject({ status: 'done' });

    const { dayzero, baseline } = await latestEvalRuns();
    expect(dayzero).toMatchObject({ status: 'done', recallNum: 1, recallDen: 1, flagged: 1, falseAlarms: 0, dayZeroCorrect: 1 });
    expect(dayzero!.quotesShown).toBe(dayzero!.quotesInText);
    expect(dayzero!.quotesShown).toBeGreaterThan(0);
    expect(baseline).toMatchObject({ status: 'done', recallNum: 1, recallDen: 1, flagged: 2, falseAlarms: 1, dayZeroCorrect: null, quotesShown: null });
    expect(recordToRow(dayzero!).ticketsChecked).toBe(3);
    // The kit's hashes ride along on both rows.
    expect(dayzero!.labelsHash).toBe(f.kit.evalHashes.labelsHash);
    expect(baseline!.promptHash).toBe(f.kit.evalHashes.promptHash);
    // The careful prompt is never asked on the site, and extract runs only on the flagged ticket.
    expect(f.kit.llm.calls.some((c) => c.job === 'dz.careful')).toBe(false);
    expect(f.kit.llm.calls.filter((c) => c.job === 'dz.extract')).toHaveLength(1);
    expect(f.kit.evalRuns.map((r) => r.setId)).toEqual(['golden']);
  });

  it('on cap_reached stops, saves both rows as stopped-daily-limit with ticketsChecked, and makes no later calls', async () => {
    // The first ticket answers; the second hits the daily cap on every call.
    f.kit.llm.on('dz.screen', (req) => (req.user.includes('Where is my order') ? llmFail('cap_reached') : llmOk({ possibleSideEffect: true, quotes: [], reason: 'r' })));
    f.kit.llm.on('dz.baseline', (req) => (req.user.includes('Where is my order') ? llmFail('cap_reached') : llmOk({ answer: 'yes' })));
    const { jobId } = await enqueueEval('admin-1');
    await f.kit.drain();

    const job = f.kit.jobs.find((j) => j.id === jobId)!;
    expect(job.status).toBe('done'); // not failed, not retried
    expect(job.message).toMatch(/daily limit.*1 of 3/);
    const { dayzero, baseline } = await latestEvalRuns();
    expect(dayzero).toMatchObject({ status: 'stopped-daily-limit' });
    expect(baseline).toMatchObject({ status: 'stopped-daily-limit' });
    expect(recordToRow(dayzero!).ticketsChecked).toBe(1);
    expect(recordToRow(baseline!).ticketsChecked).toBe(1);
    expect(dayzero!.recallDen).toBe(1); // only the checked case counts
    // Every call for the third ticket was skipped, and no call was repeated.
    expect(f.kit.llm.calls.some((c) => c.user.includes('gluten'))).toBe(false);
    expect(f.kit.llm.calls.filter((c) => c.user.includes('Where is my order'))).toHaveLength(2); // one screen, one plain
  });
});

describe('golden loader', () => {
  it('reads and checks the bundled golden set when no loader is given', async () => {
    setGoldenLoader(null);
    const set = await loadGolden();
    expect(set.setId).toBe('golden');
    expect(set.tickets).toHaveLength(100);
  });

  it('rejects a file that is not in the expected shape', () => {
    expect(() => parseEvalSet({ setId: 'tuning', tickets: [] }, 'golden')).toThrow(/setId/);
    expect(() => parseEvalSet({ setId: 'golden', tickets: [{ id: 'x' }] }, 'golden')).toThrow(/kind/);
    expect(() => parseEvalSet(null, 'golden')).toThrow(/not an object/);
  });

  it('turns offsets into times in message order', () => {
    const t: EvalTicket = {
      ...CASE,
      segments: [
        { id: 'desc', authorRole: 'customer', offsetMinutes: 0, text: 'a' },
        { id: 'c1', authorRole: 'agent', offsetMinutes: 1440, text: 'b' },
      ],
    };
    const [a, b] = toSegments(t);
    expect(Date.parse(b!.createdAt) - Date.parse(a!.createdAt)).toBe(24 * 60 * 60 * 1000);
    expect(b!.authorRole).toBe('agent');
  });
});

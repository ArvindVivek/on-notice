import { beforeEach, describe, expect, it } from 'vitest';
import { insertEvalRun, latestEvalRuns } from '../../src/store/evalRuns';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { setupFakes, type Fakes } from '../fakes';
import { makeEvalRun } from './helpers';

let f: Fakes;

beforeEach(async () => {
  f = setupFakes();
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
});

describe('eval runs', () => {
  it('has no runs at first', async () => {
    expect(await latestEvalRuns()).toEqual({ dayzero: null, baseline: null });
  });

  it('round-trips a run, including the null baseline columns', async () => {
    const base = makeEvalRun({
      id: 'b1',
      variant: 'baseline',
      dayZeroCorrect: null,
      quotesShown: null,
      quotesInText: null,
      quotesDropped: null,
    });
    await insertEvalRun(base);
    const latest = await latestEvalRuns();
    expect(latest.baseline).toEqual(base);
    expect(latest.dayzero).toBeNull();
  });

  it('returns the newest row for each variant', async () => {
    await insertEvalRun(makeEvalRun({ id: 'd-old', startedAt: '2026-12-17T10:00:00.000Z', flagged: 1 }));
    await insertEvalRun(makeEvalRun({ id: 'd-new', startedAt: '2026-12-18T10:00:00.000Z', flagged: 2 }));
    await insertEvalRun(makeEvalRun({ id: 'b-old', variant: 'baseline', startedAt: '2026-12-19T10:00:00.000Z' }));
    await insertEvalRun(makeEvalRun({ id: 'b-older', variant: 'baseline', startedAt: '2026-12-16T10:00:00.000Z' }));
    const latest = await latestEvalRuns();
    expect(latest.dayzero?.id).toBe('d-new');
    expect(latest.baseline?.id).toBe('b-old');
  });

  it('ignores runs from another site', async () => {
    await insertEvalRun(makeEvalRun({ id: 'x', siteId: 'other-site' }));
    expect(f.sql.rows('dz_eval_run')).toHaveLength(1);
    expect((await latestEvalRuns()).dayzero).toBeNull();
  });
});

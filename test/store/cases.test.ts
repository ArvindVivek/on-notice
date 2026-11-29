import { beforeEach, describe, expect, it } from 'vitest';
import { appendAudit } from '../../src/store/audit';
import { countBySeedTag, deleteBySeedTag, getCase, listCases, upsertCase } from '../../src/store/cases';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { setupFakes, type Fakes } from '../fakes';
import { makeAudit, makeBody, makeCase } from './helpers';

let f: Fakes;

beforeEach(async () => {
  f = setupFakes();
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
});

describe('upsertCase and getCase', () => {
  it('round-trips every field, including the body and null dates', async () => {
    const c = makeCase({
      dayZeroAt: '2026-12-03T14:30:00.000Z',
      dueDate: '2026-12-24',
      dueIfSerious: '2026-12-10',
      seedTag: 'dz-sample',
      body: makeBody({ flags: { hearsay: true, outcomeOnly: false } }),
    });
    await upsertCase(c);
    expect(await getCase('CF-1')).toEqual(c);
    expect(await getCase('CF-1')).toEqual(c);
    await upsertCase(makeCase({ id: '2', issueKey: 'CF-2' }));
    expect((await getCase('CF-2'))?.dayZeroAt).toBeNull();
    expect((await getCase('CF-2'))?.dueDate).toBeNull();
  });

  it('returns null for an unknown issue key', async () => {
    expect(await getCase('NOPE-1')).toBeNull();
  });

  it('updates in place when the id already exists', async () => {
    await upsertCase(makeCase());
    await upsertCase(
      makeCase({ status: 'valid', dueDate: '2026-12-24', updatedAt: '2026-12-18T09:00:00.000Z', summary: 'New title' }),
    );
    expect(f.sql.rows('dz_case')).toHaveLength(1);
    const got = await getCase('CF-1');
    expect(got?.status).toBe('valid');
    expect(got?.dueDate).toBe('2026-12-24');
    expect(got?.summary).toBe('New title');
    expect(got?.updatedAt).toBe('2026-12-18T09:00:00.000Z');
  });

  it('keeps flagged_at and seed_tag from the first insert', async () => {
    await upsertCase(makeCase({ seedTag: 'dz-sample' }));
    await upsertCase(makeCase({ flaggedAt: '2027-01-01T00:00:00.000Z', seedTag: null }));
    const got = await getCase('CF-1');
    expect(got?.flaggedAt).toBe('2026-12-17T15:00:00.000Z');
    expect(got?.seedTag).toBe('dz-sample');
  });

  it('reads DATETIME and DATE values the way the real driver may return them', async () => {
    await upsertCase(makeCase({ dueDate: '2026-12-24' }));
    const row = f.sql.tables.get('dz_case')!.rows[0]!;
    row.flagged_at = new Date('2026-12-17T15:00:00.000Z');
    row.due_date = new Date('2026-12-24T00:00:00.000Z');
    const got = await getCase('CF-1');
    expect(got?.flaggedAt).toBe('2026-12-17T15:00:00.000Z');
    expect(got?.dueDate).toBe('2026-12-24');
  });
});

describe('listCases', () => {
  async function seed() {
    await upsertCase(makeCase({ id: '1', issueKey: 'CF-1', status: 'possible', dueDate: '2026-12-30' }));
    await upsertCase(makeCase({ id: '2', issueKey: 'CF-2', status: 'valid', dueDate: '2026-12-10' }));
    await upsertCase(makeCase({ id: '3', issueKey: 'CF-3', status: 'needs-details', dueDate: null }));
    await upsertCase(makeCase({ id: '4', issueKey: 'CF-4', status: 'confirmed', dueDate: '2026-12-05' }));
    await upsertCase(makeCase({ id: '5', issueKey: 'CF-5', status: 'not-a-case', dueDate: null }));
  }

  it('sorts past due first, then fewest days left, with no due date last', async () => {
    await seed();
    const keys = (await listCases('all')).map((c) => c.issueKey);
    expect(keys).toEqual(['CF-4', 'CF-2', 'CF-1', 'CF-3', 'CF-5']);
  });

  it('breaks ties by flagged_at, oldest first', async () => {
    await upsertCase(makeCase({ id: '1', issueKey: 'CF-1', dueDate: '2026-12-20', flaggedAt: '2026-12-17T16:00:00.000Z' }));
    await upsertCase(makeCase({ id: '2', issueKey: 'CF-2', dueDate: '2026-12-20', flaggedAt: '2026-12-17T10:00:00.000Z' }));
    await upsertCase(makeCase({ id: '3', issueKey: 'CF-3', dueDate: null, flaggedAt: '2026-12-17T09:00:00.000Z' }));
    await upsertCase(makeCase({ id: '4', issueKey: 'CF-4', dueDate: null, flaggedAt: '2026-12-17T08:00:00.000Z' }));
    expect((await listCases('all')).map((c) => c.issueKey)).toEqual(['CF-2', 'CF-1', 'CF-4', 'CF-3']);
  });

  it("'open' is possible, needs-details and valid; confirmed and not-a-case are separate", async () => {
    await seed();
    expect((await listCases('open')).map((c) => c.issueKey)).toEqual(['CF-2', 'CF-1', 'CF-3']);
    expect((await listCases('confirmed')).map((c) => c.issueKey)).toEqual(['CF-4']);
    expect((await listCases('not-a-case')).map((c) => c.issueKey)).toEqual(['CF-5']);
  });

  it('returns an empty list when there are no cases', async () => {
    expect(await listCases('open')).toEqual([]);
  });
});

describe('deleteBySeedTag', () => {
  it('deletes only the tagged dz_case rows and never touches dz_audit', async () => {
    await upsertCase(makeCase({ id: '1', issueKey: 'CF-1', seedTag: 'dz-sample' }));
    await upsertCase(makeCase({ id: '2', issueKey: 'CF-2', seedTag: 'dz-sample' }));
    await upsertCase(makeCase({ id: '3', issueKey: 'CF-3', seedTag: null }));
    await appendAudit(makeAudit({ id: 'a1', issueKey: 'CF-1' }));
    await appendAudit(makeAudit({ id: 'a2', issueKey: 'CF-3' }));

    expect(await countBySeedTag('dz-sample')).toBe(2);
    expect(await deleteBySeedTag('dz-sample')).toBe(2);
    expect((await listCases('all')).map((c) => c.issueKey)).toEqual(['CF-3']);
    expect(f.sql.rows('dz_audit')).toHaveLength(2);
    expect(await deleteBySeedTag('dz-sample')).toBe(0);
  });
});

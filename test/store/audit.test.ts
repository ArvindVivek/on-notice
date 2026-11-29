import { beforeEach, describe, expect, it } from 'vitest';
import { appendAudit, listAudit } from '../../src/store/audit';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { ROW_ID_MAX, rowId } from '../../src/store/sqlValues';
import { setupFakes, type Fakes } from '../fakes';
import { makeAudit, makeBody } from './helpers';

let f: Fakes;

beforeEach(async () => {
  f = setupFakes();
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
});

describe('dz_audit', () => {
  it('appends rows and reads them back oldest first, with before and after bodies', async () => {
    const before = makeBody();
    const after = makeBody({ flags: { hearsay: true, outcomeOnly: false } });
    await appendAudit(makeAudit({ id: 'a2', at: '2026-12-18T09:00:00.000Z', action: 'details-updated', before, after }));
    await appendAudit(makeAudit({ id: 'a1', at: '2026-12-17T15:00:00.000Z', model: null, tokens: null, after: null }));
    await appendAudit(makeAudit({ id: 'other', issueKey: 'CF-9' }));

    const rows = await listAudit('CF-1');
    expect(rows.map((r) => r.id)).toEqual(['a1', 'a2']);
    expect(rows[0]).toMatchObject({ before: null, after: null, model: null, tokens: null, actor: 'on-notice' });
    expect(rows[1]).toMatchObject({ action: 'details-updated', before, after, tokens: 1200 });
  });

  it('is INSERT-only: the store never issues UPDATE or DELETE against dz_audit', async () => {
    await appendAudit(makeAudit());
    await listAudit('CF-1');
    const touching = f.sql.log.filter((l) => /dz_audit/i.test(l.statement) && !/^\s*CREATE/i.test(l.statement));
    expect(touching.length).toBeGreaterThan(0);
    for (const l of touching) expect(l.statement).toMatch(/^\s*(INSERT|SELECT)\b/i);
  });
});

describe('row ids fit id VARCHAR(36)', () => {
  const uuidJob = '3f2b8c1e-9a4d-4e7f-8b6a-1c2d3e4f5a6b';

  it('refuses an id the column would reject, such as a UUID job id joined with an action', async () => {
    await expect(appendAudit(makeAudit({ id: `${uuidJob}:flagged` }))).rejects.toThrow(/1 to 36 characters/);
    await expect(appendAudit(makeAudit({ id: '' }))).rejects.toThrow(/1 to 36 characters/);
  });

  it('rowId is 36 characters, stable across retries, and distinct per part', () => {
    const id = rowId(uuidJob, 'flagged');
    expect(id).toHaveLength(ROW_ID_MAX);
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    expect(rowId(uuidJob, 'flagged')).toBe(id);
    expect(rowId(uuidJob, 'confirmed')).not.toBe(id);
    // Parts are joined with a separator that cannot appear in ids, so ('a:b','c') differs from ('a','b:c').
    expect(rowId('a:b', 'c')).not.toBe(rowId('a', 'b:c'));
  });

  it('accepts a rowId built from a UUID job id', async () => {
    await appendAudit(makeAudit({ id: rowId(uuidJob, 'flagged') }));
    expect(await listAudit('CF-1')).toHaveLength(1);
  });
});

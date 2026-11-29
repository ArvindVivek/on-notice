import { beforeEach, describe, expect, it } from 'vitest';
import { appendAudit, listAudit } from '../../src/store/audit';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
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
    expect(rows[0]).toMatchObject({ before: null, after: null, model: null, tokens: null, actor: 'day-zero' });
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

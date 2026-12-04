import { beforeEach, describe, expect, it } from 'vitest';
import { collect, ERASED_ACCOUNT, erase } from '../../src/privacy/adapter';
import { appendAudit, listAudit } from '../../src/store/audit';
import { getCase, upsertCase } from '../../src/store/cases';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { setupFakes, type Fakes } from '../fakes';
import { makeAudit, makeBody, makeCase } from '../store/helpers';

let f: Fakes;

// Account ids are made up; Atlassian's look like '712020:<uuid>'.
const ANA = '712020:aaaa';
const BO = '712020:bbbb';
const CY = '712020:cccc';

const confirmedBody = makeBody({
  seriousness: { suggested: [], decided: 'not-serious', decidedBy: BO, decidedAt: '2026-12-02T10:00:00.000Z' },
  followUps: [{ at: '2026-12-01T09:00:00.000Z', byAccountId: CY, commentId: '7', askedFor: ['patient'] }],
  confirmedBy: ANA,
  confirmedAt: '2026-12-03T10:00:00.000Z',
});

beforeEach(async () => {
  f = setupFakes();
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
  await appendAudit(makeAudit({ id: 'a1', at: '2026-12-01T09:00:00.000Z', actor: CY, action: 'follow-up-sent' }));
  await appendAudit(makeAudit({ id: 'a2', at: '2026-12-03T10:00:00.000Z', actor: ANA, action: 'confirmed', after: confirmedBody }));
  await appendAudit(makeAudit({ id: 'a3', at: '2026-12-04T08:00:00.000Z', actor: 'on-notice', action: 'details-updated', before: confirmedBody }));
  await upsertCase(makeCase({ status: 'confirmed', body: confirmedBody, updatedAt: '2026-12-03T10:00:00.000Z' }));
});

describe('personal data adapter (kit C20)', () => {
  it('collects every stored account id with its latest write, never the app itself', async () => {
    const refs = await collect();
    const byId = Object.fromEntries(refs.map((r) => [r.accountId, r.updatedAt]));
    // BO is named only inside case bodies; the newest copy is a3's before body (Dec 4).
    expect(byId).toEqual({
      [ANA]: '2026-12-04T08:00:00.000Z',
      [BO]: '2026-12-04T08:00:00.000Z',
      [CY]: '2026-12-04T08:00:00.000Z',
    });
    expect(refs.every((r) => !Number.isNaN(Date.parse(r.updatedAt)))).toBe(true);
  });

  it('erases one account everywhere, keeps every audit row, and leaves other people alone', async () => {
    await erase([ANA]);

    const audit = await listAudit('CF-1');
    expect(audit.map((r) => r.id)).toEqual(['a1', 'a2', 'a3']);
    expect(audit.map((r) => r.actor)).toEqual([CY, ERASED_ACCOUNT, 'on-notice']);
    expect(audit[1]!.after?.confirmedBy).toBe(ERASED_ACCOUNT);
    expect(audit[2]!.before?.confirmedBy).toBe(ERASED_ACCOUNT);
    expect(audit[1]!.after?.seriousness.decidedBy).toBe(BO);

    const c = await getCase('CF-1');
    expect(c?.body.confirmedBy).toBe(ERASED_ACCOUNT);
    expect(c?.body.followUps[0]!.byAccountId).toBe(CY);
    // The case stays confirmed: rules.ts reads confirmedBy as truthy, and the marker is not blank.
    expect(c?.body.confirmedBy).toBeTruthy();
    expect(c?.status).toBe('confirmed');
    expect((await collect()).map((r) => r.accountId).sort()).toEqual([BO, CY]);
  });

  it('erases ids in every body field, and a second run changes nothing', async () => {
    await upsertCase(
      makeCase({
        id: '10002',
        issueKey: 'CF-2',
        body: makeBody({
          notACase: { reason: 'duplicate', by: BO, at: '2026-12-02T10:00:00.000Z' },
          details: { ...makeBody().details, patient: { ...makeBody().details.patient, confirmedMissingBy: BO } },
        }),
      }),
    );
    await erase([ANA, BO, CY]);
    expect(await collect()).toEqual([]);
    const c2 = await getCase('CF-2');
    expect(c2?.body.notACase?.by).toBe(ERASED_ACCOUNT);
    expect(c2?.body.details.patient.confirmedMissingBy).toBe(ERASED_ACCOUNT);

    const writes = f.sql.log.length;
    await erase([ANA, BO, CY]);
    const again = f.sql.log.slice(writes).filter((l) => /^\s*UPDATE/i.test(l.statement));
    expect(again).toEqual([]);
  });

  it('does nothing for an empty list, the app actor or the marker', async () => {
    const before = f.sql.log.length;
    await erase([]);
    await erase(['on-notice', ERASED_ACCOUNT, ' ']);
    expect(f.sql.log.length).toBe(before);
  });
});

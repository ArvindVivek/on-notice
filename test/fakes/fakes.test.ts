/** The fakes are shared test infrastructure, so they get their own tests. */
import { beforeEach, describe, expect, it } from 'vitest';
import { enqueue, defineJob, getJob, getLlm, kitUserError, removeAll, ensureRequest, ensureComment, getServiceDeskId, withSeedTag } from '../../src/platform/kit';
import { jira } from '../../src/platform/jira';
import { execute } from '../../src/platform/sql';
import { kvs } from '../../src/platform/kvs';
import { setupFakes, llmOk, type Fakes } from './index';

let f: Fakes;
beforeEach(() => {
  f = setupFakes();
});

describe('fake sql', () => {
  beforeEach(async () => {
    await execute(
      'CREATE TABLE IF NOT EXISTS t (id VARCHAR(8) PRIMARY KEY, a VARCHAR(8), n INT, INDEX t_a (a))',
    );
    for (const [id, a, n] of [['1', 'x', 3], ['2', 'y', 1], ['3', 'x', 2]] as const) {
      await execute('INSERT INTO t (id, a, n) VALUES (?, ?, ?)', [id, a, n]);
    }
  });

  it('selects with WHERE, ORDER BY and LIMIT', async () => {
    const r = await execute('SELECT id, n FROM t WHERE a = ? ORDER BY n DESC LIMIT 1', ['x']);
    expect(r.rows).toEqual([{ id: '1', n: 3 }]);
    const all = await execute('SELECT * FROM t WHERE a IN (?, ?) ORDER BY id', ['x', 'y']);
    expect(all.rows.map((x) => x.id)).toEqual(['1', '2', '3']);
    const c = await execute('SELECT COUNT(*) AS n FROM t WHERE a = ?', ['x']);
    expect(c.rows).toEqual([{ n: 2 }]);
  });

  it('updates and deletes by equality', async () => {
    expect((await execute('UPDATE t SET n = ? WHERE id = ?', [9, '2'])).affectedRows).toBe(1);
    expect((await execute('DELETE FROM t WHERE a = ?', ['x'])).affectedRows).toBe(2);
    expect(f.sql.rows('t')).toEqual([{ id: '2', a: 'y', n: 9 }]);
  });

  it('throws outside the dialect subset', async () => {
    await expect(execute('SELECT * FROM t WHERE n > ?', [1])).rejects.toThrow(/unsupported/);
    await expect(execute('INSERT INTO t (id, nope) VALUES (?, ?)', ['4', 1])).rejects.toThrow(/no column/);
  });
});

describe('fake jira', () => {
  it('serves issues, paged comments, properties and JSM comments', async () => {
    f.jira.addIssue({ key: 'SUP-1', summary: 'Question', description: 'hello', created: '2026-12-03T15:00:00Z' });
    f.jira.addComment('SUP-1', { text: 'second', created: '2026-12-04T15:00:00Z' });
    const issue = (await jira({ as: 'app', method: 'GET', path: '/rest/api/3/issue/SUP-1' })).json as { fields: { summary: string } };
    expect(issue.fields.summary).toBe('Question');
    const page = (await jira({ as: 'app', method: 'GET', path: '/rest/api/3/issue/SUP-1/comment?startAt=0&maxResults=1' }))
      .json as { total: number; comments: unknown[] };
    expect(page.total).toBe(1);
    expect((await jira({ as: 'app', method: 'GET', path: '/rest/api/3/issue/SUP-1/properties/dayzero' })).status).toBe(404);
    await jira({ as: 'app', method: 'PUT', path: '/rest/api/3/issue/SUP-1/properties/dayzero', body: { status: 'valid' } });
    const prop = (await jira({ as: 'app', method: 'GET', path: '/rest/api/3/issue/SUP-1/properties/dayzero' })).json;
    expect(prop).toEqual({ key: 'dayzero', value: { status: 'valid' } });
    const posted = await jira({
      as: 'user',
      method: 'POST',
      path: '/rest/servicedeskapi/request/SUP-1/comment',
      body: { body: 'Can you tell us more?', public: true },
    });
    expect(posted.status).toBe(201);
    expect(f.jira.issues[0]!.comments).toHaveLength(2);
  });

  it('searches by project and label, and checks view permission', async () => {
    f.jira.addIssue({ key: 'SUP-1', created: '2026-12-03T15:00:00Z', labels: ['dz-sample'] });
    f.jira.addIssue({ key: 'SUP-2', created: '2026-12-02T15:00:00Z' });
    f.jira.addIssue({ key: 'OPS-1', created: '2026-12-01T15:00:00Z' });
    const r = (await jira({
      as: 'app',
      method: 'POST',
      path: '/rest/api/3/search/jql',
      body: { jql: 'project = SUP ORDER BY created ASC', maxResults: 50 },
    })).json as { issues: { key: string }[] };
    expect(r.issues.map((i) => i.key)).toEqual(['SUP-2', 'SUP-1']);
    f.jira.denyView('user-1', 'SUP-2');
    const p = (await jira({ as: 'user', method: 'GET', path: '/rest/api/3/mypermissions?issueKey=SUP-2&permissions=BROWSE_PROJECTS' }))
      .json as { permissions: { BROWSE_PROJECTS: { havePermission: boolean } } };
    expect(p.permissions.BROWSE_PROJECTS.havePermission).toBe(false);
  });
});

describe('fake kit', () => {
  it('runs jobs step by step with saved state and idempotent enqueue', async () => {
    defineJob<{ n: number }, number>('t.job', [
      { name: 'one', run: async (ctx) => ctx.payload.n + 1 },
      { name: 'two', run: async (ctx) => (ctx.state ?? 0) * 10 },
    ]);
    const a = await enqueue('t.job', { n: 1 }, 'k1');
    const b = await enqueue('t.job', { n: 1 }, 'k1');
    expect(a.jobId).toBe(b.jobId);
    await f.kit.drain();
    expect(await getJob(a.jobId)).toMatchObject({ status: 'done', step: 2, total: 2 });
    expect(f.kit.jobs[0]!.state).toBe(20);
  });

  it('fails a job with the KitUserError message', async () => {
    defineJob('t.fail', [{ name: 'x', run: async () => { throw kitUserError('Pick a project first.'); } }]);
    const { jobId } = await enqueue('t.fail', {}, 'k2');
    await f.kit.drain();
    expect(await getJob(jobId)).toMatchObject({ status: 'failed', message: 'Pick a project first.' });
  });

  it('answers generateJSON per job and defaults to ai_off', async () => {
    f.kit.llm.on('dz.screen', () => llmOk({ possibleSideEffect: true }));
    const llm = getLlm();
    const base = { tier: 'fast' as const, system: 's', user: 'u', schema: {}, maxOutputTokens: 10 };
    expect(await llm.generateJSON({ job: 'dz.screen', ...base })).toMatchObject({ ok: true, data: { possibleSideEffect: true } });
    expect(await llm.generateJSON({ job: 'dz.extract', ...base })).toEqual({ ok: false, reason: 'ai_off' });
    expect(f.kit.llm.calls).toHaveLength(2);
  });

  it('seeds requests and comments, and removes only what it recorded', async () => {
    f.jira.addIssue({ key: 'SUP-1', created: '2026-12-01T00:00:00Z' });
    const sd = await getServiceDeskId('SUP');
    await withSeedTag('dz-sample', async () => {
      const key = await ensureRequest('dz:h1', sd, { requestTypeId: '1', summary: 'Question about my order' });
      expect(await ensureRequest('dz:h1', sd, { requestTypeId: '1', summary: 'again' })).toBe(key);
      await ensureComment('dz:h1:m2', 'dz:h1', "it's my husband, 64.");
    });
    expect(f.sql.rows('kit_seed_object')).toHaveLength(2);
    expect(await removeAll('dz-sample')).toEqual({ removed: 2 });
    expect(f.jira.issues.map((i) => i.key)).toEqual(['SUP-1']);
  });
});

describe('fake kvs', () => {
  it('copies values', async () => {
    const v = { a: 1 };
    await kvs().set('dz:x', v);
    v.a = 2;
    expect(await kvs().get('dz:x')).toEqual({ a: 1 });
  });
});

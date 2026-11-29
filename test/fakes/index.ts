/**
 * One call binds every platform adapter to a fresh fake. Use in `beforeEach`:
 *
 *   const f = setupFakes({ now: '2026-12-17T15:00:00Z' });
 *   f.jira.addIssue(...); f.kit.llm.on('dz.screen', ...); await f.kit.drain();
 */
import { setSiteIdProvider } from '../../src/platform/context';
import { setJiraClient } from '../../src/platform/jira';
import { bindKit } from '../../src/platform/kit';
import { setKvsClient } from '../../src/platform/kvs';
import { setSqlExecutor } from '../../src/platform/sql';
import { setNow } from '../../src/platform/time';
import { createFakeJira, type FakeJira } from './jira';
import { createFakeKit, type FakeKit } from './kit';
import { createFakeKvs, type FakeKvs } from './kvs';
import { createFakeSql, type FakeSql } from './sql';

export interface Fakes {
  jira: FakeJira;
  kit: FakeKit;
  kvs: FakeKvs;
  sql: FakeSql;
  siteId: string;
  /** Moves the pinned clock. */
  setNow(iso: string): void;
}

export function setupFakes(opts: { now?: string; siteId?: string } = {}): Fakes {
  let current = opts.now ?? '2026-12-17T15:00:00.000Z';
  const nowIso = () => current;
  const sql = createFakeSql();
  const jira = createFakeJira({ now: nowIso });
  const kvs = createFakeKvs();
  const kit = createFakeKit({ sql, jira, now: nowIso });
  const siteId = opts.siteId ?? 'site-test';
  bindKit(kit.api);
  setJiraClient(jira.client);
  setKvsClient(kvs);
  setSqlExecutor(sql.execute);
  setSiteIdProvider(() => siteId);
  setNow(() => new Date(current));
  return {
    jira,
    kit,
    kvs,
    sql,
    siteId,
    setNow(iso: string) {
      current = iso;
    },
  };
}

export { adf, createFakeJira } from './jira';
export { KIT_SEED_OBJECT_DDL, createFakeKit, llmFail, llmOk } from './kit';
export { createFakeKvs } from './kvs';
export { createFakeSql } from './sql';

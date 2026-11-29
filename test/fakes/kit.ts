/**
 * Fake of the whole kit surface (contract Parts 1 and 2) for tests. Bind it with
 * `bindKit(fake.api)`. Controls:
 *
 * - `llm.on(job, handler)`: answer `generateJSON` calls for one job name ('dz.screen',
 *   'dz.extract', 'dz.baseline', 'dz.careful'). Unhandled jobs return `{ ok: false, reason: 'ai_off' }`.
 *   `llm.calls` records every request. `llmOk(data)` builds a success result.
 * - `drain()`: runs queued jobs (and any they enqueue) to completion, step by step,
 *   saving state between steps like the real consumer. A step that throws is retried
 *   up to 3 attempts; a KitUserError fails the job at once with its message.
 * - `runEval` runs items in order and records the result for `lastEval`; `canRerun` is
 *   true while fewer than 2 runs of that set happened (the fake has one "day").
 * - Seed functions create objects in the optional fake Jira and record them in the
 *   fake SQL table `kit_seed_object`; `removeAll(tag)` deletes only recorded objects.
 */
import type * as Kit from '../../src/kit';
import type { KitApi } from '../../src/platform/kit';
import type { FakeJira } from './jira';
import type { FakeSql } from './sql';

type LlmHandler = (req: Kit.LlmRequest) => Kit.LlmResult<unknown> | Promise<Kit.LlmResult<unknown>>;

export interface FakeJobRecord {
  id: string;
  type: string;
  payload: unknown;
  idemKey: string;
  status: 'queued' | 'running' | 'done' | 'failed';
  step: number;
  total: number;
  message: string;
  state: unknown;
  attempts: number;
}

export interface FakeKit {
  api: KitApi;
  llm: {
    on(job: string, handler: LlmHandler): void;
    calls: Kit.LlmRequest[];
  };
  jobs: FakeJobRecord[];
  drain(): Promise<void>;
  evalRuns: Kit.EvalResult[];
  /** Hashes the fake reports on EvalResult. */
  evalHashes: { labelsHash: string; promptHash: string };
  migrationsRegistered: { name: string; ddl: string }[];
  seedTagNow(): string;
}

let usageModel = 'claude-haiku-5-5';

/** A success result with plausible usage numbers. */
export function llmOk<T>(data: T, model = usageModel, tokensIn = 1000, tokensOut = 100): Kit.LlmResult<T> {
  return {
    ok: true,
    data,
    usage: { provider: 'claude', model, tokensIn, tokensOut, costUsd: 0, cached: false, ms: 5 },
  };
}

export function llmFail(reason: Extract<Kit.LlmResult<unknown>, { ok: false }>['reason']): Kit.LlmResult<never> {
  return { ok: false, reason };
}

export function setFakeUsageModel(model: string): void {
  usageModel = model;
}

/**
 * The kit's own `kit_seed_object` DDL (src/kit/sql/migrations.ts, `kit_v1_seed_object`),
 * copied so the offline smoke script can use it without loading `@forge/sql`.
 * test/fakes/fakes.test.ts fails if it drifts from the synced kit.
 */
export const KIT_SEED_OBJECT_DDL = `CREATE TABLE IF NOT EXISTS kit_seed_object (
  id VARCHAR(36) PRIMARY KEY, seed_tag VARCHAR(64) NOT NULL, product VARCHAR(16) NOT NULL,
  type VARCHAR(32) NOT NULL, external_key VARCHAR(191) NOT NULL, object_id VARCHAR(64) NOT NULL,
  parent_key VARCHAR(191) NULL, seq INT NULL,
  created_at DATETIME(3) NOT NULL, UNIQUE KEY kit_seed_tag_ext (seed_tag, external_key),
  KEY kit_seed_parent (seed_tag, parent_key, seq)
)`;

class FakeKitUserError extends Error {
  constructor(message?: string) {
    super(message);
    this.name = 'KitUserError';
  }
}

export function createFakeKit(opts: { sql?: FakeSql; jira?: FakeJira; now?: () => string } = {}): FakeKit {
  const now = opts.now ?? (() => new Date().toISOString());
  const handlers = new Map<string, LlmHandler>();
  const calls: Kit.LlmRequest[] = [];
  const defs = new Map<string, Kit.JobStep<unknown, unknown>[]>();
  const jobs: FakeJobRecord[] = [];
  const evalRuns: Kit.EvalResult[] = [];
  const evalHashes = { labelsHash: 'fake-labels', promptHash: 'fake-prompt' };
  const migrationsRegistered: { name: string; ddl: string }[] = [];
  const seedMap = new Map<string, { type: string; objectId: string; tag: string; parent: string | null }>();
  const serviceDesks = new Map<string, string>();
  let seedTag = 'sample';
  let jobSeq = 1;
  let seedSeq = 1;

  async function seedTable(): Promise<void> {
    await opts.sql?.execute(KIT_SEED_OBJECT_DDL);
  }

  async function recordSeed(type: string, externalKey: string, objectId: string, parent: string | null) {
    seedMap.set(externalKey, { type, objectId, tag: seedTag, parent });
    await seedTable();
    // On Notice seeds only service requests and their comments, which the kit files as 'jsm'.
    const product = type === 'request' || type === 'comment' ? 'jsm' : 'jira';
    await opts.sql?.execute(
      'INSERT INTO kit_seed_object (id, seed_tag, product, type, external_key, object_id, parent_key, seq, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [`seed-${seedSeq}`, seedTag, product, type, externalKey, objectId, parent, seedSeq++, now()],
    );
  }

  function requireJira(): FakeJira {
    if (!opts.jira) throw new Error('fake kit: seeding needs a fake jira');
    return opts.jira;
  }

  const api: KitApi = {
    getLlm: () => ({
      async generateJSON<T>(req: Kit.LlmRequest): Promise<Kit.LlmResult<T>> {
        calls.push(structuredClone(req));
        const h = handlers.get(req.job);
        if (!h) return { ok: false, reason: 'ai_off' };
        return (await h(req)) as Kit.LlmResult<T>;
      },
    }),
    defineJob<P, S>(type: string, steps: Kit.JobStep<P, S>[]) {
      defs.set(type, steps as unknown as Kit.JobStep<unknown, unknown>[]);
    },
    async enqueue<P>(type: string, payload: P, idemKey: string) {
      const existing = jobs.find((j) => j.idemKey === idemKey);
      if (existing) return { jobId: existing.id };
      const steps = defs.get(type);
      const job: FakeJobRecord = {
        id: `job-${jobSeq++}`,
        type,
        payload: structuredClone(payload),
        idemKey,
        status: 'queued',
        step: 0,
        total: steps?.length ?? 0,
        message: '',
        state: undefined,
        attempts: 0,
      };
      jobs.push(job);
      return { jobId: job.id };
    },
    async getJob(jobId: string) {
      const j = jobs.find((x) => x.id === jobId);
      if (!j) return { status: 'failed', step: 0, total: 0, message: 'Job not found.' };
      return { status: j.status, step: j.step, total: j.total, message: j.message };
    },
    async reap() {
      return 0;
    },
    async runEval<I, L>(setId: string, items: { input: I; label: L }[], run: (i: I) => Promise<L>, score: Kit.Scorer<L>) {
      const pairs: { predicted: L | null; label: L }[] = [];
      for (const item of items) {
        let predicted: L | null = null;
        try {
          predicted = await run(item.input);
        } catch {
          predicted = null;
        }
        pairs.push({ predicted, label: item.label });
      }
      const result: Kit.EvalResult = {
        setId,
        n: items.length,
        metrics: score(pairs),
        labelsHash: evalHashes.labelsHash,
        promptHash: evalHashes.promptHash,
        ranAt: now(),
      };
      evalRuns.push(result);
      return result;
    },
    async lastEval(setId: string) {
      return [...evalRuns].reverse().find((r) => r.setId === setId) ?? null;
    },
    async canRerun(setId: string) {
      return evalRuns.filter((r) => r.setId === setId).length < 2;
    },
    async ensureProject(key: string, name: string) {
      const jira = requireJira();
      if (!jira.projects.some((p) => p.key === key)) jira.projects.push({ key, name });
      if (!seedMap.has(`project:${key}`)) await recordSeed('project', `project:${key}`, key, null);
      return key;
    },
    async ensureIssue(externalKey: string, fields: Kit.IssueFields) {
      const found = seedMap.get(externalKey);
      if (found) return found.objectId;
      const jira = requireJira();
      const n = jira.issues.filter((i) => i.fields.project.key === fields.projectKey).length + 1;
      const issue = jira.addIssue({
        key: `${fields.projectKey}-${n}`,
        summary: fields.summary,
        ...(fields.description === undefined ? {} : { description: fields.description }),
        created: now(),
        labels: fields.labels ?? [],
      });
      await recordSeed('issue', externalKey, issue.key, null);
      return issue.key;
    },
    async ensurePage(externalKey: string) {
      const found = seedMap.get(externalKey);
      if (found) return found.objectId;
      await recordSeed('page', externalKey, `page-${seedSeq}`, null);
      return seedMap.get(externalKey)!.objectId;
    },
    async ensureRequest(externalKey: string, serviceDeskId: string, fields: Kit.RequestFields) {
      const found = seedMap.get(externalKey);
      if (found) return found.objectId;
      const jira = requireJira();
      const projectKey = [...serviceDesks.entries()].find(([, id]) => id === serviceDeskId)?.[0];
      if (!projectKey) throw new Error(`fake kit: unknown service desk ${serviceDeskId}`);
      const n = jira.issues.filter((i) => i.fields.project.key === projectKey).length + 1;
      const labels = (fields.extra?.labels as string[] | undefined) ?? [];
      const issue = jira.addIssue({
        key: `${projectKey}-${n}`,
        summary: fields.summary,
        ...(fields.description === undefined ? {} : { description: fields.description }),
        created: now(),
        labels,
      });
      await recordSeed('request', externalKey, issue.key, null);
      return issue.key;
    },
    async removeAll(tag: string) {
      let removed = 0;
      const jira = opts.jira;
      for (const [externalKey, obj] of [...seedMap.entries()].reverse()) {
        if (obj.tag !== tag) continue;
        if (jira && (obj.type === 'request' || obj.type === 'issue')) {
          const idx = jira.issues.findIndex((i) => i.key === obj.objectId);
          if (idx >= 0) jira.issues.splice(idx, 1);
        }
        seedMap.delete(externalKey);
        await opts.sql?.execute('DELETE FROM kit_seed_object WHERE external_key = ?', [externalKey]);
        removed++;
      }
      return { removed };
    },
    async runInRovoAction<T>(fn: () => Promise<T>) {
      return fn();
    },
    KitUserError: FakeKitUserError,
    registerMigrations(m: { name: string; ddl: string }[]) {
      migrationsRegistered.push(...m);
    },
    async runMigrations(m: { name: string; ddl: string }[]) {
      for (const x of m) await opts.sql?.execute(x.ddl);
    },
    async withSeedTag<T>(tag: string, fn: () => Promise<T>) {
      const prev = seedTag;
      seedTag = tag;
      try {
        return await fn();
      } finally {
        seedTag = prev;
      }
    },
    async ensureSpace(key: string) {
      return key;
    },
    async getServiceDeskId(projectKey: string) {
      if (!serviceDesks.has(projectKey)) serviceDesks.set(projectKey, `sd-${projectKey}`);
      return serviceDesks.get(projectKey)!;
    },
    async ensureComment(externalKey: string, parentExternalKey: string, body: string, o?: { visibility?: 'public' | 'internal'; as?: 'app' | 'user' }) {
      const found = seedMap.get(externalKey);
      if (found) return found.objectId;
      const parent = seedMap.get(parentExternalKey);
      if (!parent) throw new Error(`fake kit: unknown parent ${parentExternalKey}`);
      const c = requireJira().addComment(parent.objectId, {
        text: body,
        created: now(),
        role: o?.as === 'user' ? 'agent' : 'app',
        public: (o?.visibility ?? 'public') === 'public',
      });
      await recordSeed('comment', externalKey, c.id, parentExternalKey);
      return c.id;
    },
    registerKitResolvers(resolver) {
      resolver.define('kit.getJob', async (req) => api.getJob(String((req.payload as { jobId?: string }).jobId ?? '')));
      // The real kit's LimitsInfo shape (src/kit/types.ts).
      resolver.define('kit.limits', async () => ({ aiOn: true, usedTokens: 0, dailyLimit: 400000, resetsAt: '2026-12-01T00:00:00.000Z' }));
    },
    async jobConsumer() {
      return undefined;
    },
    async reaperTrigger() {
      return undefined;
    },
    async installTrigger() {
      return undefined;
    },
  };

  async function runJob(job: FakeJobRecord): Promise<void> {
    const steps = defs.get(job.type);
    if (!steps) {
      job.status = 'failed';
      job.message = `No job type ${job.type}`;
      return;
    }
    job.total = steps.length;
    job.status = 'running';
    while (job.step < steps.length) {
      const step = steps[job.step]!;
      job.attempts++;
      try {
        job.state = await step.run({
          jobId: job.id,
          payload: job.payload,
          state: job.state,
          step: job.step,
          attempt: job.attempts,
          progress: async (message: string) => {
            job.message = message;
          },
        });
        job.step++;
        job.attempts = 0;
      } catch (err) {
        if (err instanceof FakeKitUserError) {
          job.status = 'failed';
          job.message = err.message;
          return;
        }
        if (job.attempts >= 3) {
          job.status = 'failed';
          job.message = 'Something went wrong.';
          return;
        }
      }
    }
    job.status = 'done';
  }

  return {
    api,
    llm: {
      on(job, handler) {
        handlers.set(job, handler);
      },
      calls,
    },
    jobs,
    async drain() {
      for (let guard = 0; guard < 10_000; guard++) {
        const next = jobs.find((j) => j.status === 'queued');
        if (!next) return;
        await runJob(next);
      }
      throw new Error('fake kit: drain did not settle');
    },
    evalRuns,
    evalHashes,
    migrationsRegistered,
    seedTagNow: () => seedTag,
  };
}

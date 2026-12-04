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
 *   `runOnly(jobId)` runs one job and leaves the jobs it queued waiting.
 * - `runEval` runs items in order and records the result for `lastEval`; `canRerun` is
 *   true until one run of that set happened (the fake has one "day"; the kit's default is 1).
 * - Seed functions create objects in the optional fake Jira and record them in the
 *   fake SQL table `kit_seed_object`; `removeAll(tag)` deletes only recorded objects.
 * - `limitsInfo` is what `limits()` and the `kit.limits` resolver return; `kit.setAiEnabled`
 *   (admins only, through the app's `isAdmin`) sets its `aiOn`.
 * - `enqueue` records `opts.owner` on the job; `kit.getJob` shows the message only to the
 *   owner or to whom the app's `canViewJob` allows, like the real kit.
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
  /** `opts.owner` as enqueue got it; null for a trigger's job or when left out. */
  owner: string | null;
}

export interface FakeKit {
  api: KitApi;
  llm: {
    on(job: string, handler: LlmHandler): void;
    calls: Kit.LlmRequest[];
  };
  jobs: FakeJobRecord[];
  drain(): Promise<void>;
  /** Runs one queued job to its end and leaves the jobs it queued waiting, like a busy queue. */
  runOnly(jobId: string): Promise<void>;
  evalRuns: Kit.EvalRun[];
  /** Hashes the fake reports on EvalRun when runEval is given none. */
  evalHashes: { labelsHash: string; promptHash: string };
  migrationsRegistered: { name: string; ddl: string }[];
  seedTagNow(): string;
  /** Today's AI use as the fake kit reports it. Tests change it in place. */
  limitsInfo: Kit.LimitsInfo;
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
  const evalRuns: Kit.EvalRun[] = [];
  const evalHashes = { labelsHash: 'fake-labels', promptHash: 'fake-prompt' };
  const migrationsRegistered: { name: string; ddl: string }[] = [];
  const seedMap = new Map<string, { type: string; objectId: string; tag: string; parent: string | null }>();
  const serviceDesks = new Map<string, string>();
  // The real kit's LimitsInfo shape (src/kit/types.ts), with On Notice's 400,000 limit.
  const limitsInfo: Kit.LimitsInfo = { aiOn: true, usedTokens: 0, dailyLimit: 400000, resetsAt: '2026-12-01T00:00:00.000Z' };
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
    async enqueue<P>(type: string, payload: P, idemKey: string, o?: Kit.EnqueueOptions) {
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
        owner: typeof o?.owner === 'string' && o.owner !== '' ? o.owner : null,
      };
      jobs.push(job);
      return { jobId: job.id };
    },
    async getJob(jobId: string) {
      const j = jobs.find((x) => x.id === jobId);
      if (!j) return { status: 'failed', step: 0, total: 0, message: 'Job not found.' };
      // Like the real kit (src/kit/jobs/index.ts readJob): the state the last finished step saved.
      return { status: j.status, step: j.step, total: j.total, message: j.message, ...(j.state !== undefined ? { state: structuredClone(j.state) } : {}) };
    },
    async runEval<I, L>(setId: string, items: { input: I; label: L }[], run: (i: I) => Promise<L>, score: Kit.Scorer<L>, o?: Kit.EvalOptions) {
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
      const result: Kit.EvalRun = {
        setId,
        n: items.length,
        metrics: score(pairs),
        labelsHash: o?.labelsHash ?? evalHashes.labelsHash,
        promptHash: o?.promptHash ?? evalHashes.promptHash,
        ranAt: now(),
        meta: { ...(o?.meta ?? {}) },
      };
      evalRuns.push(result);
      return result;
    },
    async lastEval(setId: string) {
      return [...evalRuns].reverse().find((r) => r.setId === setId) ?? null;
    },
    async canRerun(setId: string) {
      return evalRuns.filter((r) => r.setId === setId).length < 1;
    },
    async ensureRequest(externalKey: string, serviceDeskId: string, fields: Kit.RequestFields) {
      const found = seedMap.get(externalKey);
      if (found) return found.objectId;
      const jira = requireJira();
      const projectKey = [...serviceDesks.entries()].find(([, id]) => id === serviceDeskId)?.[0];
      if (!projectKey) throw new Error(`fake kit: unknown service desk ${serviceDeskId}`);
      const n = jira.issues.filter((i) => i.fields.project.key === projectKey).length + 1;
      // Real JSM answers 400 to a field the request type form lacks; the built-in forms have no
      // labels field ("The field 'labels' is not valid for this request type", cg26-build 2026-12-03).
      if (fields.extra && 'labels' in fields.extra) throw new Error('fake kit: create request failed (400): labels is not on the request form');
      const issue = jira.addIssue({
        key: `${projectKey}-${n}`,
        summary: fields.summary,
        ...(fields.description === undefined ? {} : { description: fields.description }),
        created: now(),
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
    registerKitResolvers(resolver, options = {}) {
      resolver.define('kit.getJob', async (req) => {
        const jobId = String((req.payload as { jobId?: string } | undefined)?.jobId ?? '');
        const status = await api.getJob(jobId);
        const j = jobs.find((x) => x.id === jobId);
        if (!j) return status;
        const caller = (req.context as { accountId?: string } | undefined)?.accountId;
        const owns = caller !== undefined && j.owner !== null && caller === j.owner;
        const allowed = owns || (options.canViewJob ? (await options.canViewJob(req, { jobId, type: j.type, owner: j.owner })) === true : false);
        // The real kit's progress-only reply (JOB_STATUS_ONLY_MESSAGES) for anyone else.
        if (!allowed) return { status: status.status, step: status.step, total: status.total, message: 'Working on it.' };
        // Like the real kit: the saved state goes to an allowed caller once the job is done.
        if (j.status === 'done') return status;
        return { status: status.status, step: status.step, total: status.total, message: status.message };
      });
      resolver.define('kit.limits', async () => ({ ...limitsInfo }));
      resolver.define('kit.setAiEnabled', async (req) => {
        const enabled = (req.payload as { enabled?: unknown } | undefined)?.enabled;
        if (typeof enabled !== 'boolean') return { ok: false };
        // The real kit defaults to a site-admin check; the fake needs the app's isAdmin.
        const allowed = options.isAdmin ? await Promise.resolve(options.isAdmin(req)).catch(() => false) : false;
        if (!allowed) return { ok: false };
        limitsInfo.aiOn = enabled;
        return { ok: true, aiOn: limitsInfo.aiOn };
      });
    },
    async limits() {
      return { ...limitsInfo };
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
    async runOnly(jobId: string) {
      const job = jobs.find((j) => j.id === jobId);
      if (!job || job.status !== 'queued') throw new Error(`fake kit: no queued job ${jobId}`);
      await runJob(job);
    },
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
    limitsInfo,
  };
}

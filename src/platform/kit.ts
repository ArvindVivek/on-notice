/**
 * The thin adapter in front of the shared kit. App code imports kit functions from here,
 * never from `../kit`, so tests bind `test/fakes/kit.ts` and never load the kit's
 * runtime or `@forge/*`. `src/runtime.ts` binds the real kit at handler load.
 * Signatures match the kit contract (Parts 1 and 2) exactly.
 */
import type * as Kit from '../kit';

export type {
  EnqueueOptions,
  EvalResult,
  JobInfo,
  JobStep,
  JobStepContext,
  JsonSchema,
  KitResolverOptions,
  KitResolverRequest,
  LimitsInfo,
  LlmRequest,
  LlmResult,
  LlmUsage,
  ModelTier,
  RequestFields,
  IssueFields,
  Scorer,
} from '../kit';

/**
 * The part of the kit the app calls. Narrowed from `typeof Kit` so the test fake implements only
 * what the app uses, and a new kit export does not break the fake.
 */
export type KitApi = Pick<
  typeof Kit,
  | 'getLlm'
  | 'defineJob'
  | 'enqueue'
  | 'getJob'
  | 'runEval'
  | 'lastEval'
  | 'canRerun'
  | 'ensureRequest'
  | 'ensureComment'
  | 'removeAll'
  | 'withSeedTag'
  | 'getServiceDeskId'
  | 'runInRovoAction'
  | 'registerMigrations'
  | 'runMigrations'
  | 'registerKitResolvers'
  | 'limits'
  | 'KitUserError'
>;

/**
 * True for the MySQL duplicate-key error as `@forge/sql` really throws it: `code` is
 * 'SQL_EXECUTION_ERROR', the message is "Unknown SQL execution error", and the MySQL detail sits
 * under `context.debug` (`ER_DUP_ENTRY`, errno 1062; seen live on cg26-build, 2026-12-04).
 */
export function isForgeDuplicateKey(e: unknown): boolean {
  const debug = (e as { context?: { debug?: { code?: unknown; errno?: unknown } } } | null)?.context?.debug;
  return debug?.code === 'ER_DUP_ENTRY' || debug?.errno === 1062;
}

/**
 * Temporary shim for a kit v0.1.1 bug: its `isDuplicateKeyError` (src/kit/internal/sql.ts) does not
 * read `context.debug`, so `enqueue` throws on a key it has already seen instead of returning the
 * existing job. That stopped every Sweep after the first one in a UTC hour. On that error this looks
 * the job up by its stored key (`findId` gets the raw key; src/runtime.ts applies the kit's hashing
 * rule). Remove when a kit release reads `context.debug`.
 */
// TODO(kit 0.1.2): delete this shim and isForgeDuplicateKey once kit enqueue handles context.debug.
export function dupSafeEnqueue(
  inner: KitApi['enqueue'],
  findId: (idemKey: string) => Promise<string | null>,
): KitApi['enqueue'] {
  return async (type, payload, idemKey, opts) => {
    try {
      return await inner(type, payload, idemKey, opts);
    } catch (e) {
      if (!isForgeDuplicateKey(e)) throw e;
      const jobId = await findId(idemKey);
      if (jobId) return { jobId };
      throw e;
    }
  };
}

let bound: KitApi | null = null;

/** Called once by src/runtime.ts (real kit) or by a test (fake kit). */
export function bindKit(impl: KitApi): void {
  bound = impl;
}

function kit(): KitApi {
  if (!bound) throw new Error('kit adapter used before bindKit()');
  return bound;
}

export const getLlm: KitApi['getLlm'] = () => kit().getLlm();
export const defineJob: KitApi['defineJob'] = (type, steps) => kit().defineJob(type, steps);
export const enqueue: KitApi['enqueue'] = (type, payload, idemKey, opts) => kit().enqueue(type, payload, idemKey, opts);
export const getJob: KitApi['getJob'] = (jobId) => kit().getJob(jobId);
export const runEval: KitApi['runEval'] = (setId, items, run, score, opts) => kit().runEval(setId, items, run, score, opts);
export const lastEval: KitApi['lastEval'] = (setId) => kit().lastEval(setId);
export const canRerun: KitApi['canRerun'] = (setId) => kit().canRerun(setId);
export const ensureRequest: KitApi['ensureRequest'] = (externalKey, serviceDeskId, fields) =>
  kit().ensureRequest(externalKey, serviceDeskId, fields);
export const ensureComment: KitApi['ensureComment'] = (externalKey, parentExternalKey, body, opts) =>
  kit().ensureComment(externalKey, parentExternalKey, body, opts);
export const removeAll: KitApi['removeAll'] = (seedTag) => kit().removeAll(seedTag);
export const withSeedTag: KitApi['withSeedTag'] = (tag, fn) => kit().withSeedTag(tag, fn);
export const getServiceDeskId: KitApi['getServiceDeskId'] = (projectKey) => kit().getServiceDeskId(projectKey);
export const runInRovoAction: KitApi['runInRovoAction'] = (fn) => kit().runInRovoAction(fn);
export const registerMigrations: KitApi['registerMigrations'] = (m) => kit().registerMigrations(m);
export const runMigrations: KitApi['runMigrations'] = (m) => kit().runMigrations(m);
export const registerKitResolvers: KitApi['registerKitResolvers'] = (resolver, opts) => kit().registerKitResolvers(resolver, opts);
/** Today's AI use for this installation: the same numbers `kit.limits` gives the UI. */
export const limits: KitApi['limits'] = () => kit().limits();

/** A job failure whose message the kit shows to the person (C10). Keep the message plain. */
export function kitUserError(message: string): Error {
  return new (kit().KitUserError)(message);
}

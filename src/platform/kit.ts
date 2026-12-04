/**
 * The thin adapter in front of the shared kit. App code imports kit functions from here,
 * never from `../kit`, so tests bind `test/fakes/kit.ts` and never load the kit's
 * runtime or `@forge/*`. `src/runtime.ts` binds the real kit at handler load.
 * Signatures match the kit contract (Parts 1 and 2) exactly.
 */
import type * as Kit from '../kit';

export type {
  AccountRef,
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
  PrivacyAdapter,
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

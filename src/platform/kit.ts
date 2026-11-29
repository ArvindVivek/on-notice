/**
 * The thin adapter in front of the shared kit. App code imports kit functions from here,
 * never from `../kit`, so tests bind `test/fakes/kit.ts` and never load the kit's
 * runtime or `@forge/*`. `src/runtime.ts` binds the real kit at handler load.
 * Signatures match the kit contract (Parts 1 and 2) exactly.
 */
import type * as Kit from '../kit';

export type {
  EvalResult,
  JobStep,
  JobStepContext,
  JsonSchema,
  LlmRequest,
  LlmResult,
  LlmUsage,
  ModelTier,
  RequestFields,
  IssueFields,
  Scorer,
} from '../kit';

/** Everything the kit exports that the app may call. */
export type KitApi = typeof Kit;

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
export const enqueue: KitApi['enqueue'] = (type, payload, idemKey) => kit().enqueue(type, payload, idemKey);
export const getJob: KitApi['getJob'] = (jobId) => kit().getJob(jobId);
export const runEval: KitApi['runEval'] = (setId, items, run, score) => kit().runEval(setId, items, run, score);
export const lastEval: KitApi['lastEval'] = (setId) => kit().lastEval(setId);
export const canRerun: KitApi['canRerun'] = (setId) => kit().canRerun(setId);
export const ensureProject: KitApi['ensureProject'] = (key, name, type) => kit().ensureProject(key, name, type);
export const ensureIssue: KitApi['ensureIssue'] = (externalKey, fields) => kit().ensureIssue(externalKey, fields);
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
export const registerKitResolvers: KitApi['registerKitResolvers'] = (resolver) => kit().registerKitResolvers(resolver);

/** A job failure whose message the kit shows to the person (C10). Keep the message plain. */
export function kitUserError(message: string): Error {
  return new (kit().KitUserError)(message);
}

/**
 * Who may use the kit's own resolver keys (kit v0.1.0 `registerKitResolvers` options), for
 * both screens:
 * - `kit.setAiEnabled` (the Settings "Use AI" switch): the same people who may change the
 *   settings, a Jira admin or a project admin on the configured project. The kit's default
 *   is Jira admins only, which would leave a project admin who can edit everything else with
 *   a switch that always fails.
 * - `kit.getJob` full state: the kit shows it to the job's owner. On top of that, any On
 *   Notice admin may follow a quality run or a sample-data run another admin started, so the
 *   Check quality and Settings pages work for every admin. A Sweep stays owner-only: its
 *   saved state lists request keys, and the Sweep is open to people who are not admins.
 */
import { EVAL_JOB } from '../jobs/evalJob';
import { EXTRACT_JOB } from '../jobs/extractJob';
import { SCREEN_JOB } from '../jobs/screenJob';
import { SEED_JOB } from '../jobs/seedJob';
import { canAdministerOnNotice } from '../jira/access';
import type { KitResolverOptions } from '../platform/kit';
import { getSettings } from '../store/settings';

/** Job types any On Notice admin may follow in full, whoever started them. */
export const ADMIN_VIEWABLE_JOBS: ReadonlySet<string> = new Set([EVAL_JOB, SEED_JOB]);

/**
 * What the browser may see of a finished screen or extract job: the outcome only (kit C10,
 * `stateFor`). Their saved state holds the new case and the extracted quotes, which are request
 * content read as the app. The other types keep their state: the sweep keeps counts, the eval
 * and sample-data runs hold the app's own results and sample keys.
 */
function outcomeOnly(_req: unknown, _job: unknown, state: unknown): unknown {
  const outcome = (state as { outcome?: unknown } | null | undefined)?.outcome;
  return typeof outcome === 'string' ? { outcome } : undefined;
}

export const STATE_FILTERS: Record<string, typeof outcomeOnly> = { [SCREEN_JOB]: outcomeOnly, [EXTRACT_JOB]: outcomeOnly };

async function isOnNoticeAdmin(): Promise<boolean> {
  const { projectKey } = await getSettings();
  return canAdministerOnNotice(projectKey ? [projectKey] : []);
}

export const kitResolverOptions: KitResolverOptions = {
  isAdmin: () => isOnNoticeAdmin(),
  canViewJob: async (_req, job) => ADMIN_VIEWABLE_JOBS.has(job.type) && (await isOnNoticeAdmin()),
  stateFor: STATE_FILTERS,
};

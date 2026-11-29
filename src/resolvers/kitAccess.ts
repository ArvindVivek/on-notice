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
import { SEED_JOB } from '../jobs/seedJob';
import { canAdministerOnNotice } from '../jira/access';
import type { KitResolverOptions } from '../platform/kit';
import { getSettings } from '../store/settings';

/** Job types any On Notice admin may follow in full, whoever started them. */
export const ADMIN_VIEWABLE_JOBS: ReadonlySet<string> = new Set([EVAL_JOB, SEED_JOB]);

async function isOnNoticeAdmin(): Promise<boolean> {
  const { projectKey } = await getSettings();
  return canAdministerOnNotice(projectKey ? [projectKey] : []);
}

export const kitResolverOptions: KitResolverOptions = {
  isAdmin: () => isOnNoticeAdmin(),
  canViewJob: async (_req, job) => ADMIN_VIEWABLE_JOBS.has(job.type) && (await isOnNoticeAdmin()),
};

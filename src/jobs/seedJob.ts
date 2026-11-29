/**
 * `dz.seed` (design 2.6): 1 ensure the requests and comments, 2 write the demo timeline
 * (judges' sites only). Each step is idempotent, so a retry resumes safely. This job never
 * enqueues `dz.eval` (one eval costs about 220,000 of the 400,000 daily tokens) and never
 * screens a sample request (triggers skip the `dz-sample` tag; the Sweep finds them).
 */
import { nowIso } from '../platform/time';
import { defineJob, enqueue, kitUserError } from '../platform/kit';
import { seedRequests, writeTimelines } from '../seed/seeder';
import { getSettings } from '../store/settings';

export const SEED_JOB = 'dz.seed';

/** `demoTimeline` is true when Settings "Sample dates" is "shifted". */
export interface SeedJobInput {
  demoTimeline: boolean;
  skipExternalKeys?: string[];
}

interface SeedJobState {
  issueKeys: Record<string, string>;
}

/** Called once at handler load by src/jobs/register.ts, after the kit is bound. */
export function registerSeedJob(): void {
  defineJob<SeedJobInput, SeedJobState>(SEED_JOB, [
    {
      name: 'ensure-requests',
      async run(ctx) {
        const { projectKey } = await getSettings();
        if (!projectKey) throw kitUserError('Choose a project in Settings before adding sample data.');
        await ctx.progress('Adding sample requests');
        const { issueKeys } = await seedRequests(projectKey, {
          skipExternalKeys: ctx.payload.skipExternalKeys ?? [],
          demoTimeline: ctx.payload.demoTimeline,
        });
        return { issueKeys };
      },
    },
    {
      name: 'write-timelines',
      async run(ctx) {
        const issueKeys = ctx.state?.issueKeys ?? {};
        if (ctx.payload.demoTimeline) {
          await ctx.progress('Setting sample dates');
          await writeTimelines(issueKeys);
        }
        return { issueKeys };
      },
    },
  ]);
}

/**
 * Starts a seed run. Re-running is safe: every kit call is idempotent by seed key. `owner` is
 * the admin who clicked (the kit shows the job's full progress only to its owner and to the
 * admins `canViewJob` lets in, src/resolvers/kitAccess.ts).
 */
export function enqueueSeed(input: SeedJobInput, owner: string | null): Promise<{ jobId: string }> {
  return enqueue(SEED_JOB, input, `seed:${nowIso()}`, { owner });
}

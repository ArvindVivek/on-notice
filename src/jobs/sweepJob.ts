/**
 * `dz.sweep` (design 2.6): 1 JQL `project = <key> AND created >= -30d ORDER BY created
 * ASC`, paged, at most SWEEP_MAX_REQUESTS → 2 enqueue `dz.screen` for each with the same
 * idempotency key the triggers use, so a request a trigger already screened is not
 * screened twice. Sample requests are included: the triggers skip them, and the sweep is
 * what finds them.
 *
 * The trigger key names the newest message a trigger saw: the latest comment not written
 * by the app (the comment trigger skips app comments), else 'desc'.
 */
import { SWEEP_MAX_REQUESTS } from '../config';
import { fetchAllComments } from '../jira/comments';
import { siteId } from '../platform/context';
import { jiraOk } from '../platform/jira';
import { defineJob, enqueue, kitUserError } from '../platform/kit';
import { kvs } from '../platform/kvs';
import { nowIso } from '../platform/time';
import { getSettings } from '../store/settings';
import { enqueueScreen } from './screenJob';

export const SWEEP_JOB = 'dz.sweep';

/** Jira's page size on the enhanced search route; 100 keeps a 200-request sweep to 2 calls. */
const SEARCH_PAGE_SIZE = 100;

export type SweepJobInput = Record<string, never>;

export interface SweepJobState {
  issues: { id: string; key: string }[];
  /** True when the project had more matching requests than the cap. */
  capped: boolean;
  screenJobIds?: string[];
}

/** What a resolver needs for progress (finished child jobs / total) and the result list. */
export interface SweepRun {
  screenJobIds: string[];
  issueKeys: string[];
  capped: boolean;
  startedAt: string;
}

/** One sweep per site per UTC hour: `sweep:<siteId>:<yyyy-mm-dd-hh>`. */
export function sweepKey(site: string, atIso: string): string {
  return `sweep:${site}:${atIso.slice(0, 10)}-${atIso.slice(11, 13)}`;
}

export function sweepRunKey(jobId: string): string {
  return `dz:sweep:${jobId}`;
}

/** `owner` is the person who started the Sweep; only they see its progress (the kit's default). */
export function enqueueSweep(owner: string | null): Promise<{ jobId: string }> {
  return enqueue<SweepJobInput>(SWEEP_JOB, {}, sweepKey(siteId(), nowIso()), { owner });
}

/** The child screen jobs of one sweep, or null before step 2 has run. */
export async function getSweepRun(jobId: string): Promise<SweepRun | null> {
  return (await kvs().get<SweepRun>(sweepRunKey(jobId))) ?? null;
}

interface SearchPage {
  issues?: { id: string; key: string }[];
  nextPageToken?: string;
}

/** The newest message id a trigger would have keyed on. */
async function latestTriggerSegmentId(issueId: string): Promise<string> {
  const comments = await fetchAllComments(issueId);
  const fromPeople = comments.filter((c) => c.author?.accountType !== 'app');
  const last = fromPeople[fromPeople.length - 1];
  return last ? String(last.id) : 'desc';
}

export function registerSweepJob(): void {
  defineJob<SweepJobInput, SweepJobState>(SWEEP_JOB, [
    {
      name: 'find-requests',
      async run(ctx) {
        const { projectKey } = await getSettings();
        if (!projectKey) throw kitUserError('Choose a project in Settings before running a sweep.');
        await ctx.progress('Finding requests from the last 30 days');
        const jql = `project = "${projectKey}" AND created >= -30d ORDER BY created ASC`;
        const issues: { id: string; key: string }[] = [];
        let nextPageToken: string | undefined;
        let capped = false;
        do {
          const page = (await jiraOk({
            as: 'app',
            method: 'POST',
            path: '/rest/api/3/search/jql',
            body: {
              jql,
              maxResults: Math.min(SEARCH_PAGE_SIZE, SWEEP_MAX_REQUESTS - issues.length),
              fields: ['created'],
              ...(nextPageToken ? { nextPageToken } : {}),
            },
          })) as SearchPage | null;
          for (const i of page?.issues ?? []) issues.push({ id: String(i.id), key: i.key });
          nextPageToken = page?.nextPageToken;
          if (issues.length >= SWEEP_MAX_REQUESTS) {
            capped = nextPageToken !== undefined || issues.length > SWEEP_MAX_REQUESTS;
            break;
          }
        } while (nextPageToken);
        return { issues: issues.slice(0, SWEEP_MAX_REQUESTS), capped };
      },
    },
    {
      name: 'start-screens',
      async run(ctx) {
        const s = ctx.state!;
        const screenJobIds: string[] = [];
        for (const [n, issue] of s.issues.entries()) {
          if (n % 20 === 0) await ctx.progress(`Queuing checks: ${n} of ${s.issues.length}`);
          const segmentId = await latestTriggerSegmentId(issue.id);
          const { jobId } = await enqueueScreen(issue, segmentId, null);
          screenJobIds.push(jobId);
        }
        const run: SweepRun = {
          screenJobIds,
          issueKeys: s.issues.map((i) => i.key),
          capped: s.capped,
          startedAt: nowIso(),
        };
        await kvs().set(sweepRunKey(ctx.jobId), run);
        return { ...s, screenJobIds };
      },
    },
  ]);
}

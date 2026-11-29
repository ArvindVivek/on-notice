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

/**
 * Counts only. `kit.getJob` hands a job's state to its owner (and to anyone `canViewJob`
 * allows), but the search runs with app permissions, so it can find requests the owner
 * cannot browse. The issue list goes to KVS instead (`sweepFoundKey`, then `sweepRunKey`),
 * and `sweepResult` filters it by what the caller can browse.
 */
export interface SweepJobState {
  found: number;
  /** True when the project had more matching requests than the cap. */
  capped: boolean;
  queued?: number;
}

/**
 * What `sweepResult` needs for progress (finished checks / total) and the result list.
 * The two lists are in the same order: `screenJobIds[i]` checks `issueKeys[i]`. This job is
 * done as soon as the checks are queued; they finish later, one kit job each.
 */
export interface SweepRun {
  screenJobIds: string[];
  issueKeys: string[];
  capped: boolean;
  startedAt: string;
}

/**
 * How the check of one request in a run ended: `.` not finished yet, `c` checked, `w`
 * saved for the hourly recheck (AI was unavailable), `f` the check gave up.
 */
export type SweepMark = '.' | 'c' | 'w' | 'f';

/** One sweep per site per UTC hour: `sweep:<siteId>:<yyyy-mm-dd-hh>`. */
export function sweepKey(site: string, atIso: string): string {
  return `sweep:${site}:${atIso.slice(0, 10)}-${atIso.slice(11, 13)}`;
}

export function sweepRunKey(jobId: string): string {
  return `dz:sweep:${jobId}`;
}

/**
 * KVS: one SweepMark per request of a run, in the run's order, as one string. A finished
 * check never changes, so `sweepResult` saves what it learned here and the next read asks
 * the kit only about the checks still open. Status letters only, never issue data.
 */
export function sweepMarksKey(jobId: string): string {
  return `dz:sweepMarks:${jobId}`;
}

/** Step 1's search result, read by step 2. Never part of the job state (see SweepJobState). */
export function sweepFoundKey(jobId: string): string {
  return `dz:sweepFound:${jobId}`;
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
        const kept = issues.slice(0, SWEEP_MAX_REQUESTS);
        await kvs().set(sweepFoundKey(ctx.jobId), kept);
        return { found: kept.length, capped };
      },
    },
    {
      name: 'start-screens',
      async run(ctx) {
        const s = ctx.state!;
        const found = await kvs().get<{ id: string; key: string }[]>(sweepFoundKey(ctx.jobId));
        // A retry after the list was already moved into the run record: nothing left to do.
        const done = found === undefined ? await getSweepRun(ctx.jobId) : null;
        if (done) return { ...s, queued: done.screenJobIds.length };
        const issues = found ?? [];
        const screenJobIds: string[] = [];
        for (const [n, issue] of issues.entries()) {
          // The Sweep page shows this line as its headline, so it is in the page's own plain words.
          if (n % 20 === 0) await ctx.progress(`Starting the checks: ${n} of ${issues.length} requests`);
          const segmentId = await latestTriggerSegmentId(issue.id);
          const { jobId } = await enqueueScreen(issue, segmentId, null);
          screenJobIds.push(jobId);
        }
        const run: SweepRun = {
          screenJobIds,
          issueKeys: issues.map((i) => i.key),
          capped: s.capped,
          startedAt: nowIso(),
        };
        await kvs().set(sweepRunKey(ctx.jobId), run);
        await kvs().delete(sweepFoundKey(ctx.jobId));
        return { ...s, queued: screenJobIds.length };
      },
    },
  ]);
}

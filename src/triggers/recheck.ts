/**
 * The hourly recheck (manifest scheduled trigger `dz-recheck`), the only scheduled path
 * that spends AI. It screens the requests in dz_recheck again, the ones the AI could not
 * check (daily limit, AI switched off, provider error), oldest first:
 *
 * - Nothing runs while AI is off (`limits().aiOn`: the Use AI switch or no provider).
 * - It starts at most RECHECK_MAX_PER_RUN screens, and only while the day's tokens left,
 *   after RECHECK_RESERVE_TOKENS, cover RECHECK_TOKENS_PER_REQUEST more. During a day that
 *   hit its cap nothing is left, so the line moves after the limit resets (UTC midnight).
 * - Each screen is the normal `dz.screen` job, owned by no one. Its publish step takes the
 *   request out of the line, or puts it back with a new time if the AI is unavailable again.
 * - The idempotency key carries the mark's latest time, so an hourly run never starts a
 *   second job for a mark whose job is still queued. A job that failed outright (the request
 *   can no longer be read) takes its mark out of the line instead of blocking it forever.
 */
import { RECHECK_MAX_PER_RUN, RECHECK_RESERVE_TOKENS, RECHECK_TOKENS_PER_REQUEST } from '../config';
import { SCREEN_JOB, type ScreenJobInput } from '../jobs/screenJob';
import { enqueue, getJob, limits } from '../platform/kit';
import { clearRecheckMark, oldestRecheckMarks, type RecheckMark } from '../store/recheck';

export type RecheckStop = 'ai-off' | 'cap' | 'done';

export interface RecheckResult {
  queued: string[];
  stopped: RecheckStop;
}

export function recheckKey(m: RecheckMark): string {
  return `recheck:${m.issueId}:${m.lastAt}`;
}

export async function runRecheck(): Promise<RecheckResult> {
  const queued: string[] = [];
  const l = await limits();
  if (!l.aiOn) return { queued, stopped: 'ai-off' };
  let left = l.dailyLimit - l.usedTokens - RECHECK_RESERVE_TOKENS;

  for (const mark of await oldestRecheckMarks(RECHECK_MAX_PER_RUN)) {
    if (left < RECHECK_TOKENS_PER_REQUEST) return { queued, stopped: 'cap' };
    const { jobId } = await enqueue<ScreenJobInput>(SCREEN_JOB, { issueId: mark.issueId, issueKey: mark.issueKey, recheckAt: mark.lastAt }, recheckKey(mark), {
      owner: null,
    });
    const job = await getJob(jobId);
    if (job.status === 'failed') {
      console.warn(`[on-notice] recheck: the screen of ${mark.issueKey} failed; taking it out of the recheck line`);
      await clearRecheckMark(mark.issueId);
      continue;
    }
    // Queued, running or done: either way this hour's budget is counted for it.
    left -= RECHECK_TOKENS_PER_REQUEST;
    queued.push(mark.issueKey);
  }
  return { queued, stopped: 'done' };
}

/** The scheduled trigger handler. Errors go to the log; the next hour tries again. */
export async function recheckTrigger(): Promise<void> {
  try {
    const res = await runRecheck();
    if (res.queued.length > 0 || res.stopped === 'cap') {
      console.log(`[on-notice] recheck: queued ${res.queued.length}, stopped: ${res.stopped}`);
    }
  } catch (e) {
    console.error('[on-notice] recheck failed', e);
  }
}

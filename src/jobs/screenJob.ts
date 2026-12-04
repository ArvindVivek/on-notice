/**
 * `dz.screen` (design 2.6): load the whole thread, stop early when nothing changed, run
 * the cheap `screen` call, then record the result. Each step returns its state, so a
 * retry resumes after the last finished step and never repeats the AI call once a later
 * step has started.
 *
 * Outcomes:
 * - `unchanged`: a case exists with the same segments hash. No AI call, no writes.
 * - `re-extract`: a case exists, is not `not-a-case`, and the thread changed. The extract
 *   updates it directly; a second screen would only cost tokens, and a fresh `flagged`
 *   upsert would wrongly reset a `valid` case to `possible`.
 * - `flagged`: no case yet. Insert one (`possible`), audit `flagged`, write the `dayzero`
 *   property, enqueue `dz.extract`. A `not-a-case` request flagged again also enqueues the
 *   extract, which decides whether it reopens (rules.ts rule 5).
 * - `clear`: not flagged. With no case, write `dayzero.checkedAt`.
 * - `not-checked`: the AI was unavailable (`cap_reached`, `ai_off`, `provider_error`). No
 *   property and no case. The request goes into dz_recheck (src/store/recheck.ts): the
 *   panel shows its limit state, and the hourly recheck screens it again once the AI is
 *   back, oldest first. The next comment or a sweep also tries again. Every other outcome
 *   takes the request out of dz_recheck. A `timeout` throws instead, so the kit retries the step;
 *   so does `cap_reached` before the last try (src/jobs/retry.ts: the kit also says it when
 *   its spend lock is busy).
 * `refused` and `invalid_output` never reach here as failures: `screen()` turns them into
 * "flagged, a person should look" (fail toward flagging).
 */
import type { CaseRecord, LlmFailReason } from '../domain/types';
import { evaluate } from '../domain/rules';
import { screen } from '../ai/screen';
import { loadSegments } from '../jira/segments';
import { setCaseProperty, setCheckedAt } from '../jira/properties';
import { APP_ACTOR } from '../platform/context';
import { defineJob, enqueue, getJob } from '../platform/kit';
import { nowIso } from '../platform/time';
import { appendAudit } from '../store/audit';
import { clearRecheckMark, markForRecheck } from '../store/recheck';
import { rowId } from '../store/sqlValues';
import { getCase, upsertCase } from '../store/cases';
import { getSettings } from '../store/settings';
import { enqueueExtract, segmentsHash } from './extractJob';
import { shouldRetryStep } from './retry';

export const SCREEN_JOB = 'dz.screen';

/**
 * The key travels with the id because loadSegments does not return it, and dz_case and
 * the issue properties are keyed by it. Both the trigger event and the sweep search
 * already have it, so this costs no Jira call.
 */
export interface ScreenJobInput {
  issueId: string;
  issueKey: string;
  /** Set by the hourly recheck: the mark's time, so a retried extract gets a fresh job key. */
  recheckAt?: string;
}

export type ScreenOutcome = 'unchanged' | 're-extract' | 'flagged' | 'clear' | 'not-checked';

export interface ScreenJobState {
  outcome: ScreenOutcome;
  segmentsHash: string;
  /** True when a dz_case row existed before this job. */
  hadCase: boolean;
  /** `flagged` only: the new case, built in step 1 where the segments are loaded. */
  record?: CaseRecord;
  model?: string;
  tokens?: number;
  /** `not-checked` only. */
  failReason?: LlmFailReason;
  /**
   * `flagged` and `re-extract` only, set by the last step: the extract this screen started.
   * A sweep's result reads it to know when the whole check of a request has finished.
   */
  extractJobId?: string;
}

// segmentsHash lives in extractJob.ts (both jobs need it; this keeps the import one-way).
export { segmentsHash };

/** The idempotency key every caller shares: 'desc' on create, the comment id on a comment. */
export function screenKey(issueId: string, segmentId: string): string {
  return `screen:${issueId}:${segmentId}`;
}

/**
 * `owner` is the person who pressed Check now in the panel (who then sees its progress);
 * triggers, the Sweep and the daily recheck pass null.
 */
export function enqueueScreen(issue: { id: string; key: string }, segmentId: string, owner: string | null): Promise<{ jobId: string }> {
  return enqueue<ScreenJobInput>(SCREEN_JOB, { issueId: issue.id, issueKey: issue.key }, screenKey(issue.id, segmentId), { owner });
}

export function registerScreenJob(): void {
  defineJob<ScreenJobInput, ScreenJobState>(SCREEN_JOB, [
    {
      name: 'screen',
      async run(ctx) {
        const { issueId, issueKey } = ctx.payload;
        const loaded = await loadSegments(issueId);
        const hash = segmentsHash(loaded.segments);
        const existing = await getCase(issueKey);
        const base = { segmentsHash: hash, hadCase: existing !== null };
        if (existing && existing.segmentsHash === hash) return { ...base, outcome: 'unchanged' };
        if (existing && existing.status !== 'not-a-case') return { ...base, outcome: 're-extract' };
        // Nothing to read: no description and no comments.
        if (loaded.segments.length === 0) return { ...base, outcome: 'clear' };

        await ctx.progress('Checking the request');
        const settings = await getSettings();
        const res = await screen(loaded.segments, settings.products);
        if (!res.ok) {
          if (shouldRetryStep(res.reason, ctx.attempt)) throw new Error(`screen ${res.reason}; the kit retries this step`);
          return { ...base, outcome: 'not-checked', failReason: res.reason };
        }
        if (!res.flagged) return { ...base, outcome: 'clear' };
        if (existing) return { ...base, outcome: 're-extract', model: res.model, tokens: res.tokens };

        const flaggedAt = nowIso();
        const { body, status } = evaluate({ segments: loaded.segments, extract: null, settings, prior: null, flaggedAt });
        // rules.ts leaves these to the caller: the verified screen quotes and the model that flagged it.
        body.screenQuotes = res.quotes;
        body.models = { screen: res.model };
        const record: CaseRecord = {
          id: issueId,
          issueKey,
          projectKey: loaded.projectKey,
          summary: loaded.summary,
          mode: settings.mode,
          productType: settings.productType,
          status,
          dayZeroAt: null,
          dueDate: null,
          dueIfSerious: null,
          flaggedAt,
          // Empty until an extract succeeds, so the early stop never skips a missing extract.
          segmentsHash: '',
          body,
          seedTag: loaded.seedTag,
          updatedAt: flaggedAt,
        };
        return { ...base, outcome: 'flagged', record, model: res.model, tokens: res.tokens };
      },
    },
    {
      name: 'record',
      async run(ctx) {
        const s = ctx.state!;
        // The existence check keeps a retry of this step from writing a second case or audit row.
        if (s.outcome === 'flagged' && s.record && !(await getCase(ctx.payload.issueKey))) {
          await upsertCase(s.record);
          await appendAudit({
            id: rowId(ctx.jobId, 'flagged'),
            issueKey: ctx.payload.issueKey,
            at: s.record.flaggedAt,
            actor: APP_ACTOR,
            action: 'flagged',
            before: null,
            after: s.record.body,
            model: s.model ?? null,
            tokens: s.tokens ?? null,
          });
        }
        return s;
      },
    },
    {
      name: 'publish',
      async run(ctx) {
        const s = ctx.state!;
        const { issueId, issueKey } = ctx.payload;
        let extractJobId: string | undefined;
        if (s.outcome === 'flagged') {
          await setCaseProperty(issueKey, { status: s.record?.status ?? 'possible', due: null });
          ({ jobId: extractJobId } = await enqueueExtract({ id: issueId, key: issueKey }, s.segmentsHash, ctx.payload.recheckAt));
        } else if (s.outcome === 're-extract') {
          ({ jobId: extractJobId } = await enqueueExtract({ id: issueId, key: issueKey }, s.segmentsHash, ctx.payload.recheckAt));
        } else if (s.outcome === 'clear' && !s.hadCase) {
          await setCheckedAt(issueKey);
        }
        // The recheck line: a request the AI could not check waits in it (oldest first). A screen
        // that hands over to an extract leaves the line to the extract, which takes the request
        // out only once it has run. A Sweep's re-screen can get back an old extract for the same
        // thread that already finished without saving (or the case's hash would match and the
        // screen would say `unchanged`): that request goes in the line, so the recheck redoes it
        // under a fresh key.
        if (s.outcome === 'not-checked') {
          await markForRecheck({ issueId, issueKey, reason: s.failReason ?? 'provider_error', at: nowIso() });
        } else if (extractJobId && s.outcome === 're-extract' && !ctx.payload.recheckAt) {
          const old = await getJob(extractJobId);
          if (old.status === 'done' || old.status === 'failed') {
            await markForRecheck({ issueId, issueKey, reason: 'provider_error', at: nowIso() });
          }
        } else if (!extractJobId) {
          await clearRecheckMark(issueId);
        }
        return extractJobId ? { ...s, extractJobId } : s;
      },
    },
  ]);
}

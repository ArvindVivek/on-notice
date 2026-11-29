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
 *   property and no case, so the next comment or sweep tries again. A KVS mark
 *   (`aiUnavailableKey`) lets the panel show its limit state instead of "Not checked yet". A `timeout` throws instead, so the kit retries the step.
 * `refused` and `invalid_output` never reach here as failures: `screen()` turns them into
 * "flagged, a person should look" (fail toward flagging).
 */
import type { CaseRecord, LlmFailReason } from '../domain/types';
import { evaluate } from '../domain/rules';
import { screen } from '../ai/screen';
import { loadSegments } from '../jira/segments';
import { setCaseProperty, setCheckedAt } from '../jira/properties';
import { APP_ACTOR } from '../platform/context';
import { defineJob, enqueue } from '../platform/kit';
import { kvs } from '../platform/kvs';
import { nowIso } from '../platform/time';
import { appendAudit } from '../store/audit';
import { rowId } from '../store/sqlValues';
import { getCase, upsertCase } from '../store/cases';
import { getSettings } from '../store/settings';
import { enqueueExtract, segmentsHash } from './extractJob';

export const SCREEN_JOB = 'dz.screen';

/**
 * The key travels with the id because loadSegments does not return it, and dz_case and
 * the issue properties are keyed by it. Both the trigger event and the sweep search
 * already have it, so this costs no Jira call.
 */
export interface ScreenJobInput {
  issueId: string;
  issueKey: string;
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
}

/**
 * KVS: the last screen of this request found the AI unavailable (`cap_reached`, `ai_off`,
 * or `provider_error`, which is also what the Claude Console spend limit returns). The
 * panel shows its themed limit state from this mark, the same UTC day only; any later
 * result (a case or `checkedAt`) wins over it.
 */
export function aiUnavailableKey(issueKey: string): string {
  return `dz:aiUnavailable:${issueKey}`;
}

export interface AiUnavailableMark {
  reason: LlmFailReason;
  at: string;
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
          if (res.reason === 'timeout') throw new Error('screen timed out; the kit retries this step');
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
        if (s.outcome === 'flagged') {
          await setCaseProperty(issueKey, { status: s.record?.status ?? 'possible', due: null });
          await enqueueExtract({ id: issueId, key: issueKey }, s.segmentsHash);
        } else if (s.outcome === 're-extract') {
          await enqueueExtract({ id: issueId, key: issueKey }, s.segmentsHash);
        } else if (s.outcome === 'clear' && !s.hadCase) {
          await setCheckedAt(issueKey);
        } else if (s.outcome === 'not-checked') {
          await kvs().set(aiUnavailableKey(issueKey), { reason: s.failReason ?? 'provider_error', at: nowIso() } satisfies AiUnavailableMark);
        }
        return s;
      },
    },
  ]);
}

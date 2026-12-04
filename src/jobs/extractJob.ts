/**
 * `dz.extract` (design 2.6): runs only on flagged requests. 1 load the thread and call
 * `extract` → 2 `rules.evaluate`, `clock.computeDue`, save the case and its audit rows →
 * 3 write the `dayzero` issue property. The AI never sets a status or a date: rules.ts
 * and clock.ts decide both from verified quotes.
 *
 * If the extract fails (cap reached, AI off, refused, invalid output), the case stays as
 * it is, normally `possible`: still flagged, so a person looks (fail toward flagging).
 * The stored segments hash is not updated, so the next comment tries again. A sweep does not:
 * the job key is the thread's hash, and the kit returns the old failed job for the same key.
 * So an extract that found the AI unavailable puts the request in the recheck line, and the
 * hourly recheck's screen starts a new extract under a key with the mark's time
 * (`ScreenJobInput.recheckAt`). Live, three sample cases stayed without details until this
 * (cg26-build, 2026-12-04). A `timeout` throws, so the kit retries the step.
 */
import { createHash } from 'node:crypto';
import type { AuditRow, CaseRecord, ExtractOutput, LlmFailReason, Segment } from '../domain/types';
import { computeDue } from '../domain/clock';
import { evaluate } from '../domain/rules';
import { extract } from '../ai/extract';
import { loadSegments } from '../jira/segments';
import { setCaseProperty } from '../jira/properties';
import type { CaseStatus } from '../domain/api';
import { APP_ACTOR } from '../platform/context';
import { defineJob, enqueue } from '../platform/kit';
import { nowIso } from '../platform/time';
import { appendAudit } from '../store/audit';
import { rowId } from '../store/sqlValues';
import { getCase, upsertCase } from '../store/cases';
import { clearRecheckMark, markForRecheck } from '../store/recheck';
import { getSettings } from '../store/settings';
import { shouldRetryStep } from './retry';

export const EXTRACT_JOB = 'dz.extract';

export interface ExtractJobInput {
  issueId: string;
  issueKey: string;
  /** The hash the screen saw; it names the job (idempotency key). */
  segmentsHash: string;
}

export interface ExtractJobState {
  outcome: 'extracted' | 'not-extracted';
  /** Hash of the thread the extract actually read (it may be newer than the payload's). */
  segmentsHash: string;
  data?: ExtractOutput;
  model?: string;
  tokens?: number;
  failReason?: LlmFailReason;
  /** Set by step 2 for step 3. */
  property?: { status: CaseStatus; due: string | null };
}

/**
 * A stable fingerprint of the thread's content: message id, author role and text, in
 * order. `createdAt` is left out on purpose: the demo timeline shifts sample dates every
 * day, and a date shift alone must not start a new AI call.
 */
export function segmentsHash(segments: readonly Segment[]): string {
  const canonical = JSON.stringify(segments.map((s) => [s.id, s.authorRole, s.text]));
  return createHash('sha256').update(canonical).digest('hex');
}

/** `recheckAt` (a recheck mark's time) makes a fresh key for a retry of the same thread. */
export function extractKey(issueId: string, hash: string, recheckAt?: string): string {
  return recheckAt ? `extract:${issueId}:${hash}:${recheckAt}` : `extract:${issueId}:${hash}`;
}

/** Always enqueued by a job or a Rovo action, never for one person to watch, so it has no owner. */
export function enqueueExtract(issue: { id: string; key: string }, hash: string, recheckAt?: string): Promise<{ jobId: string }> {
  return enqueue<ExtractJobInput>(
    EXTRACT_JOB,
    { issueId: issue.id, issueKey: issue.key, segmentsHash: hash },
    extractKey(issue.id, hash, recheckAt),
    { owner: null },
  );
}

/** The failures that mean the AI was unavailable, not that it answered badly; these wait for the recheck. */
const AI_UNAVAILABLE: readonly LlmFailReason[] = ['cap_reached', 'ai_off', 'provider_error', 'timeout'];

function sameBody(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function registerExtractJob(): void {
  defineJob<ExtractJobInput, ExtractJobState>(EXTRACT_JOB, [
    {
      name: 'extract',
      async run(ctx) {
        const loaded = await loadSegments(ctx.payload.issueId);
        const hash = segmentsHash(loaded.segments);
        await ctx.progress('Finding the four details');
        const settings = await getSettings();
        const res = await extract(loaded.segments, settings.products);
        if (!res.ok) {
          if (shouldRetryStep(res.reason, ctx.attempt)) throw new Error(`extract ${res.reason}; the kit retries this step`);
          return { outcome: 'not-extracted', segmentsHash: hash, failReason: res.reason };
        }
        return { outcome: 'extracted', segmentsHash: hash, data: res.data, model: res.model, tokens: res.tokens };
      },
    },
    {
      name: 'save',
      async run(ctx) {
        const s = ctx.state!;
        const { issueId, issueKey } = ctx.payload;
        if (s.outcome !== 'extracted' || !s.data) {
          if (s.failReason && AI_UNAVAILABLE.includes(s.failReason)) {
            await markForRecheck({ issueId, issueKey, reason: s.failReason, at: nowIso() });
          } else {
            await clearRecheckMark(issueId);
          }
          return s;
        }
        await clearRecheckMark(issueId);
        // Segments are never stored in job state (design 2.3), so they are read again here.
        const loaded = await loadSegments(issueId);
        const settings = await getSettings();
        const prior = await getCase(issueKey);
        const at = nowIso();
        const flaggedAt = prior?.flaggedAt ?? at;

        const result = evaluate({
          segments: loaded.segments,
          extract: s.data,
          settings,
          prior: prior?.body ?? null,
          flaggedAt,
        });
        // rules.ts leaves models to the caller; the screen model and quotes carry over in the body.
        const body = { ...result.body, models: { ...result.body.models, extract: s.model ?? '' } };
        const due = result.dayZeroAt
          ? computeDue({
              mode: settings.mode,
              dayZeroAt: result.dayZeroAt,
              timeZone: settings.timeZone,
              seriousness: body.seriousness.decided,
            })
          : null;

        const record: CaseRecord = {
          id: issueId,
          issueKey,
          projectKey: loaded.projectKey,
          summary: loaded.summary,
          mode: settings.mode,
          productType: settings.productType,
          status: result.status,
          dayZeroAt: result.dayZeroAt,
          dueDate: due?.due ?? null,
          dueIfSerious: due?.dueIfSerious ?? null,
          flaggedAt,
          segmentsHash: s.segmentsHash,
          body,
          seedTag: prior?.seedTag ?? loaded.seedTag,
          updatedAt: at,
        };
        await upsertCase(record);

        const audit = (action: AuditRow['action'], before: AuditRow['before']): AuditRow => ({
          id: rowId(ctx.jobId, action),
          issueKey,
          at,
          actor: APP_ACTOR,
          action,
          before,
          after: body,
          model: s.model ?? null,
          tokens: s.tokens ?? null,
        });
        // Normally the screen job made the case; this covers an extract started without one.
        if (!prior) await appendAudit(audit('flagged', null));
        else if (!sameBody(prior.body, body) || prior.status !== record.status) {
          await appendAudit(audit('details-updated', prior.body));
        }
        // rules.ts clears notACase when a newer message brings a verified reaction; the caller audits it.
        if (prior?.body.notACase && !body.notACase) await appendAudit(audit('reopened', prior.body));

        return { ...s, property: { status: record.status, due: record.dueDate } };
      },
    },
    {
      name: 'property',
      async run(ctx) {
        const s = ctx.state!;
        if (s.property) await setCaseProperty(ctx.payload.issueKey, s.property);
        return s;
      },
    },
  ]);
}

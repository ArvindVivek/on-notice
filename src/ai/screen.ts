/**
 * `screen`: the cheap first pass on every request (design 2.7). The model only proposes
 * quotes; code keeps a quote only if it is an exact substring of a customer message.
 * Failures fail toward flagging: a refused or unreadable answer becomes "flagged, a
 * person should look".
 */
import type { Settings } from '../domain/api';
import type { ScreenOutput, ScreenResult, Segment } from '../domain/types';
import { verify } from '../domain/quotes';
import { SCREEN_MAX_OUTPUT_TOKENS, SCREEN_MAX_QUOTES, SCREEN_MAX_REASON_CHARS } from '../config';
import { getLlm } from '../platform/kit';
import { formatMessages, repairQuote } from './format';
import { SCREEN_SYSTEM } from './prompts';
import { SCREEN_SCHEMA, matchesSchema } from './schemas';

/** Shown when the model refused or gave an unreadable answer (design 2.7 guardrails). */
export const SCREEN_FAILSAFE_REASON = 'Day Zero could not read this request. A person should look.';

/** The `model` on a fail-safe result, where no model answer was used. */
export const SCREEN_FAILSAFE_MODEL = 'none';

export interface VerifiedQuotes {
  quotes: { segmentId: string; text: string }[];
  dropped: number;
}

/**
 * Keeps quotes that come from a customer segment and pass `verify`, as the customer's
 * own characters. Everything else is dropped and counted. Then trims to the cap.
 */
export function keepVerifiedQuotes(
  proposed: { segmentId: string; text: string }[],
  segments: Segment[],
  max = SCREEN_MAX_QUOTES,
): VerifiedQuotes {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const kept: { segmentId: string; text: string }[] = [];
  let dropped = 0;
  for (const q of proposed) {
    const seg = byId.get(q.segmentId);
    // Agent and app messages are context only, never evidence.
    if (!seg || seg.authorRole !== 'customer') {
      dropped++;
      continue;
    }
    const v = verify(repairQuote(q.text, seg), seg);
    if (!v.ok) {
      dropped++;
      continue;
    }
    const text = seg.text.slice(v.start, v.end);
    if (!kept.some((k) => k.segmentId === q.segmentId && k.text === text)) kept.push({ segmentId: q.segmentId, text });
  }
  return { quotes: kept.slice(0, max), dropped };
}

export function trimReason(reason: string, max = SCREEN_MAX_REASON_CHARS): string {
  const r = reason.trim();
  return r.length <= max ? r : r.slice(0, max).trimEnd();
}

function failSafe(): ScreenResult {
  return {
    ok: true,
    flagged: true,
    failSafe: true,
    quotes: [],
    reason: SCREEN_FAILSAFE_REASON,
    quotesDropped: 0,
    model: SCREEN_FAILSAFE_MODEL,
    tokens: 0,
  };
}

export async function screen(segments: Segment[], products: Settings['products']): Promise<ScreenResult> {
  const res = await getLlm().generateJSON<ScreenOutput>({
    job: 'dz.screen',
    tier: 'fast',
    system: SCREEN_SYSTEM,
    user: formatMessages(segments, products),
    schema: SCREEN_SCHEMA,
    maxOutputTokens: SCREEN_MAX_OUTPUT_TOKENS,
  });
  if (!res.ok) {
    if (res.reason === 'refused' || res.reason === 'invalid_output') return failSafe();
    return { ok: false, reason: res.reason };
  }
  // A second check in code: a malformed answer is treated like invalid_output.
  if (!matchesSchema(SCREEN_SCHEMA, res.data)) return failSafe();
  const { quotes, dropped } = keepVerifiedQuotes(res.data.quotes, segments);
  return {
    ok: true,
    flagged: res.data.possibleSideEffect,
    failSafe: false,
    quotes,
    reason: trimReason(res.data.reason),
    quotesDropped: dropped,
    model: res.usage.model,
    tokens: res.usage.tokensIn + res.usage.tokensOut,
  };
}

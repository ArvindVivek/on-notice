/**
 * The two comparison prompts on Check quality (design 2.7). Both are scored as written by
 * the eval (WP14): no quote verification, no repair.
 * - `baseline`: the plain one-line question, eval only.
 * - `careful`: the strongest single prompt without On Notice's code, reference run only.
 */
import type { Settings } from '../domain/api';
import type { CarefulResult, Segment } from '../domain/types';
import { BASELINE_MAX_OUTPUT_TOKENS, CAREFUL_MAX_OUTPUT_TOKENS } from '../config';
import { getLlm } from '../platform/kit';
import { formatMessages } from './format';
import { BASELINE_USER, CAREFUL_SYSTEM } from './prompts';
import { BASELINE_SCHEMA, CAREFUL_SCHEMA, matchesSchema } from './schemas';

export async function baseline(
  segments: Segment[],
): Promise<{ ok: true; answer: boolean } | { ok: false; reason: string }> {
  const res = await getLlm().generateJSON<{ answer: 'yes' | 'no' }>({
    job: 'dz.baseline',
    tier: 'fast',
    system: '',
    user: `${BASELINE_USER}\n\n${formatMessages(segments)}`,
    schema: BASELINE_SCHEMA,
    maxOutputTokens: BASELINE_MAX_OUTPUT_TOKENS,
  });
  if (!res.ok) return { ok: false, reason: res.reason };
  if (!matchesSchema(BASELINE_SCHEMA, res.data)) return { ok: false, reason: 'invalid_output' };
  return { ok: true, answer: res.data.answer === 'yes' };
}

interface CarefulOutput {
  possibleSideEffect: boolean;
  startDate: string;
  startMessageId: string;
  quotes: { segmentId: string; text: string }[];
}

export async function careful(
  segments: Segment[],
  products: Settings['products'],
): Promise<CarefulResult | { ok: false; reason: string }> {
  const res = await getLlm().generateJSON<CarefulOutput>({
    job: 'dz.careful',
    tier: 'fast',
    system: CAREFUL_SYSTEM,
    user: formatMessages(segments, products),
    schema: CAREFUL_SCHEMA,
    maxOutputTokens: CAREFUL_MAX_OUTPUT_TOKENS,
  });
  if (!res.ok) return { ok: false, reason: res.reason };
  if (!matchesSchema(CAREFUL_SCHEMA, res.data)) return { ok: false, reason: 'invalid_output' };
  const d = res.data;
  return {
    ok: true,
    possibleSideEffect: d.possibleSideEffect,
    // As written: "" means none; any other text is kept for the scorer to compare.
    startDate: d.startDate.trim() === '' ? null : d.startDate,
    startMessageId: d.startMessageId.trim() === '' ? null : d.startMessageId,
    quotes: d.quotes,
  };
}

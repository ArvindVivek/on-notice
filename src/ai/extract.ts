/**
 * `extract`: runs only on flagged requests (design 2.7). Returns the model's proposed
 * quotes for the four details; `rules.evaluate` verifies every one. Code here removes
 * anything that points at an agent or app message (context only, never evidence) or at
 * an unknown message, and undoes escapes the model may have copied.
 */
import type { Settings } from '../domain/api';
import { SERIOUSNESS, type ExtractedDetail, type ExtractOutput, type ExtractResult, type Segment } from '../domain/types';
import { EXTRACT_MAX_OUTPUT_TOKENS, extractTier } from '../config';
import { getLlm } from '../platform/kit';
import { formatMessages, repairQuote } from './format';
import { EXTRACT_SYSTEM } from './prompts';
import { EXTRACT_SCHEMA, matchesSchema } from './schemas';

const NOT_FOUND: ExtractedDetail = { found: false, quote: '', segmentId: '' };

/** Drops evidence that is not from a customer segment and repairs escaped quotes. Pure. */
export function cleanExtract(data: ExtractOutput, segments: Segment[]): ExtractOutput {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const customer = (id: string) => {
    const s = byId.get(id);
    return s && s.authorRole === 'customer' ? s : undefined;
  };
  const detail = (d: ExtractedDetail): ExtractedDetail => {
    if (!d.found) return { ...NOT_FOUND };
    const seg = customer(d.segmentId);
    return seg ? { found: true, quote: repairQuote(d.quote, seg), segmentId: d.segmentId } : { ...NOT_FOUND };
  };
  const quoted = <T extends { quote: string; segmentId: string }>(items: T[]): T[] =>
    items.flatMap((x) => {
      const seg = customer(x.segmentId);
      return seg ? [{ ...x, quote: repairQuote(x.quote, seg) }] : [];
    });
  const rvSeg = data.reporterView.present ? customer(data.reporterView.segmentId) : undefined;
  return {
    patient: detail(data.patient),
    reporter: detail(data.reporter),
    product: detail(data.product),
    reactions: quoted(data.reactions),
    seriousnessHints: quoted(data.seriousnessHints.filter((h) => SERIOUSNESS.includes(h.criterion))),
    reporterView: rvSeg
      ? { present: true, quote: repairQuote(data.reporterView.quote, rvSeg), segmentId: data.reporterView.segmentId }
      : { present: false, quote: '', segmentId: '' },
    hearsay: data.hearsay,
    outcomeOnly: data.outcomeOnly,
  };
}

export async function extract(segments: Segment[], products: Settings['products']): Promise<ExtractResult> {
  const res = await getLlm().generateJSON<ExtractOutput>({
    job: 'dz.extract',
    tier: extractTier(),
    system: EXTRACT_SYSTEM,
    user: formatMessages(segments, products),
    schema: EXTRACT_SCHEMA,
    maxOutputTokens: EXTRACT_MAX_OUTPUT_TOKENS,
  });
  if (!res.ok) return { ok: false, reason: res.reason };
  if (!matchesSchema(EXTRACT_SCHEMA, res.data)) return { ok: false, reason: 'invalid_output' };
  return {
    ok: true,
    data: cleanExtract(res.data, segments),
    model: res.usage.model,
    tokens: res.usage.tokensIn + res.usage.tokensOut,
  };
}

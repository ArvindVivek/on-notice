/**
 * `extract`: runs only on flagged requests (design 2.7). Returns the model's proposed
 * quotes for the four details; `rules.evaluate` verifies every one. Code here removes
 * anything that points at an app message (On Notice's own, never evidence) or at an unknown
 * message, and undoes escapes the model may have copied. Agent messages stay: an agent's
 * note of a call is a report the company received (design 2.6), as in `rules.ts`.
 */
import type { Settings } from '../domain/api';
import { SERIOUSNESS, type ExtractedDetail, type ExtractOutput, type ExtractResult, type Segment } from '../domain/types';
import { EXTRACT_MAX_OUTPUT_TOKENS, extractTier } from '../config';
import { verify } from '../domain/quotes';
import { getLlm } from '../platform/kit';
import { productMention } from './aliases';
import { formatMessages, repairQuote } from './format';
import { EXTRACT_SYSTEM } from './prompts';
import { EXTRACT_SCHEMA, matchesSchema } from './schemas';

const NOT_FOUND: ExtractedDetail = { found: false, quote: '', segmentId: '' };

/** Drops evidence from app or unknown segments and repairs escaped quotes. Pure. */
export function cleanExtract(data: ExtractOutput, segments: Segment[]): ExtractOutput {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const evidence = (id: string) => {
    const s = byId.get(id);
    return s && s.authorRole !== 'app' ? s : undefined;
  };
  const detail = (d: ExtractedDetail): ExtractedDetail => {
    if (!d.found) return { ...NOT_FOUND };
    const seg = evidence(d.segmentId);
    return seg ? { found: true, quote: repairQuote(d.quote, seg), segmentId: d.segmentId } : { ...NOT_FOUND };
  };
  const quoted = <T extends { quote: string; segmentId: string }>(items: T[]): T[] =>
    items.flatMap((x) => {
      const seg = evidence(x.segmentId);
      return seg ? [{ ...x, quote: repairQuote(x.quote, seg) }] : [];
    });
  const rvSeg = data.reporterView.present ? evidence(data.reporterView.segmentId) : undefined;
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

/**
 * When the model's product quote is missing or not in the text (it may write "Fernlight" for
 * "fern light stuff"), uses the first product mention code finds with the alias table. Pure.
 */
export function withProductFallback(data: ExtractOutput, segments: Segment[], products: Settings['products']): ExtractOutput {
  const seg = data.product.found ? segments.find((s) => s.id === data.product.segmentId) : undefined;
  if (seg && verify(data.product.quote, seg).ok) return data;
  const m = productMention(segments, products);
  return m ? { ...data, product: { found: true, quote: m.quote, segmentId: m.segmentId } } : data;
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
    data: withProductFallback(cleanExtract(res.data, segments), segments, products),
    model: res.usage.model,
    tokens: res.usage.tokensIn + res.usage.tokensOut,
  };
}

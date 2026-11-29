/**
 * Turns a case's verified quotes into highlighted pieces of each message (design 1.3 A:
 * "the quoted words are also highlighted in that color in the Messages drawer"). The offsets
 * come from the same `verify` the rules use, so a highlight always sits on the exact words the
 * customer wrote, in the original text. A quote that no longer verifies is simply not marked.
 */
import { verify } from '../../../src/domain/quotes';
import { DETAIL_KEYS } from '../../../src/domain/types';
import type { CaseBody, DetailKey, Segment } from '../../../src/domain/types';

/** 'view' is the reporter's view (neutral gray). 'serious' is a seriousness cue (dashed underline, never a fill). */
export type MarkKind = DetailKey | 'view' | 'serious';

export interface Mark {
  kind: MarkKind;
  segmentId: string;
  quote: string;
}

export interface Piece {
  text: string;
  /** The color that fills this piece, or null for plain text. */
  fill: Exclude<MarkKind, 'serious'> | null;
  /** Other quotes that also cover this piece, shown as underlines. */
  under: MarkKind[];
}

export interface MessageSegment {
  id: string;
  text: string;
}

const FILL_ORDER: readonly MarkKind[] = ['patient', 'reporter', 'reaction', 'product', 'view', 'serious'];

/** Every quote on the case, with the kind of mark it gets. */
export function marksFor(body: CaseBody): Mark[] {
  const marks: Mark[] = [];
  const seen = new Set<string>();
  const add = (kind: MarkKind, segmentId: string | null, quote: string | null): void => {
    if (!segmentId || !quote) return;
    const key = `${kind}|${segmentId}|${quote}`;
    if (seen.has(key)) return;
    seen.add(key);
    marks.push({ kind, segmentId, quote });
  };
  for (const k of DETAIL_KEYS) {
    const d = body.details[k];
    if (d.state === 'found' && d.source === 'quote') add(k, d.segmentId, d.quote);
  }
  for (const r of body.reactions) add('reaction', r.segmentId, r.quote);
  if (body.reporterView) add('view', body.reporterView.segmentId, body.reporterView.quote);
  for (const s of body.seriousness.suggested) add('serious', s.segmentId, s.quote);
  return marks;
}

/** Where one quote sits in a message, as offsets into the original text. Null when it does not verify. */
export function quoteRange(quote: string, segment: MessageSegment): { start: number; end: number } | null {
  // `verify` reads only the text; the other Segment fields are filled to satisfy its type.
  const asSegment: Segment = { id: segment.id, text: segment.text, authorRole: 'customer', createdAt: '' };
  const r = verify(quote, asSegment);
  return r.ok ? { start: r.start, end: r.end } : null;
}

/**
 * Splits a message into pieces. Where quotes overlap, the shorter (more specific) quote fills
 * the piece and the others are kept as underlines, so "My father" can be the patient inside
 * the longer quote behind a seriousness cue ("My father died last week").
 */
export function highlight(segment: MessageSegment, marks: readonly Mark[]): Piece[] {
  const ranges: { start: number; end: number; kind: MarkKind }[] = [];
  for (const m of marks) {
    if (m.segmentId !== segment.id) continue;
    const r = quoteRange(m.quote, segment);
    if (r && r.end > r.start) ranges.push({ ...r, kind: m.kind });
  }
  if (ranges.length === 0) return segment.text ? [{ text: segment.text, fill: null, under: [] }] : [];

  const cuts = [...new Set([0, segment.text.length, ...ranges.flatMap((r) => [r.start, r.end])])].sort((a, b) => a - b);
  const pieces: Piece[] = [];
  for (let i = 0; i < cuts.length - 1; i++) {
    const start = cuts[i] as number;
    const end = cuts[i + 1] as number;
    if (end <= start) continue;
    const covering = ranges
      .filter((r) => r.start <= start && r.end >= end)
      .sort((a, b) => a.end - a.start - (b.end - b.start) || FILL_ORDER.indexOf(a.kind) - FILL_ORDER.indexOf(b.kind));
    const kinds = [...new Set(covering.map((r) => r.kind))];
    const fill = (kinds.find((k) => k !== 'serious') ?? null) as Piece['fill'];
    pieces.push({ text: segment.text.slice(start, end), fill, under: kinds.filter((k) => k !== fill) });
  }
  return pieces;
}

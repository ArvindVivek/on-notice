/**
 * Quote verifier (design 2.4 rule 1). The model proposes quotes; code accepts a quote only
 * if it is an exact substring of the segment text after both sides are normalized the same
 * way. Offsets point into the ORIGINAL segment text so the UI can highlight the words the
 * customer actually wrote. Pure: no I/O, no AI.
 */
import type { Segment } from './types';

/** Typographic characters folded to ASCII. Models and editors swap these freely, so a quote that differs only here is the same words. */
const TYPOGRAPHY: Readonly<Record<string, string>> = {
  '‘': "'", // left single quote
  '’': "'", // right single quote, apostrophe
  '‚': "'", // single low-9 quote
  '‛': "'", // single high-reversed-9 quote
  '′': "'", // prime
  '“': '"', // left double quote
  '”': '"', // right double quote
  '„': '"', // double low-9 quote
  '‟': '"', // double high-reversed-9 quote
  '″': '"', // double prime
  '‐': '-', // hyphen
  '‑': '-', // non-breaking hyphen
  '‒': '-', // figure dash
  '–': '-', // en dash
  '—': '-', // em dash
  '―': '-', // horizontal bar
  '−': '-', // minus sign
};

/** A base character plus its combining marks, or stray marks with no base. Each unit is NFC-normalized on its own so every output char maps back to one original range. */
const CLUSTER = /\P{M}\p{M}*|\p{M}+/gu;
const WHITESPACE = /^\s/u;

interface Mapped {
  text: string;
  /** Original start offset for each UTF-16 unit of `text`. */
  start: number[];
  /** Original end offset (exclusive) for each UTF-16 unit of `text`. */
  end: number[];
}

function mapNormalize(s: string): Mapped {
  let text = '';
  const start: number[] = [];
  const end: number[] = [];
  let pendingSpace: { s: number; e: number } | null = null;

  for (const m of s.matchAll(CLUSTER)) {
    const cluster = m[0];
    const os = m.index;
    const oe = os + cluster.length;

    if (WHITESPACE.test(cluster)) {
      // Collapse a run of whitespace into one space; drop it entirely at the start or end.
      if (pendingSpace) pendingSpace.e = oe;
      else if (text.length > 0) pendingSpace = { s: os, e: oe };
      continue;
    }
    if (pendingSpace) {
      text += ' ';
      start.push(pendingSpace.s);
      end.push(pendingSpace.e);
      pendingSpace = null;
    }
    let out = '';
    for (const ch of cluster.normalize('NFC')) out += TYPOGRAPHY[ch] ?? ch;
    for (let i = 0; i < out.length; i++) {
      start.push(os);
      end.push(oe);
    }
    text += out;
  }
  return { text, start, end };
}

/** Collapse whitespace, fold curly quotes and dashes to ASCII, and apply NFC. */
export function normalize(s: string): string {
  return mapNormalize(s).text;
}

/**
 * Accepts `quote` only if, after normalizing both sides, it is an exact (case-sensitive)
 * substring of the segment text. On success, `start` and `end` are offsets into the
 * original `segment.text`, so `segment.text.slice(start, end)` is what the customer wrote.
 */
export function verify(quote: string, segment: Segment): { ok: true; start: number; end: number } | { ok: false } {
  const q = normalize(quote);
  if (q.length === 0) return { ok: false };
  const mapped = mapNormalize(segment.text);
  const at = mapped.text.indexOf(q);
  if (at < 0) return { ok: false };
  const start = mapped.start[at];
  const end = mapped.end[at + q.length - 1];
  if (start === undefined || end === undefined) return { ok: false };
  return { ok: true, start, end };
}

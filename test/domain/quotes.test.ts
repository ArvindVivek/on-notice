import { describe, expect, it } from 'vitest';
import { normalize, verify } from '../../src/domain/quotes';
import type { Segment } from '../../src/domain/types';

const seg = (text: string, id = 'desc'): Segment => ({ id, authorRole: 'customer', createdAt: '2026-12-01T15:00:00Z', text });

/** Seeded PRNG (mulberry32) so the property tests are repeatable. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('normalize', () => {
  it('collapses whitespace, folds curly quotes and dashes, and trims', () => {
    expect(normalize('  “Hi”\t there —  it’s\n\nfine  ')).toBe('"Hi" there - it\'s fine');
  });

  it('applies NFC', () => {
    expect(normalize('café')).toBe('café');
  });
});

describe('verify', () => {
  it('rejects a fabricated quote', () => {
    const s = seg('I took two Calm Gummies and got a rash on my arm.');
    expect(verify('I got hives all over my body', s)).toEqual({ ok: false });
  });

  it('rejects a quote that changes one word', () => {
    const s = seg('I took two Calm Gummies and got a rash on my arm.');
    expect(verify('I took three Calm Gummies', s)).toEqual({ ok: false });
  });

  it('rejects an empty or whitespace-only quote', () => {
    const s = seg('anything');
    expect(verify('', s)).toEqual({ ok: false });
    expect(verify('   ', s)).toEqual({ ok: false });
  });

  it('is case-sensitive', () => {
    expect(verify('calm gummies', seg('Calm Gummies'))).toEqual({ ok: false });
  });

  it('accepts a quote with different spacing', () => {
    const s = seg('My son  got a rash\nafter the  first dose.');
    expect(verify('got a rash after the first dose', s).ok).toBe(true);
  });

  it('accepts a quote with straight quotes against curly ones, and the reverse', () => {
    expect(verify('it\'s "really" itchy', seg('It said it’s “really” itchy.')).ok).toBe(true);
    expect(verify('it’s “really” itchy', seg('It said it\'s "really" itchy.')).ok).toBe(true);
  });

  it('accepts a hyphen against an em dash or en dash', () => {
    expect(verify('rash - then swelling', seg('a rash — then swelling')).ok).toBe(true);
    expect(verify('rash — then swelling', seg('a rash – then swelling')).ok).toBe(true);
  });

  it('accepts composed against decomposed accents', () => {
    expect(verify('Renée', seg('My wife Renée had a headache')).ok).toBe(true);
  });

  it('gives highlight offsets into the original text (curly quotes, double spaces, em dash)', () => {
    const text = 'She wrote: “my  rash got worse” — then  stopped the gummies.';
    const r = verify('"my rash got worse" - then stopped', seg(text));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(text.slice(r.start, r.end)).toBe('“my  rash got worse” — then  stopped');
    expect(r.start).toBe(text.indexOf('“'));
  });

  it('gives offsets that skip leading whitespace and cover a decomposed accent', () => {
    const text = '   Renée felt dizzy';
    const r = verify('Renée', seg(text));
    expect(r).toEqual({ ok: true, start: 3, end: 9 });
  });

  it('gives offsets at the very end of the text', () => {
    const text = 'Rash on day two.';
    const r = verify('day two.', seg(text));
    expect(r).toEqual({ ok: true, start: 8, end: text.length });
  });

  it('property: any substring of a messy text verifies, and its highlight normalizes to the quote', () => {
    const next = rng(20261128);
    const pieces = ['rash', 'itchy', '“bad”', '‘mild’', '—', '–', 'café', '  ', '\n', ' ', 'I', 'took', 'two', 'gummies', ','];
    for (let run = 0; run < 200; run++) {
      let text = '';
      const n = 3 + Math.floor(next() * 12);
      for (let i = 0; i < n; i++) text += (pieces[Math.floor(next() * pieces.length)] ?? '') + (next() < 0.6 ? ' ' : '');
      const norm = normalize(text);
      if (norm.length === 0) continue;
      const a = Math.floor(next() * norm.length);
      const b = a + 1 + Math.floor(next() * (norm.length - a));
      const quote = norm.slice(a, b);
      if (normalize(quote).length === 0) continue;
      const r = verify(quote, seg(text));
      expect(r.ok, `quote ${JSON.stringify(quote)} in ${JSON.stringify(text)}`).toBe(true);
      if (!r.ok) continue;
      expect(normalize(text.slice(r.start, r.end))).toBe(normalize(quote));
    }
  });
});

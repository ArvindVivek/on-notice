import { describe, expect, it } from 'vitest';
import { checkLabelsHash, buildReferenceFile, expectedLabelsHash, parseArgs, sha256Hex } from '../../scripts/eval-local';
import { emptyRun, type TicketRun } from '../../eval/score';
import type { EvalTicket } from '../../src/domain/types';

describe('eval-local arguments', () => {
  it('parses a set and the reference flag', () => {
    expect(parseArgs(['--set', 'golden', '--write-reference'])).toMatchObject({ set: 'golden', writeReference: true, careful: true });
    expect(parseArgs(['--set', 'tuning'])).toMatchObject({ set: 'tuning', writeReference: false, careful: false });
    expect(parseArgs(['--set', 'tuning', '--careful', '--max-in', '1000', '--max-out', '200'])).toMatchObject({ careful: true, maxIn: 1000, maxOut: 200 });
  });

  it('refuses a missing or unknown set, a reference run on tuning, and stray words', () => {
    expect(() => parseArgs([])).toThrow(/--set tuning or --set golden/);
    expect(() => parseArgs(['--set', 'other'])).toThrow(/--set tuning or --set golden/);
    expect(() => parseArgs(['--set', 'tuning', '--write-reference'])).toThrow(/--set golden/);
    expect(() => parseArgs(['--set', 'tuning', '--nope'])).toThrow(/Unknown option/);
    expect(() => parseArgs(['--set', 'tuning', 'extra'])).toThrow(/Unexpected/);
    expect(() => parseArgs(['--set', 'tuning', '--max-in', 'lots'])).toThrow(/positive number/);
  });
});

describe('the golden hash check', () => {
  const bytes = '{"setId":"golden","tickets":[]}\n';
  const hash = sha256Hex(bytes);

  it('accepts the file when its SHA-256 equals LABELS.sha256 (the "<hash>  <path>" format)', () => {
    expect(checkLabelsHash(bytes, `${hash}  eval/golden.json\n`)).toEqual({ ok: true, hash });
  });

  it('refuses with a clear message when one character of the labels changed', () => {
    const r = checkLabelsHash(bytes.replace('golden', 'golder'), `${hash}  eval/golden.json\n`);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toMatch(/Refusing to run the golden set/);
      expect(r.message).toMatch(/does not match eval\/LABELS\.sha256/);
      expect(r.message).toContain(hash);
    }
  });

  it('refuses when the hash file is empty or not a SHA-256', () => {
    for (const bad of ['', 'not a hash  eval/golden.json', 'abc123']) {
      const r = checkLabelsHash(bytes, bad);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/LABELS\.sha256/);
    }
    expect(expectedLabelsHash(`${hash.toUpperCase()}  x`)).toBe(hash);
  });
});

describe('the reference file', () => {
  const tickets: EvalTicket[] = [
    {
      id: 'g-1',
      kind: 'case',
      segments: [{ id: 'desc', authorRole: 'customer', offsetMinutes: 0, text: 'I got hives after the gummies.' }],
      label: { isCase: true, dayZeroSegmentId: 'desc', details: null, trap: 'T2' },
    },
    {
      id: 'g-2',
      kind: 'ordinary',
      segments: [{ id: 'desc', authorRole: 'customer', offsetMinutes: 0, text: 'Where is my box?' }],
      label: { isCase: false, dayZeroSegmentId: null, details: null, trap: null },
    },
  ];
  const runs: TicketRun[] = [
    {
      ticketId: 'g-1',
      dayzero: { flagged: true, dayZeroSegmentId: 'desc', outcomeOnly: false, hearsay: false, productSegmentId: 'desc', reactionCount: 1, quotesShown: 2, quotesInText: 2, quotesDropped: 0, failed: null },
      plain: { flagged: true, failed: null },
      careful: { flagged: true, startMessageId: 'desc', startDate: '2026-12-01', dateMatchesMessage: true, quotesShown: 2, quotesInText: 1, failed: null },
    },
    {
      ...emptyRun('g-2'),
      dayzero: { flagged: false, dayZeroSegmentId: null, outcomeOnly: false, hearsay: false, productSegmentId: null, reactionCount: 0, quotesShown: 0, quotesInText: 0, quotesDropped: 0, failed: null },
      plain: { flagged: false, failed: null },
      careful: { flagged: false, startMessageId: null, startDate: null, dateMatchesMessage: true, quotesShown: 0, quotesInText: 0, failed: null },
    },
  ];

  it('has the shape QualityView expects and survives a JSON round trip', () => {
    const file = buildReferenceFile({ tickets, runs, ranAt: '2026-12-17T15:00:00.000Z', stopped: false, labelsHash: 'L', promptHash: 'P' });
    expect(Object.keys(file).sort()).toEqual(['baseline', 'careful', 'labelsHash', 'promptHash', 'reference', 'traps']);
    // The label comes from the frozen scorer in eval/ (the product's first name).
    expect(file.reference).toMatchObject({ label: 'Day Zero', found: [1, 1], dayZeroRight: [1, 1], quotesChecked: [2, 2], ticketsChecked: 2 });
    expect(file.baseline).toMatchObject({ label: 'Plain prompt', dayZeroRight: null, quotesChecked: null, quotesDropped: null, ticketsChecked: 2 });
    expect(file.careful).toMatchObject({ label: 'Careful prompt', dayZeroRight: [1, 1], quotesChecked: [1, 2], quotesDropped: null });
    expect(file.traps).toEqual([expect.objectContaining({ id: 'T2', dayzero: 'pass', baseline: 'pass', careful: 'pass' })]);
    expect(file).toMatchObject({ labelsHash: 'L', promptHash: 'P' });
    expect(JSON.parse(JSON.stringify(file))).toEqual(file);
  });
});

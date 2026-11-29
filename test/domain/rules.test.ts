import { describe, expect, expectTypeOf, it } from 'vitest';
import { confirmMissing, DetailAlreadyFound, evaluate, NoFollowUpLogged } from '../../src/domain/rules';
import type { EvaluateInput } from '../../src/domain/rules';
import type { Settings } from '../../src/domain/api';
import type { CaseBody, ExtractOutput, NotACaseReason, Segment } from '../../src/domain/types';

const settings: Settings = {
  projectKey: 'CS',
  mode: 'us-consumer',
  productType: 'supplement',
  timeZone: 'America/New_York',
  products: [{ name: 'Calm Gummies', nicknames: ['calm gummy'] }],
  sampleDates: 'shifted',
};

const FLAGGED_AT = '2026-12-10T12:00:00Z';

const segs: Segment[] = [
  { id: 'desc', authorRole: 'customer', createdAt: '2026-12-01T15:00:00Z', text: 'I bought Calm Gummies last week. Question about my order.' },
  { id: 'c1', authorRole: 'agent', createdAt: '2026-12-02T15:00:00Z', text: 'Thanks, can you tell us more?' },
  { id: 'c2', authorRole: 'customer', createdAt: '2026-12-03T15:00:00Z', text: 'My son, age 6, got a rash on his arms after taking them.' },
];

const none = { found: false, quote: '', segmentId: '' };

function extractOf(over: Partial<ExtractOutput> = {}): ExtractOutput {
  return {
    patient: none,
    reporter: none,
    product: none,
    reactions: [],
    seriousnessHints: [],
    reporterView: { present: false, quote: '', segmentId: '' },
    hearsay: false,
    outcomeOnly: false,
    ...over,
  };
}

/** A full T1 extract: product in the description, patient and reaction in a later message. */
const t1 = extractOf({
  product: { found: true, quote: 'Calm Gummies', segmentId: 'desc' },
  patient: { found: true, quote: 'My son, age 6', segmentId: 'c2' },
  reactions: [{ term: 'rash', quote: 'got a rash on his arms', segmentId: 'c2' }],
});

const run = (over: Partial<EvaluateInput>) =>
  evaluate({ segments: segs, extract: null, settings, prior: null, flaggedAt: FLAGGED_AT, ...over });

/** Seeded PRNG (mulberry32) so the property test is repeatable. */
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

describe('evaluate', () => {
  it('is possible with no day zero until the extract runs', () => {
    const r = run({});
    expect(r.status).toBe('possible');
    expect(r.dayZeroAt).toBeNull();
    expect(r.body.details.reporter.state).toBe('not-found-yet');
  });

  it('T1: puts day zero at the later segment where the last detail arrived', () => {
    const r = run({ extract: t1 });
    expect(r.status).toBe('valid');
    expect(r.dayZeroAt).toBe('2026-12-03T15:00:00Z');
    expect(r.body.dayZero).toEqual({ at: '2026-12-03T15:00:00Z', segmentId: 'c2' });
    expect(r.body.details.product).toMatchObject({ state: 'found', segmentId: 'desc', foundAt: '2026-12-01T15:00:00Z' });
    expect(r.body.details.reaction).toMatchObject({ state: 'found', segmentId: 'c2', quote: 'got a rash on his arms' });
  });

  it('defaults the reporter to the requester at the description', () => {
    const r = run({ extract: t1 });
    expect(r.body.details.reporter).toMatchObject({
      state: 'found',
      source: 'requester',
      quote: null,
      segmentId: 'desc',
      foundAt: '2026-12-01T15:00:00Z',
    });
  });

  it('uses a named reporter when the extract gives a verified quote', () => {
    const s = [...segs, { id: 'c3', authorRole: 'customer' as const, createdAt: '2026-12-04T15:00:00Z', text: 'Our doctor, Dr. Lee, said it was hives.' }];
    const r = run({ segments: s, extract: { ...t1, reporter: { found: true, quote: 'Our doctor, Dr. Lee', segmentId: 'c3' } } });
    expect(r.body.details.reporter).toMatchObject({ state: 'found', source: 'quote', segmentId: 'c3' });
    expect(r.dayZeroAt).toBe('2026-12-04T15:00:00Z');
  });

  it('drops a fabricated quote: the detail is not found yet and the case needs details', () => {
    const r = run({ extract: { ...t1, patient: { found: true, quote: 'my 6 year old daughter', segmentId: 'c2' } } });
    expect(r.body.details.patient.state).toBe('not-found-yet');
    expect(r.body.details.patient.quote).toBeNull();
    expect(r.status).toBe('needs-details');
    expect(r.dayZeroAt).toBeNull();
  });

  it('drops a quote that points at the wrong segment or at an app message', () => {
    const s = [...segs, { id: 'a1', authorRole: 'app' as const, createdAt: '2026-12-05T15:00:00Z', text: 'Please tell us the age of the patient.' }];
    const r = run({
      segments: s,
      extract: { ...t1, patient: { found: true, quote: 'the age of the patient', segmentId: 'a1' }, product: { found: true, quote: 'Calm Gummies', segmentId: 'c2' } },
    });
    expect(r.body.details.patient.state).toBe('not-found-yet');
    expect(r.body.details.product.state).toBe('not-found-yet');
    expect(r.body.details.patient.searchedSegmentIds).toEqual(['desc', 'c1', 'c2']);
  });

  it('stores the original wording of a verified quote, not the model copy', () => {
    const s: Segment[] = [{ id: 'desc', authorRole: 'customer', createdAt: '2026-12-01T15:00:00Z', text: 'It’s  “awful” — a rash.' }];
    const r = run({ segments: s, extract: extractOf({ reactions: [{ term: 'rash', quote: 'It\'s "awful" - a rash', segmentId: 'desc' }] }) });
    expect(r.body.reactions[0]?.quote).toBe('It’s  “awful” — a rash');
  });

  it('keeps the earliest verified quote across re-screens', () => {
    const first = run({ extract: t1 }).body;
    const s = [...segs, { id: 'c3', authorRole: 'customer' as const, createdAt: '2026-12-04T15:00:00Z', text: 'My son is 6 and still has the rash.' }];
    const r = run({ segments: s, prior: first, extract: { ...t1, patient: { found: true, quote: 'My son is 6', segmentId: 'c3' } } });
    expect(r.body.details.patient.segmentId).toBe('c2');
    expect(r.dayZeroAt).toBe('2026-12-03T15:00:00Z');
  });

  it('never moves day zero later once the clock started', () => {
    const first = run({ extract: t1 });
    expect(first.dayZeroAt).toBe('2026-12-03T15:00:00Z');
    const s = [...segs, { id: 'c3', authorRole: 'customer' as const, createdAt: '2026-12-08T15:00:00Z', text: 'Our doctor, Dr. Lee, called it hives.' }];
    const r = run({ segments: s, prior: first.body, extract: { ...t1, reporter: { found: true, quote: 'Our doctor, Dr. Lee', segmentId: 'c3' } } });
    expect(r.dayZeroAt).toBe('2026-12-03T15:00:00Z');
  });

  it('property: changing only reporterView never changes status, day zero or due inputs (50 seeded bodies)', () => {
    const next = rng(42);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(next() * xs.length)] as T;
    const words = ['rash', 'my son', 'Calm Gummies', 'age 6', 'hives', 'I think', 'it was not the gummies', 'dizzy', 'my doctor'];
    for (let i = 0; i < 50; i++) {
      const n = 1 + Math.floor(next() * 4);
      const segments: Segment[] = [];
      for (let j = 0; j < n; j++) {
        const text = Array.from({ length: 3 + Math.floor(next() * 5) }, () => pick(words)).join(' ');
        segments.push({ id: j === 0 ? 'desc' : `c${j}`, authorRole: pick(['customer', 'customer', 'agent', 'app'] as const), createdAt: new Date(Date.UTC(2026, 11, 1 + j * 2, 15)).toISOString(), text });
      }
      const anyQuote = () => {
        const s = pick(segments);
        return { quote: next() < 0.75 ? pick(words) : 'made up words', segmentId: next() < 0.9 ? s.id : 'nope' };
      };
      const det = () => ({ found: next() < 0.7, ...anyQuote() });
      const view = () => ({ present: next() < 0.5, ...anyQuote() });
      const ext = (): ExtractOutput => ({
        patient: det(),
        reporter: det(),
        product: det(),
        reactions: Array.from({ length: Math.floor(next() * 3) }, () => ({ term: 'x', ...anyQuote() })),
        seriousnessHints: next() < 0.3 ? [{ criterion: pick(['death', 'hospitalization', 'infection'] as const), ...anyQuote() }] : [],
        reporterView: view(),
        hearsay: next() < 0.2,
        outcomeOnly: next() < 0.2,
      });
      const extract = next() < 0.85 ? ext() : null;
      let prior: CaseBody | null = next() < 0.5 ? run({ segments, extract: ext() }).body : null;
      if (prior && next() < 0.2) prior = { ...prior, notACase: { reason: 'other', by: 'acct', at: '2026-12-02T00:00:00Z' } };

      const a = run({ segments, extract, prior });
      const otherView = { present: true, quote: pick(words), segmentId: pick(segments).id };
      const b = run({
        segments,
        extract: extract ? { ...extract, reporterView: otherView } : null,
        prior: prior ? { ...prior, reporterView: { quote: 'it was not the gummies', segmentId: 'desc' } } : null,
      });
      // Due is a function of status, day zero and seriousness (the clock); all must match.
      expect(b.status).toBe(a.status);
      expect(b.dayZeroAt).toBe(a.dayZeroAt);
      expect({ ...b.body, reporterView: null }).toEqual({ ...a.body, reporterView: null });
    }
  });

  it('keeps hearsay flagged even when a later extract does not report it', () => {
    const first = run({ extract: { ...t1, hearsay: true } }).body;
    expect(first.flags.hearsay).toBe(true);
    const r = run({ prior: first, extract: { ...t1, hearsay: false } });
    expect(r.body.flags.hearsay).toBe(true);
    const r2 = run({ prior: r.body, extract: null });
    expect(r2.body.flags.hearsay).toBe(true);
  });

  it('keeps an outcome-only death a possible case with day zero null', () => {
    const s: Segment[] = [{ id: 'desc', authorRole: 'customer', createdAt: '2026-12-01T15:00:00Z', text: 'My father died after using Calm Gummies.' }];
    const r = run({
      segments: s,
      extract: extractOf({
        patient: { found: true, quote: 'My father', segmentId: 'desc' },
        product: { found: true, quote: 'Calm Gummies', segmentId: 'desc' },
        seriousnessHints: [{ criterion: 'death', quote: 'My father died', segmentId: 'desc' }],
        outcomeOnly: true,
      }),
    });
    expect(r.status).toBe('possible');
    expect(r.dayZeroAt).toBeNull();
    expect(r.body.dayZero).toBeNull();
    expect(r.body.flags.outcomeOnly).toBe(true);
    expect(r.body.seriousness.suggested.map((x) => x.criterion)).toEqual(['death']);
  });

  it('starts the clock for an outcome-only death once the reaction arrives', () => {
    const s: Segment[] = [
      { id: 'desc', authorRole: 'customer', createdAt: '2026-12-01T15:00:00Z', text: 'My father died after using Calm Gummies.' },
      { id: 'c1', authorRole: 'customer', createdAt: '2026-12-04T15:00:00Z', text: 'He had chest pain an hour after the first dose.' },
    ];
    const base = {
      patient: { found: true, quote: 'My father', segmentId: 'desc' },
      product: { found: true, quote: 'Calm Gummies', segmentId: 'desc' },
      seriousnessHints: [{ criterion: 'death' as const, quote: 'My father died', segmentId: 'desc' }],
    };
    const first = run({ segments: s.slice(0, 1), extract: extractOf({ ...base, outcomeOnly: true }) }).body;
    const r = run({ segments: s, prior: first, extract: extractOf({ ...base, reactions: [{ term: 'chest pain', quote: 'He had chest pain', segmentId: 'c1' }] }) });
    expect(r.status).toBe('valid');
    expect(r.dayZeroAt).toBe('2026-12-04T15:00:00Z');
  });

  it('suggests infection only for cosmetics', () => {
    const s: Segment[] = [{ id: 'desc', authorRole: 'customer', createdAt: '2026-12-01T15:00:00Z', text: 'The cream gave me an eye infection.' }];
    const extract = extractOf({ seriousnessHints: [{ criterion: 'infection', quote: 'an eye infection', segmentId: 'desc' }] });
    expect(run({ segments: s, extract }).body.seriousness.suggested).toEqual([]);
    const cosmetic = run({ segments: s, extract, settings: { ...settings, productType: 'cosmetic' } });
    expect(cosmetic.body.seriousness.suggested).toEqual([{ criterion: 'infection', quote: 'an eye infection', segmentId: 'desc' }]);
  });

  it('keeps confirmed only from a person, and never sets it itself', () => {
    const valid = run({ extract: t1 });
    expect(valid.status).toBe('valid');
    const confirmed = { ...valid.body, confirmedBy: 'acct-1', confirmedAt: '2026-12-05T00:00:00Z' };
    expect(run({ prior: confirmed, extract: t1 }).status).toBe('confirmed');
  });

  it('keeps a not-a-case request closed when no new reaction arrives', () => {
    const prior = { ...run({ extract: t1 }).body, notACase: { reason: 'no-health-effect' as const, by: 'acct-1', at: '2026-12-05T00:00:00Z' } };
    const r = run({ prior, extract: t1 });
    expect(r.status).toBe('not-a-case');
    expect(r.body.notACase?.reason).toBe('no-health-effect');
  });

  it('reopens a not-a-case request when a re-screen finds a new reaction', () => {
    const prior = { ...run({ extract: t1 }).body, notACase: { reason: 'no-health-effect' as const, by: 'acct-1', at: '2026-12-05T00:00:00Z' } };
    const s = [...segs, { id: 'c4', authorRole: 'customer' as const, createdAt: '2026-12-07T15:00:00Z', text: 'Now he is throwing up too.' }];
    const r = run({ segments: s, prior, extract: { ...t1, reactions: [...t1.reactions, { term: 'vomiting', quote: 'throwing up', segmentId: 'c4' }] } });
    expect(r.body.notACase).toBeUndefined();
    expect(r.status).toBe('valid');
    expect(r.body.reactions.map((x) => x.segmentId)).toEqual(['c2', 'c4']);
  });

  it('only returns statuses from CaseStatus and never not-a-case on its own', () => {
    const r = run({ extract: extractOf() });
    expect(r.status).toBe('needs-details');
    expect(r.body.notACase).toBeUndefined();
  });
});

describe('confirmMissing', () => {
  const needs = () => run({ extract: extractOf({ product: { found: true, quote: 'Calm Gummies', segmentId: 'desc' } }) }).body;

  it('throws NoFollowUpLogged without a follow-up', () => {
    expect(() => confirmMissing(needs(), 'patient', 'acct-1', '2026-12-06T00:00:00Z')).toThrow(NoFollowUpLogged);
  });

  it('throws NoFollowUpLogged when the follow-up asked for a different detail', () => {
    const body = { ...needs(), followUps: [{ at: '2026-12-04T00:00:00Z', byAccountId: 'acct-1', commentId: '10', askedFor: ['reaction' as const] }] };
    expect(() => confirmMissing(body, 'patient', 'acct-1', '2026-12-06T00:00:00Z')).toThrow(NoFollowUpLogged);
  });

  it('works after a logged follow-up asked for that detail, without changing the input', () => {
    const body = { ...needs(), followUps: [{ at: '2026-12-04T00:00:00Z', byAccountId: 'acct-1', commentId: '10', askedFor: ['patient' as const, 'reaction' as const] }] };
    const out = confirmMissing(body, 'patient', 'acct-2', '2026-12-06T00:00:00Z');
    expect(out.details.patient).toMatchObject({ state: 'confirmed-missing', confirmedMissingBy: 'acct-2', confirmedMissingAt: '2026-12-06T00:00:00Z' });
    expect(body.details.patient.state).toBe('not-found-yet');
    // It survives a re-screen that finds nothing new, and the case still needs details.
    const again = run({ prior: out, extract: extractOf() });
    expect(again.body.details.patient.state).toBe('confirmed-missing');
    expect(again.status).toBe('needs-details');
  });

  it('refuses to mark a found detail missing', () => {
    const body = { ...needs(), followUps: [{ at: '2026-12-04T00:00:00Z', byAccountId: 'acct-1', commentId: '10', askedFor: ['product' as const] }] };
    expect(() => confirmMissing(body, 'product', 'acct-1', '2026-12-06T00:00:00Z')).toThrow(DetailAlreadyFound);
  });
});

describe('NotACaseReason', () => {
  it('has no unrelated member', () => {
    expectTypeOf<Extract<NotACaseReason, 'unrelated'>>().toBeNever();
  });
});

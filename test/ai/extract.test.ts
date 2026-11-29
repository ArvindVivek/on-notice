import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanExtract, extract, withProductFallback } from '../../src/ai/extract';
import { EXTRACT_SYSTEM } from '../../src/ai/prompts';
import { EXTRACT_SCHEMA } from '../../src/ai/schemas';
import { EXTRACT_MAX_OUTPUT_TOKENS } from '../../src/config';
import type { ExtractOutput, Segment } from '../../src/domain/types';
import { llmFail, llmOk, setupFakes, type Fakes } from '../fakes';

const PRODUCTS = [{ name: 'Fernlight Night Serum', nicknames: ['the serum'] }];

const SEGMENTS: Segment[] = [
  { id: 'desc', authorRole: 'customer', createdAt: '2026-12-03T15:02:00Z', text: 'The serum made my eyelids puffy & sore.' },
  { id: '10023', authorRole: 'agent', createdAt: '2026-12-03T16:00:00Z', text: 'Is this for you? Are you 38?' },
  { id: '10024', authorRole: 'customer', createdAt: '2026-12-04T09:00:00Z', text: 'Yes, me. I am 38.' },
];

const none = { found: false, quote: '', segmentId: '' };
const output = (over: Partial<ExtractOutput> = {}): ExtractOutput => ({
  patient: { found: true, quote: 'I am 38', segmentId: '10024' },
  reporter: none,
  product: { found: true, quote: 'The serum', segmentId: 'desc' },
  reactions: [{ term: 'puffy eyelids', quote: 'eyelids puffy &amp; sore', segmentId: 'desc' }],
  seriousnessHints: [],
  reporterView: { present: false, quote: '', segmentId: '' },
  hearsay: false,
  outcomeOnly: false,
  ...over,
});

let f: Fakes;
const saved = process.env.LLM_TIER_EXTRACT;
beforeEach(() => {
  f = setupFakes();
  delete process.env.LLM_TIER_EXTRACT;
});
afterEach(() => {
  if (saved === undefined) delete process.env.LLM_TIER_EXTRACT;
  else process.env.LLM_TIER_EXTRACT = saved;
});

describe('extract', () => {
  it('sends dz.extract on the fast tier by default with the extract prompt and schema', async () => {
    f.kit.llm.on('dz.extract', () => llmOk(output()));
    await extract(SEGMENTS, PRODUCTS);
    const req = f.kit.llm.calls[0]!;
    expect(req.job).toBe('dz.extract');
    expect(req.tier).toBe('fast');
    expect(req.system).toBe(EXTRACT_SYSTEM);
    expect(req.schema).toEqual(EXTRACT_SCHEMA);
    expect(req.maxOutputTokens).toBe(EXTRACT_MAX_OUTPUT_TOKENS);
    expect(Object.keys(req)).not.toContain('installId');
  });

  it('switches to the smart tier when LLM_TIER_EXTRACT=smart', async () => {
    process.env.LLM_TIER_EXTRACT = 'smart';
    f.kit.llm.on('dz.extract', () => llmOk(output(), 'claude-sonnet-5-5'));
    const r = await extract(SEGMENTS, PRODUCTS);
    expect(f.kit.llm.calls[0]!.tier).toBe('smart');
    expect(r.ok && r.model).toBe('claude-sonnet-5-5');
  });

  it('returns the details, repairs an escaped quote, and reports tokens', async () => {
    f.kit.llm.on('dz.extract', () => llmOk(output()));
    const r = await extract(SEGMENTS, PRODUCTS);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.patient).toEqual({ found: true, quote: 'I am 38', segmentId: '10024' });
    expect(r.data.reactions).toEqual([{ term: 'puffy eyelids', quote: 'eyelids puffy & sore', segmentId: 'desc' }]);
    expect(r.tokens).toBe(1100);
  });

  it('never takes evidence from an app message or an unknown message', () => {
    const app: Segment = { id: 'a1', authorRole: 'app', createdAt: '2026-12-04T10:00:00Z', text: 'On Notice: patient 38, hospital stay.' };
    const data = cleanExtract(
      output({
        patient: { found: true, quote: 'patient 38', segmentId: 'a1' },
        product: { found: true, quote: 'The serum', segmentId: 'c404' },
        reactions: [
          { term: 'puffy eyelids', quote: 'eyelids puffy', segmentId: 'desc' },
          { term: 'x', quote: 'hospital stay', segmentId: 'a1' },
        ],
        seriousnessHints: [{ criterion: 'hospitalization', quote: 'hospital stay', segmentId: 'a1' }],
        reporterView: { present: true, quote: 'hospital stay', segmentId: 'a1' },
      }),
      [...SEGMENTS, app],
    );
    expect(data.patient).toEqual(none);
    expect(data.product).toEqual(none);
    expect(data.reactions).toEqual([{ term: 'puffy eyelids', quote: 'eyelids puffy', segmentId: 'desc' }]);
    expect(data.seriousnessHints).toEqual([]);
    expect(data.reporterView).toEqual({ present: false, quote: '', segmentId: '' });
  });

  it('keeps evidence from an agent message: an agent note of a call is a report received (design 2.6)', () => {
    const data = cleanExtract(output({ patient: { found: true, quote: 'Are you 38?', segmentId: '10023' } }), SEGMENTS);
    expect(data.patient).toEqual({ found: true, quote: 'Are you 38?', segmentId: '10023' });
  });

  it('falls back to the first product mention code finds when the model product quote is not in the text', async () => {
    f.kit.llm.on('dz.extract', () => llmOk(output({ product: { found: true, quote: 'Fernlight Night Serum', segmentId: 'desc' } })));
    const r = await extract(SEGMENTS, PRODUCTS);
    if (!r.ok) throw new Error('expected ok');
    expect(r.data.product).toEqual({ found: true, quote: 'The serum', segmentId: 'desc' });
  });

  it('keeps a verified model product quote and leaves a missing one missing when no product is named', () => {
    const kept = withProductFallback(output(), SEGMENTS, PRODUCTS);
    expect(kept.product).toEqual({ found: true, quote: 'The serum', segmentId: 'desc' });
    const plain: Segment[] = [{ id: 'desc', authorRole: 'customer', createdAt: '2026-12-03T15:02:00Z', text: 'My eyelids are puffy.' }];
    expect(withProductFallback(output({ product: none }), plain, PRODUCTS).product).toEqual(none);
  });

  it('a malformed answer is invalid_output', async () => {
    f.kit.llm.on('dz.extract', () => llmOk({ patient: 'Jo' }));
    expect(await extract(SEGMENTS, PRODUCTS)).toEqual({ ok: false, reason: 'invalid_output' });
  });

  it.each(['refused', 'invalid_output', 'cap_reached', 'timeout'] as const)('a %s result passes through', async (reason) => {
    f.kit.llm.on('dz.extract', () => llmFail(reason));
    expect(await extract(SEGMENTS, PRODUCTS)).toEqual({ ok: false, reason });
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { baseline, careful } from '../../src/ai/baseline';
import { BASELINE_USER, CAREFUL_SYSTEM } from '../../src/ai/prompts';
import { BASELINE_SCHEMA, CAREFUL_SCHEMA } from '../../src/ai/schemas';
import { BASELINE_MAX_OUTPUT_TOKENS, CAREFUL_MAX_OUTPUT_TOKENS } from '../../src/config';
import type { Segment } from '../../src/domain/types';
import { llmFail, llmOk, setupFakes, type Fakes } from '../fakes';

const SEGMENTS: Segment[] = [
  { id: 'desc', authorRole: 'customer', createdAt: '2026-12-03T15:02:00Z', text: 'My order is late.' },
];

let f: Fakes;
beforeEach(() => {
  f = setupFakes();
});

describe('baseline (plain)', () => {
  it('asks the one-line question with no system text, fast tier', async () => {
    f.kit.llm.on('dz.baseline', () => llmOk({ answer: 'no' }));
    const r = await baseline(SEGMENTS);
    expect(r).toEqual({ ok: true, answer: false });
    const req = f.kit.llm.calls[0]!;
    expect(BASELINE_USER).toBe('Does this support ticket mention a possible side effect? Answer yes or no.');
    expect(req).toMatchObject({ job: 'dz.baseline', tier: 'fast', system: '', schema: BASELINE_SCHEMA });
    expect(req.maxOutputTokens).toBe(BASELINE_MAX_OUTPUT_TOKENS);
    expect(req.user.startsWith(`${BASELINE_USER}\n\n<message id="desc"`)).toBe(true);
  });

  it('yes is true; failures pass through', async () => {
    f.kit.llm.on('dz.baseline', () => llmOk({ answer: 'yes' }));
    expect(await baseline(SEGMENTS)).toEqual({ ok: true, answer: true });
    f.kit.llm.on('dz.baseline', () => llmFail('timeout'));
    expect(await baseline(SEGMENTS)).toEqual({ ok: false, reason: 'timeout' });
    f.kit.llm.on('dz.baseline', () => llmOk({ answer: 'maybe' }));
    expect(await baseline(SEGMENTS)).toEqual({ ok: false, reason: 'invalid_output' });
  });
});

describe('careful', () => {
  const products = [{ name: 'Fernlight Night Serum', nicknames: [] }];

  it('sends the careful prompt on the fast tier and maps empty strings to null', async () => {
    f.kit.llm.on('dz.careful', () => llmOk({ possibleSideEffect: false, startDate: '', startMessageId: '', quotes: [] }));
    expect(await careful(SEGMENTS, products)).toEqual({
      ok: true,
      possibleSideEffect: false,
      startDate: null,
      startMessageId: null,
      quotes: [],
    });
    const req = f.kit.llm.calls[0]!;
    expect(req).toMatchObject({ job: 'dz.careful', tier: 'fast', system: CAREFUL_SYSTEM, schema: CAREFUL_SCHEMA });
    expect(req.maxOutputTokens).toBe(CAREFUL_MAX_OUTPUT_TOKENS);
    expect(req.user).toContain('<products>Fernlight Night Serum</products>');
  });

  it('keeps the answer as written: quotes are not verified or repaired', async () => {
    const quotes = [{ segmentId: 'desc', text: 'words that are not there' }];
    f.kit.llm.on('dz.careful', () =>
      llmOk({ possibleSideEffect: true, startDate: '2026-12-03', startMessageId: 'desc', quotes }),
    );
    expect(await careful(SEGMENTS, products)).toEqual({
      ok: true,
      possibleSideEffect: true,
      startDate: '2026-12-03',
      startMessageId: 'desc',
      quotes,
    });
  });

  it('failures pass through', async () => {
    f.kit.llm.on('dz.careful', () => llmFail('refused'));
    expect(await careful(SEGMENTS, products)).toEqual({ ok: false, reason: 'refused' });
  });
});

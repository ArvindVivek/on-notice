import { beforeEach, describe, expect, it } from 'vitest';
import { RECALL_NET_REASON, SCREEN_FAILSAFE_REASON, screen } from '../../src/ai/screen';
import { SCREEN_SYSTEM } from '../../src/ai/prompts';
import { SCREEN_SCHEMA } from '../../src/ai/schemas';
import { SAMPLE_PRODUCTS, SCREEN_MAX_OUTPUT_TOKENS, SCREEN_MAX_QUOTES, SCREEN_MAX_REASON_CHARS } from '../../src/config';
import type { Segment } from '../../src/domain/types';
import { llmFail, llmOk, setupFakes, type Fakes } from '../fakes';

const PRODUCTS = SAMPLE_PRODUCTS.map((p) => ({ name: p.name, nicknames: [...p.nicknames] }));

const SEGMENTS: Segment[] = [
  {
    id: 'desc',
    authorRole: 'customer',
    createdAt: '2026-12-03T15:02:00Z',
    text: 'Please skip my next box. After two nights on Fernlight my eyelids puffed up and itched, I’m 38.',
  },
  { id: '10023', authorRole: 'agent', createdAt: '2026-12-03T16:00:00Z', text: 'Sorry to hear your eyelids puffed up.' },
  { id: '10024', authorRole: 'customer', createdAt: '2026-12-04T09:00:00Z', text: 'Also a rash on my neck & chin.' },
  { id: '10025', authorRole: 'app', createdAt: '2026-12-04T10:00:00Z', text: 'On Notice: reaction "eyelids puffed up" found.' },
];

/** A request with no health word and no product: the recall net stays out of it. */
const SHIPPING: Segment[] = [{ id: 'desc', authorRole: 'customer', createdAt: '2026-12-03T15:02:00Z', text: 'Where is my order? It was due Monday.' }];

let f: Fakes;
beforeEach(() => {
  f = setupFakes();
});

const answer = (quotes: { segmentId: string; text: string }[], reason = 'Swollen eyelids after the serum.', flag = true) =>
  llmOk({ possibleSideEffect: flag, quotes, reason });

describe('screen', () => {
  it('sends one fast-tier dz.screen call with the screen prompt, schema and escaped messages', async () => {
    f.kit.llm.on('dz.screen', () => answer([]));
    await screen(SEGMENTS, PRODUCTS);
    expect(f.kit.llm.calls).toHaveLength(1);
    const req = f.kit.llm.calls[0]!;
    expect(req.job).toBe('dz.screen');
    expect(req.tier).toBe('fast');
    expect(req.system).toBe(SCREEN_SYSTEM);
    expect(req.schema).toEqual(SCREEN_SCHEMA);
    expect(req.maxOutputTokens).toBe(SCREEN_MAX_OUTPUT_TOKENS);
    expect(req.user).toContain('<products>Restwell Sleep Gummies');
    expect(req.user).toContain('<message id="10023" from="agent"');
    expect(req.user).toContain('neck &amp; chin');
  });

  it('keeps verified customer quotes as the customer wrote them and reports model and tokens', async () => {
    // The model straightened the apostrophe; verify folds it and the original characters are kept.
    f.kit.llm.on('dz.screen', () => answer([{ segmentId: 'desc', text: "my eyelids puffed up and itched, I'm 38" }]));
    const r = await screen(SEGMENTS, PRODUCTS);
    expect(r).toEqual({
      ok: true,
      flagged: true,
      failSafe: false,
      quotes: [{ segmentId: 'desc', text: 'my eyelids puffed up and itched, I’m 38' }],
      reason: 'Swollen eyelids after the serum.',
      quotesDropped: 0,
      model: 'claude-haiku-5-5',
      tokens: 1100,
    });
  });

  it('drops quotes that fail verify, name an unknown message, or come from the app, and counts them', async () => {
    f.kit.llm.on('dz.screen', () =>
      answer([
        { segmentId: 'desc', text: 'my eyelids swelled shut' }, // not in the text
        { segmentId: 'c99', text: 'eyelids puffed up' }, // no such message
        { segmentId: '10025', text: 'eyelids puffed up' }, // app: never evidence
        { segmentId: 'desc', text: 'eyelids puffed up' },
      ]),
    );
    const r = await screen(SEGMENTS, PRODUCTS);
    expect(r.ok && r.quotes).toEqual([{ segmentId: 'desc', text: 'eyelids puffed up' }]);
    expect(r.ok && r.quotesDropped).toBe(3);
    expect(r.ok && r.flagged).toBe(true);
  });

  it('keeps a verified agent quote: an agent note of a call is a report received (design 2.6)', async () => {
    f.kit.llm.on('dz.screen', () => answer([{ segmentId: '10023', text: 'your eyelids puffed up' }]));
    const r = await screen(SEGMENTS, PRODUCTS);
    expect(r.ok && r.quotes).toEqual([{ segmentId: '10023', text: 'your eyelids puffed up' }]);
    expect(r.ok && r.quotesDropped).toBe(0);
  });

  it('the recall net turns a "no" into a flag when a message names a body outcome and a product', async () => {
    f.kit.llm.on('dz.screen', () => answer([], 'A request to skip a box.', false));
    const r = await screen(SEGMENTS, PRODUCTS);
    expect(r).toMatchObject({ ok: true, flagged: true, failSafe: false, quotes: [], reason: RECALL_NET_REASON, quotesDropped: 0 });
    expect(RECALL_NET_REASON).toBe('Mentions a health problem and one of the products. A person should look.');
  });

  it('the recall net never reads app messages', async () => {
    f.kit.llm.on('dz.screen', () => answer([], 'A shipping question.', false));
    const app: Segment = { id: 'a1', authorRole: 'app', createdAt: '2026-12-03T16:00:00Z', text: 'Fernlight: rash reported.' };
    const r = await screen([...SHIPPING, app], PRODUCTS);
    expect(r.ok && r.flagged).toBe(false);
  });

  it('accepts a quote the model copied in escaped form', async () => {
    f.kit.llm.on('dz.screen', () => answer([{ segmentId: '10024', text: 'rash on my neck &amp; chin' }]));
    const r = await screen(SEGMENTS, PRODUCTS);
    expect(r.ok && r.quotes).toEqual([{ segmentId: '10024', text: 'rash on my neck & chin' }]);
  });

  it(`trims to ${SCREEN_MAX_QUOTES} quotes and the reason to ${SCREEN_MAX_REASON_CHARS} characters`, async () => {
    const long = 'x'.repeat(SCREEN_MAX_REASON_CHARS + 50);
    f.kit.llm.on('dz.screen', () =>
      answer(
        [
          { segmentId: 'desc', text: 'eyelids puffed up' },
          { segmentId: 'desc', text: 'itched' },
          { segmentId: 'desc', text: 'Fernlight' },
          { segmentId: '10024', text: 'a rash on my neck' },
          { segmentId: 'desc', text: 'two nights' },
        ],
        long,
      ),
    );
    const r = await screen(SEGMENTS, PRODUCTS);
    expect(r.ok && r.quotes).toHaveLength(SCREEN_MAX_QUOTES);
    expect(r.ok && r.reason).toHaveLength(SCREEN_MAX_REASON_CHARS);
    expect(r.ok && r.quotesDropped).toBe(0);
  });

  it('passes a not-flagged answer through', async () => {
    f.kit.llm.on('dz.screen', () => answer([], 'A shipping question.', false));
    const r = await screen(SHIPPING, PRODUCTS);
    expect(r.ok && r.flagged).toBe(false);
    expect(r.ok && r.failSafe).toBe(false);
    expect(r.ok && r.reason).toBe('A shipping question.');
  });

  it.each(['refused', 'invalid_output'] as const)('a %s result fails safe: flagged with the fixed reason', async (reason) => {
    f.kit.llm.on('dz.screen', () => llmFail(reason));
    const r = await screen(SEGMENTS, PRODUCTS);
    expect(r).toMatchObject({ ok: true, flagged: true, failSafe: true, quotes: [], reason: SCREEN_FAILSAFE_REASON, quotesDropped: 0 });
    expect(SCREEN_FAILSAFE_REASON).toBe('On Notice could not read this request. A person should look.');
  });

  it('a malformed answer that slipped past the kit also fails safe', async () => {
    f.kit.llm.on('dz.screen', () => llmOk({ possibleSideEffect: 'no', quotes: 'none' }));
    const r = await screen(SEGMENTS, PRODUCTS);
    expect(r).toMatchObject({ ok: true, flagged: true, failSafe: true });
  });

  it.each(['cap_reached', 'ai_off', 'timeout', 'provider_error'] as const)('a %s result passes through as ok: false', async (reason) => {
    f.kit.llm.on('dz.screen', () => llmFail(reason));
    expect(await screen(SEGMENTS, PRODUCTS)).toEqual({ ok: false, reason });
  });

  it('never passes an install id or calls anything but generateJSON', async () => {
    f.kit.llm.on('dz.screen', () => answer([]));
    await screen(SEGMENTS, PRODUCTS);
    expect(Object.keys(f.kit.llm.calls[0]!).sort()).toEqual(['job', 'maxOutputTokens', 'schema', 'system', 'tier', 'user']);
  });
});

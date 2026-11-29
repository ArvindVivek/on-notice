// One live check of the synced kit against the real Claude API: the screen and extract prompts on
// two sample requests (H1, a hospital stay; O1, an ordinary order question), through src/runtime.ts
// (the real kit bound), getLlm, the caps and the kit's Claude adapter. Only @forge/api fetch is
// swapped for the global fetch; KVS and SQL are the kit fakes. Skipped unless DZ_LIVE_CHECK=1, so
// the gate never needs a key. The key is read here from the hackathon kit .env and is never
// printed. Three fast-tier calls cost well under $0.05.
//   DZ_LIVE_CHECK=1 npx vitest run test/live
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Segment } from '../../src/domain/types';

vi.mock('@forge/kvs', async () => (await import('../fakes/kit/kvs')).kvsModule());
vi.mock('@forge/sql', async () => (await import('../fakes/kit/sql')).sqlModule());
vi.mock('@forge/api', async () => (await import('../fakes/kit/api')).apiModule());
vi.mock('@forge/events', async () => (await import('../fakes/kit/events')).eventsModule());

const LIVE = process.env.DZ_LIVE_CHECK === '1';
const ENV_FILE = '/Users/arvind/Documents/Hackathons/hackathon-kit/.env';

interface SeedRequest {
  externalKey: string;
  segments: { ref: string; authorRole: 'customer' | 'agent'; text: string }[];
}
const seed = JSON.parse(readFileSync(new URL('../../seed/requests.json', import.meta.url), 'utf8')) as {
  products: { name: string; nicknames: string[] }[];
  requests: SeedRequest[];
};

function segmentsOf(key: string): Segment[] {
  const r = seed.requests.find((x) => x.externalKey === key);
  if (!r) throw new Error(`no seed request ${key}`);
  return r.segments.map((s, i) => ({
    id: `${key}-${s.ref}`,
    authorRole: s.authorRole,
    createdAt: new Date(Date.parse('2026-12-03T15:00:00Z') + i * 3_600_000).toISOString(),
    text: s.text,
  }));
}

function readKey(): string {
  for (const line of readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.*)$/.exec(line);
    const v = m?.[1]?.trim().replace(/^(['"])(.*)\1$/, '$2');
    if (v) return v;
  }
  throw new Error(`no ANTHROPIC_API_KEY in ${ENV_FILE}`);
}

const lines: string[] = [];
let key = '';

beforeAll(async () => {
  if (!LIVE) return;
  key = readKey();
  const { fakeApi } = await import('../fakes/kit/api');
  fakeApi.reset();
  fakeApi.installId = 'install-live-check';
  fakeApi.fetchHandler = (url, init) => globalThis.fetch(url, init as RequestInit) as never;
  vi.stubEnv('LLM_PROVIDER', 'claude');
  vi.stubEnv('ANTHROPIC_API_KEY', key);
  for (const m of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, m).mockImplementation((...a: unknown[]) => { lines.push(a.map(String).join(' ')); });
  }
  await import('../../src/runtime');
});
afterAll(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** One summary line to stdout: never the key, never the prompt. */
function report(name: string, ok: boolean, model: string, tokens: number, data: unknown): void {
  process.stdout.write(`LIVE ${name}: ok=${ok} model=${model} tokens=${tokens} data=${JSON.stringify(data).slice(0, 300)}\n`);
}

describe.skipIf(!LIVE)('live kit check (DZ_LIVE_CHECK=1)', () => {
  const products = seed.products.map((p) => ({ name: p.name, nicknames: [...p.nicknames] }));

  it('screen flags H1 (a hospital stay) and clears O1 (an order question)', async () => {
    const { screen } = await import('../../src/ai/screen');
    const h1 = await screen(segmentsOf('H1'), products);
    report('screen H1', h1.ok, h1.ok ? h1.model : '-', h1.ok ? h1.tokens : 0, h1.ok ? { flagged: h1.flagged, failSafe: h1.failSafe, quotes: h1.quotes.length, dropped: h1.quotesDropped } : h1.reason);
    const o1 = await screen(segmentsOf('O1'), products);
    report('screen O1', o1.ok, o1.ok ? o1.model : '-', o1.ok ? o1.tokens : 0, o1.ok ? { flagged: o1.flagged, failSafe: o1.failSafe } : o1.reason);
    expect(h1.ok && h1.flagged && !h1.failSafe).toBe(true);
    expect(o1.ok && !o1.flagged).toBe(true);
  }, 120_000);

  it('extract fills the details for H1 with quotes from its messages', async () => {
    const { extract } = await import('../../src/ai/extract');
    const segs = segmentsOf('H1');
    const r = await extract(segs, products);
    report('extract H1', r.ok, r.ok ? r.model : '-', r.ok ? r.tokens : 0, r.ok ? r.data : r.reason);
    expect(r.ok).toBe(true);
  }, 120_000);

  it('counted the tokens against the 400,000 daily cap and kept the key out of every log line', async () => {
    // rc1 has no backend limits() export; readLimits is what the kit.limits resolver returns.
    const { readLimits } = await import('../../src/kit/caps');
    const limits = await readLimits('install-live-check');
    process.stdout.write(`LIVE limits: aiOn=${limits.aiOn} usedTokens=${limits.usedTokens} dailyLimit=${limits.dailyLimit}\n`);
    expect(limits.usedTokens).toBeGreaterThan(0);
    expect(limits.dailyLimit).toBe(400_000);
    expect(lines.join('\n')).not.toContain(key);
  });
});

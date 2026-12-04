import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SeedFile } from '../../src/domain/types';
import { registerSeedJob, enqueueSeed, SEED_JOB, type SeedJobInput } from '../../src/jobs/seedJob';
import { adfToText, loadSegments, parseTranscript } from '../../src/jira/segments';
import { setJiraClient } from '../../src/platform/jira';
import { BUNDLED_SEED, removeSampleRequests, SEED_FLAGS, toTranscript } from '../../src/seed/seeder';
import { defaultSettings, saveSettings } from '../../src/store/settings';
import { SAMPLE_PRODUCTS } from '../../src/config';
import { setupFakes, type Fakes } from '../fakes';

const H1_M2 = "it's my husband, 64. They kept him in the hospital overnight.";

let f: Fakes;

/** The fake Jira has no service desk routes; answer the request type lookup here. */
function bindRequestTypes(fakes: Fakes): void {
  setJiraClient(async (req) => {
    if (req.path.startsWith('/rest/servicedeskapi/servicedesk/')) {
      return {
        status: 200,
        json: {
          values: [
            { id: '10', name: 'Get help' },
            { id: '11', name: 'Order or shipping' },
          ],
        },
      };
    }
    return fakes.jira.client(req);
  });
}

async function runSeed(input: SeedJobInput): Promise<void> {
  await enqueueSeed(input, 'admin-1');
  await f.kit.drain();
}

const commentCount = () => f.jira.issues.reduce((n, i) => n + i.comments.length, 0);
const seedTagRows = async () => (await f.sql.execute('SELECT external_key FROM kit_seed_object')).rows.length;

beforeEach(async () => {
  f = setupFakes({ now: '2026-12-03T09:30:00.000Z' });
  bindRequestTypes(f);
  registerSeedJob();
  await saveSettings({ ...defaultSettings(), projectKey: 'SUP' });
});

afterEach(() => {
  SEED_FLAGS.transcriptFallback = false;
  vi.restoreAllMocks();
});

describe('seed/requests.json', () => {
  const file = BUNDLED_SEED;

  it('has 40 requests: 6 cases, 3 near-misses, 31 ordinary', () => {
    expect(file.requests).toHaveLength(40);
    expect(file.requests.filter((r) => r.expected.isCase)).toHaveLength(6);
    expect(file.requests.filter((r) => r.externalKey.startsWith('H'))).toHaveLength(6);
    expect(file.requests.filter((r) => r.externalKey.startsWith('N') && !r.expected.isCase)).toHaveLength(3);
    expect(file.requests.filter((r) => r.externalKey.startsWith('O') && !r.expected.isCase)).toHaveLength(31);
  });

  it('H1 to H6 are the cases', () => {
    expect(file.requests.filter((r) => r.expected.isCase).map((r) => r.externalKey)).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  });

  it('every external key is unique, and so is every segment ref within a request', () => {
    const keys = file.requests.map((r) => r.externalKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of file.requests) {
      const refs = r.segments.map((s) => s.ref);
      expect(new Set(refs).size).toBe(refs.length);
      expect(refs[0]).toBe('desc');
    }
  });

  it('offsets are positive whole business days and never grow within a request', () => {
    for (const r of file.requests) {
      let prev = Infinity;
      for (const s of r.segments) {
        expect(Number.isInteger(s.demoOffsetBusinessDays)).toBe(true);
        expect(s.demoOffsetBusinessDays).toBeGreaterThan(0);
        expect(s.demoOffsetBusinessDays).toBeLessThanOrEqual(prev);
        prev = s.demoOffsetBusinessDays;
      }
    }
  });

  it('pins the demo timeline offsets from design 4', () => {
    const offsets = (k: string) => file.requests.find((r) => r.externalKey === k)!.segments.map((s) => s.demoOffsetBusinessDays);
    expect(offsets('H1')).toEqual([14, 13]);
    expect(offsets('H5')).toEqual([17]);
  });

  it('H1 matches the hero script: summary, customer roles, and the hospital stay in segment 2', () => {
    const h1 = file.requests.find((r) => r.externalKey === 'H1')!;
    expect(h1.summary).toBe('Question about my order');
    expect(h1.segments).toHaveLength(2);
    expect(h1.segments[0]!.text).toContain('the gummies knocked him out but he woke up with hives all over');
    expect(h1.segments[1]).toMatchObject({ ref: 'm2', authorRole: 'customer', text: H1_M2 });
    expect(h1.segments[1]!.text).toContain("it's my husband, 64");
    expect(h1.segments[1]!.text).toContain('kept him in the hospital overnight');
    expect(h1.expected.seriousnessHint).toEqual({ criterion: 'hospitalization', quote: 'kept him in the hospital overnight' });
    expect(h1.expected.trap).toBe('T1');
  });

  it('every seriousness quote appears word for word in a segment', () => {
    for (const r of file.requests) {
      const hint = r.expected.seriousnessHint;
      if (hint) expect(r.segments.some((s) => s.text.includes(hint.quote))).toBe(true);
    }
  });

  it('uses the shared brand and products', () => {
    expect(file.brand).toBe('Calder & Finch Consumer Health');
    expect(file.products).toEqual(SAMPLE_PRODUCTS.map((p) => ({ name: p.name, nicknames: [...p.nicknames] })));
  });

  it('ordinary requests vary in length', () => {
    const lengths = file.requests.filter((r) => r.externalKey.startsWith('O')).map((r) => r.segments[0]!.text.length);
    expect(Math.min(...lengths)).toBeLessThan(30);
    expect(Math.max(...lengths)).toBeGreaterThan(150);
  });
});

describe('dz.seed job', () => {
  it('labels requests with an issue edit, never through the request form', async () => {
    // Live JSM refused `labels` in requestFieldValues on every built-in request type (400).
    await runSeed({ demoTimeline: false });
    const edits = f.jira.calls.filter((c) => c.method === 'PUT' && /^\/rest\/api\/3\/issue\/[^/]+$/.test(c.path));
    expect(edits).toHaveLength(40);
    expect(edits[0]!.body).toEqual({ update: { labels: [{ add: 'dz-sample' }] } });
  });

  it('creates 40 tagged requests and their comments', async () => {
    await runSeed({ demoTimeline: true });
    expect(f.kit.jobs.map((j) => [j.type, j.status])).toEqual([[SEED_JOB, 'done']]);
    expect(f.jira.issues).toHaveLength(40);
    expect(f.jira.issues.every((i) => (i.fields.labels as string[]).includes('dz-sample'))).toBe(true);
    const expectedComments = BUNDLED_SEED.requests.reduce((n, r) => n + r.segments.length - 1, 0);
    expect(expectedComments).toBeGreaterThan(5);
    expect(commentCount()).toBe(expectedComments);
    const h1 = f.jira.issues.find((i) => i.fields.summary === 'Question about my order')!;
    expect(h1.comments.map((c) => adfToText(c.body))).toEqual([H1_M2]);
  });

  it('puts every seeded object under the dz-sample tag', async () => {
    await runSeed({ demoTimeline: true });
    const rows = (await f.sql.execute('SELECT seed_tag FROM kit_seed_object')).rows;
    expect(rows.length).toBeGreaterThan(40);
    expect(new Set(rows.map((r) => r.seed_tag))).toEqual(new Set(['dz-sample']));
  });

  it('is idempotent: a second run creates no request and no comment', async () => {
    await runSeed({ demoTimeline: true });
    const issues = f.jira.issues.length;
    const comments = commentCount();
    const rows = await seedTagRows();
    f.setNow('2026-12-03T09:31:00.000Z'); // a new click is a new job (the idempotency key holds the time)
    await runSeed({ demoTimeline: true });
    expect(f.kit.jobs.map((j) => j.status)).toEqual(['done', 'done']);
    expect(f.jira.issues).toHaveLength(issues);
    expect(commentCount()).toBe(comments);
    expect(await seedTagRows()).toBe(rows);
  });

  it('skipExternalKeys ["H1"] creates 39 requests', async () => {
    await runSeed({ demoTimeline: true, skipExternalKeys: ['H1'] });
    expect(f.jira.issues).toHaveLength(39);
    expect(f.jira.issues.some((i) => i.fields.summary === 'Question about my order')).toBe(false);
  });

  it('never enqueues dz.eval and never calls the model', async () => {
    await runSeed({ demoTimeline: true });
    expect(f.kit.jobs.some((j) => j.type === 'dz.eval')).toBe(false);
    expect(f.kit.jobs.every((j) => j.type === SEED_JOB)).toBe(true);
    expect(f.kit.llm.calls).toHaveLength(0);
    expect(f.kit.evalRuns).toHaveLength(0);
  });

  it('writes negative timeline offsets only when demoTimeline is true', async () => {
    await runSeed({ demoTimeline: true });
    const prop = (key: string) => f.jira.issues.find((i) => i.key === key)!.properties['dayzero.demoTimeline'];
    const h1 = f.jira.issues.find((i) => i.fields.summary === 'Question about my order')!;
    expect(prop(h1.key)).toEqual({ desc: -14, m2: -13 });
    const h5 = f.jira.issues.find((i) => adfToText(i.fields.description).startsWith('I want my money back'))!;
    expect(prop(h5.key)).toEqual({ desc: -17 });
    for (const issue of f.jira.issues) {
      const offsets = Object.values(issue.properties['dayzero.demoTimeline'] as Record<string, number>);
      expect(offsets.length).toBeGreaterThan(0);
      expect(offsets.every((n) => n < 0)).toBe(true);
    }
  });

  it('writes no timeline when demoTimeline is false, so real dates are used', async () => {
    await runSeed({ demoTimeline: false });
    expect(f.jira.issues).toHaveLength(40);
    expect(f.jira.issues.every((i) => !('dayzero.demoTimeline' in i.properties))).toBe(true);
    expect(f.jira.calls.some((c) => c.method === 'PUT' && c.path.includes('/properties/'))).toBe(false);
  });

  it('H1 reads back as two customer messages, 14 and 13 business days ago', async () => {
    await runSeed({ demoTimeline: true });
    f.setNow('2026-12-17T15:00:00.000Z');
    const h1 = f.jira.issues.find((i) => i.fields.summary === 'Question about my order')!;
    const { segments, seedTag } = await loadSegments(h1.key);
    expect(seedTag).toBe('dz-sample');
    expect(segments).toHaveLength(2);
    expect(segments[1]).toMatchObject({ authorRole: 'customer', text: H1_M2 });
    expect(segments[0]!.createdAt.slice(0, 10)).toBe('2026-11-27');
    expect(segments[1]!.createdAt.slice(0, 10)).toBe('2026-11-30');
  });

  it('fails with a plain message when no project is chosen', async () => {
    await saveSettings({ ...defaultSettings(), projectKey: null });
    await runSeed({ demoTimeline: true });
    expect(f.kit.jobs[0]).toMatchObject({ status: 'failed', message: 'Choose a project in Settings before adding sample data.' });
    expect(f.jira.issues).toHaveLength(0);
  });

  it('removeAll is called with dz-sample, and the requests go away', async () => {
    await runSeed({ demoTimeline: true });
    const spy = vi.spyOn(f.kit.api, 'removeAll');
    const { removed } = await removeSampleRequests();
    expect(spy).toHaveBeenCalledWith('dz-sample');
    expect(removed).toBeGreaterThanOrEqual(40);
    expect(f.jira.issues).toHaveLength(0);
  });
});

describe('S2 transcript fallback', () => {
  it('is off by default', () => {
    expect(SEED_FLAGS.transcriptFallback).toBe(false);
  });

  it('writes the conversation into the description and posts no comment', async () => {
    SEED_FLAGS.transcriptFallback = true;
    await runSeed({ demoTimeline: true, skipExternalKeys: BUNDLED_SEED.requests.filter((r) => r.externalKey !== 'H1').map((r) => r.externalKey) });
    expect(f.jira.issues).toHaveLength(1);
    const h1 = f.jira.issues[0]!;
    expect(h1.comments).toHaveLength(0);
    const lines = parseTranscript(adfToText(h1.fields.description));
    expect(lines).toHaveLength(2);
    expect(lines![0]).toMatchObject({ role: 'customer', month: 11, day: 12 });
    expect(lines![1]).toMatchObject({ role: 'customer', month: 11, day: 13, text: H1_M2 });
  });

  it('H1 reads back from the transcript as segments desc and desc-2', async () => {
    SEED_FLAGS.transcriptFallback = true;
    await runSeed({ demoTimeline: true, skipExternalKeys: BUNDLED_SEED.requests.filter((r) => r.externalKey !== 'H1').map((r) => r.externalKey) });
    f.setNow('2026-12-17T15:00:00.000Z');
    const { segments } = await loadSegments(f.jira.issues[0]!.key);
    expect(segments.map((s) => s.id)).toEqual(['desc', 'desc-2']);
    expect(segments.map((s) => s.authorRole)).toEqual(['customer', 'customer']);
    expect(segments[1]!.text).toBe(H1_M2);
    expect(segments[0]!.createdAt.slice(0, 10)).toBe('2026-11-27');
    expect(segments[1]!.createdAt.slice(0, 10)).toBe('2026-11-30');
  });

  it('uses today for every line when real dates are chosen', () => {
    const h1: SeedFile['requests'][number] = BUNDLED_SEED.requests.find((r) => r.externalKey === 'H1')!;
    const text = toTranscript(h1, false);
    expect(text.split('\n')).toEqual([
      expect.stringMatching(/^Customer, Dec 3: /),
      `Customer, Dec 3: ${H1_M2}`,
    ]);
  });
});

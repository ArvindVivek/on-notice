import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SeedFile } from '../../src/domain/types';
import { canUserView, loadSegments, setSeedFile } from '../../src/jira/segments';
import { setupFakes, type Fakes } from '../fakes';
import type { FakeIssue } from '../fakes/jira';
import commentsFixture from './fixtures/comments-real.json';
import issueFixture from './fixtures/issue-real.json';

const H1_M1 = 'the gummies knocked him out but he woke up with hives all over';
const H1_M2 = "it's my husband, 64. They kept him in the hospital overnight.";

/** H1 as WP4 will write it: both messages are the customer's. */
const TEST_SEED: SeedFile = {
  brand: 'Calder & Finch Consumer Health',
  products: [],
  requests: [
    {
      externalKey: 'H1',
      summary: 'Question about my order',
      requestType: 'Get help',
      segments: [
        { ref: 'desc', authorRole: 'customer', text: H1_M1, demoOffsetBusinessDays: -14 },
        { ref: 'm2', authorRole: 'customer', text: H1_M2, demoOffsetBusinessDays: -13 },
      ],
      expected: { isCase: true, seriousnessHint: { criterion: 'hospitalization', quote: 'kept him in the hospital overnight' } },
    },
  ],
};

/** Feeds the hand-written REST fixtures (issue + comment page) into the fake. */
function addFixtureIssue(f: Fakes): FakeIssue {
  const issue = {
    id: issueFixture.id,
    key: issueFixture.key,
    fields: issueFixture.fields,
    comments: commentsFixture.comments,
    properties: {},
  } as unknown as FakeIssue;
  f.jira.issues.push(issue);
  return issue;
}

/** Seeds H1 the way the seeder does: request, then message 2 as an app-authored comment. */
async function seedH1(f: Fakes, tag: string, description = H1_M1): Promise<string> {
  f.setNow('2026-12-03T09:30:00.000Z');
  const key = await f.kit.api.withSeedTag(tag, async () => {
    const sd = await f.kit.api.getServiceDeskId('SUP');
    const k = await f.kit.api.ensureRequest('H1', sd, { summary: 'Question about my order', description } as never);
    if (description === H1_M1) {
      f.setNow('2026-12-03T09:45:00.000Z');
      await f.kit.api.ensureComment('H1:m2', 'H1', H1_M2, { visibility: 'public' });
    }
    return k;
  });
  f.jira.issues.find((i) => i.key === key)!.properties['dayzero.demoTimeline'] = { desc: -14, m2: -13 };
  f.setNow('2026-12-17T15:00:00.000Z');
  return key;
}

let f: Fakes;
beforeEach(() => {
  f = setupFakes({ now: '2026-12-17T15:00:00.000Z' });
  setSeedFile(TEST_SEED);
});
afterEach(() => setSeedFile(null));

describe('loadSegments on a real request (REST fixtures)', () => {
  it('turns ADF into plain text and keeps real times', async () => {
    addFixtureIssue(f);
    const r = await loadSegments('SUP-7');
    expect(r.summary).toBe('Box arrived crushed');
    expect(r.projectKey).toBe('SUP');
    expect(r.requesterAccountId).toBe('cust-77');
    expect(r.seedTag).toBeNull();
    expect(r.segments[0]).toEqual({
      id: 'desc',
      authorRole: 'customer',
      createdAt: '2026-12-03T09:30:00.000Z',
      text: 'Order problem\nHi @Dana Lee, my order #4411 arrived\nlate.\n- box was crushed\n- two gummies missing\n3. refund\n4. reship\nORDER-4411\nSKU RW-30',
    });
  });

  it('maps roles from jsdPublic and the author, and skips empty comments', async () => {
    addFixtureIssue(f);
    const { segments } = await loadSegments('10107');
    expect(segments.map((s) => [s.id, s.authorRole])).toEqual([
      ['desc', 'customer'],
      ['30001', 'customer'], // the requester, public
      ['30002', 'agent'],
      ['30003', 'agent'], // internal note
      ['30004', 'app'], // the app's own account
      ['30005', 'agent'], // another person, not the requester
    ]);
    // "-0500" offsets become a UTC instant.
    expect(segments[2]!.createdAt).toBe('2026-12-03T16:00:00.000Z');
  });

  it('reads issue and comments as the app', async () => {
    addFixtureIssue(f);
    await loadSegments('SUP-7');
    expect(f.jira.calls.every((c) => c.as === 'app' && c.method === 'GET')).toBe(true);
  });

  it('never shifts a real request, even with a timeline property and the sample label', async () => {
    const issue = addFixtureIssue(f);
    issue.fields.labels = ['dz-sample'];
    issue.properties['dayzero.demoTimeline'] = { desc: -14 };
    const { segments } = await loadSegments('SUP-7');
    expect(segments[0]!.createdAt).toBe('2026-12-03T09:30:00.000Z');
    expect(f.jira.calls.some((c) => c.path.includes('properties'))).toBe(false);
  });

  it('a transcript-looking description on a real request stays one segment', async () => {
    f.jira.addIssue({ key: 'SUP-9', description: 'Customer, Dec 3: hello\nCustomer, Dec 4: again', created: '2026-12-04T10:00:00.000Z' });
    const { segments } = await loadSegments('SUP-9');
    expect(segments).toHaveLength(1);
    expect(segments[0]!.text).toBe('Customer, Dec 3: hello\nCustomer, Dec 4: again');
  });
});

describe('pagination', () => {
  it('reads every comment across pages', async () => {
    f.jira.addIssue({ key: 'SUP-1', description: 'hi', created: '2026-12-01T10:00:00.000Z' });
    for (let i = 0; i < 230; i++) {
      f.jira.addComment('SUP-1', { text: `c${i}`, created: `2026-12-02T10:00:00.${String(i).padStart(3, '0')}Z` });
    }
    const { segments } = await loadSegments('SUP-1');
    expect(segments).toHaveLength(231);
    expect(segments[230]!.text).toBe('c229');
    const pages = f.jira.calls.filter((c) => c.path.includes('/comment?'));
    expect(pages.map((c) => /startAt=(\d+)/.exec(c.path)![1])).toEqual(['0', '100', '200']);
  });
});

describe('sample requests (dz-sample)', () => {
  it("pins H1 message 2 as the customer's, though the app authored the comment", async () => {
    const key = await seedH1(f, 'dz-sample');
    const comment = f.jira.issues.find((i) => i.key === key)!.comments[0]!;
    expect(comment.author.accountType).toBe('app');
    const r = await loadSegments(key);
    expect(r.seedTag).toBe('dz-sample');
    expect(r.segments).toHaveLength(2);
    expect(r.segments[1]).toMatchObject({ id: comment.id, authorRole: 'customer', text: H1_M2 });
  });

  it('applies the demo timeline in business days from today, keeping the real time of day', async () => {
    const key = await seedH1(f, 'dz-sample');
    const { segments } = await loadSegments(key);
    // Thu Dec 17 minus 14 business days skips weekends and Thanksgiving (Thu Nov 26).
    expect(segments[0]!.createdAt).toBe('2026-11-27T09:30:00.000Z');
    expect(segments[1]!.createdAt).toBe('2026-11-30T09:45:00.000Z');
  });

  it('ignores the timeline and the seed roles for another seed tag', async () => {
    const key = await seedH1(f, 'other-tag');
    const r = await loadSegments(key);
    expect(r.seedTag).toBe('other-tag');
    expect(r.segments[0]!.createdAt).toBe('2026-12-03T09:30:00.000Z');
    expect(r.segments[1]!.authorRole).toBe('app');
  });

  it('S2 fallback: each transcript line is its own segment with its own time', async () => {
    const key = await seedH1(f, 'dz-sample', `Customer, Dec 3: ${H1_M1}\nCustomer, Dec 3: ${H1_M2}\nAgent, Dec 3: Thanks, we will call.`);
    const { segments } = await loadSegments(key);
    expect(segments).toEqual([
      { id: 'desc', authorRole: 'customer', createdAt: '2026-11-27T09:30:00.000Z', text: H1_M1 },
      { id: 'desc-2', authorRole: 'customer', createdAt: '2026-11-30T09:30:00.000Z', text: H1_M2 },
      // No timeline entry for line 3: the transcript's own date at the request's time of day.
      { id: 'desc-3', authorRole: 'agent', createdAt: '2026-12-03T09:30:00.000Z', text: 'Thanks, we will call.' },
    ]);
  });

  it('S2 fallback: a transcript date after the request date belongs to the year before', async () => {
    f.setNow('2027-01-05T08:00:00.000Z');
    const key = await f.kit.api.withSeedTag('dz-sample', async () => {
      const sd = await f.kit.api.getServiceDeskId('SUP');
      return f.kit.api.ensureRequest('X9', sd, { summary: 's', description: 'Customer, Dec 30: rash\nstill there' } as never);
    });
    const { segments } = await loadSegments(key);
    expect(segments).toEqual([{ id: 'desc', authorRole: 'customer', createdAt: '2026-12-30T08:00:00.000Z', text: 'rash\nstill there' }]);
  });
});

describe('canUserView', () => {
  it('asks Jira as the user', async () => {
    f.jira.addIssue({ key: 'SUP-1', created: '2026-12-01T10:00:00.000Z' });
    expect(await canUserView('SUP-1')).toBe(true);
    expect(f.jira.calls.at(-1)).toMatchObject({ as: 'user', method: 'GET' });
    expect(f.jira.calls.at(-1)!.path).toBe('/rest/api/3/mypermissions?issueKey=SUP-1&permissions=BROWSE_PROJECTS');
  });

  it('is false when the user may not browse, or the issue is missing', async () => {
    f.jira.addIssue({ key: 'SUP-1', created: '2026-12-01T10:00:00.000Z' });
    f.jira.denyView('user-1', 'SUP-1');
    expect(await canUserView('SUP-1')).toBe(false);
    expect(await canUserView('SUP-404')).toBe(false);
  });
});

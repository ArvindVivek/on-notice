import { describe, expect, it } from 'vitest';
import { BRAND } from '../../src/brand';
import { formatDateTimeUtc, handoffText } from '../../src/domain/summary';
import type { CaseBody, Detail, DetailKey, Segment } from '../../src/domain/types';

const KEY = 'SUP-140';
const RULE = '15 business days after day zero (US rule for supplements). Weekends and US federal holidays are skipped.';

const segments: Segment[] = [
  { id: 'desc', authorRole: 'customer', createdAt: '2026-12-01T09:00:00.000Z', text: 'I woke up with hives after the Restwell gummies.' },
  { id: '10001', authorRole: 'agent', createdAt: '2026-12-02T15:30:00.000Z', text: 'Sorry to hear that. Who took them?' },
  { id: '10002', authorRole: 'customer', createdAt: '2026-12-03T10:14:00.000Z', text: 'My husband, 64. They kept him in the hospital overnight.' },
];

function found(quote: string, segmentId: string, foundAt: string): Detail {
  return { state: 'found', source: 'quote', quote, segmentId, foundAt, searchedSegmentIds: [segmentId] };
}

function missing(searched: string[] = ['desc', '10001', '10002']): Detail {
  return { state: 'not-found-yet', source: null, quote: null, segmentId: null, foundAt: null, searchedSegmentIds: searched };
}

function makeBody(over: Partial<Record<DetailKey, Detail>> = {}, extra: Partial<CaseBody> = {}): CaseBody {
  return {
    details: {
      patient: found('My husband, 64', '10002', '2026-12-03T10:14:00.000Z'),
      reporter: { state: 'found', source: 'requester', quote: null, segmentId: null, foundAt: null, searchedSegmentIds: ['desc'] },
      reaction: found('woke up with hives', 'desc', '2026-12-01T09:00:00.000Z'),
      product: found('Restwell gummies', 'desc', '2026-12-01T09:00:00.000Z'),
      ...over,
    },
    reactions: [{ term: 'hives', quote: 'woke up with hives', segmentId: 'desc' }],
    seriousness: {
      suggested: [{ criterion: 'hospitalization', quote: 'kept him in the hospital overnight', segmentId: '10002' }],
      decided: null,
    },
    reporterView: null,
    flags: { hearsay: false, outcomeOnly: false },
    dayZero: { at: '2026-12-03T10:14:00.000Z', segmentId: '10002' },
    followUps: [],
    screenQuotes: [],
    models: { screen: 'test' },
    ...extra,
  };
}

const CITATION = /\[SUP-140, message \d+, [A-Z][a-z]{2}, [A-Z][a-z]{2} \d{1,2}, \d{4} \d{1,2}:\d{2} (am|pm) UTC\]$/;

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe('handoffText', () => {
  const text = handoffText(makeBody(), segments, KEY, RULE);
  const lines = text.split('\n');

  it('gives every reporting line a citation ending the line', () => {
    const cited = lines.filter((l) => l.trim() !== '' && !l.startsWith('Handoff summary for') && !l.startsWith('Prepared by'));
    expect(cited.length).toBeGreaterThan(6);
    for (const l of cited) expect(l, l).toMatch(CITATION);
  });

  it('writes dates out and says UTC', () => {
    expect(text).toContain('Thu, Dec 3, 2026 10:14 am UTC');
    expect(formatDateTimeUtc('2026-12-02T15:30:00.000Z')).toBe('Wed, Dec 2, 2026 3:30 pm UTC');
  });

  it('points each quote at the message it came from', () => {
    expect(text).toContain('Patient (D): "My husband, 64" [SUP-140, message 3, Thu, Dec 3, 2026 10:14 am UTC]');
    expect(text).toContain('Reaction (E.i): "woke up with hives" [SUP-140, message 1, Tue, Dec 1, 2026 9:00 am UTC]');
    expect(text).toContain('Product (G.k): "Restwell gummies" [SUP-140, message 1,');
    expect(text).toContain('Receipt date (C.1.4), day zero: Thu, Dec 3, 2026 10:14 am UTC [SUP-140, message 3,');
  });

  it('shows the requester as the reporter without a quote', () => {
    expect(text).toContain('Reporter (C.2.r): The customer who sent this request.');
  });

  it.each(['C.1.4', 'C.2.r', '(D)', 'E.i', 'G.k', 'H.1'])('shows the label %s exactly once', (label) => {
    expect(count(text, label)).toBe(1);
  });

  it('includes the prepared-by line built from the brand name', () => {
    expect(lines).toContain(`Prepared by ${BRAND.name} for review. Not a submission.`);
    expect(lines).toContain('Prepared by On Notice for review. Not a submission.');
  });

  it('prints "adverse event" exactly once and says "side effect (adverse event)" there', () => {
    expect(count(text.toLowerCase(), 'adverse event')).toBe(1);
    expect(text).toContain('side effect (adverse event)');
  });

  it('says plainly when a detail is not found yet', () => {
    const t = handoffText(makeBody({ patient: missing() }), segments, KEY, RULE);
    const line = t.split('\n').find((l) => l.startsWith('Patient (D)')) ?? '';
    expect(line).toContain('Not found yet. Looked in 3 messages and did not find this.');
    expect(line).toMatch(CITATION);
    expect(count(t, '(D)')).toBe(1);
  });

  it('says plainly when a detail is confirmed missing, and by whom', () => {
    const t = handoffText(
      makeBody({
        patient: { ...missing(), state: 'confirmed-missing', confirmedMissingBy: 'acct-sam', confirmedMissingAt: '2026-12-04T09:02:00.000Z' },
      }),
      segments,
      KEY,
      RULE,
    );
    const line = t.split('\n').find((l) => l.startsWith('Patient (D)')) ?? '';
    expect(line).toContain('Confirmed missing by acct-sam on Fri, Dec 4, 2026 9:02 am UTC');
    expect(line).toMatch(CITATION);
  });

  it('records seriousness only as a person decided it, with the quote', () => {
    const t = handoffText(
      makeBody({}, { seriousness: { ...makeBody().seriousness, decided: ['hospitalization'], decidedBy: 'acct-sam', decidedAt: '2026-12-04T09:00:00.000Z' } }),
      segments,
      KEY,
      RULE,
    );
    expect(t).toContain('Seriousness: Hospital stay, decided by acct-sam on Fri, Dec 4, 2026 9:00 am UTC.');
    expect(t).toContain('"kept him in the hospital overnight"');
    const undecided = handoffText(makeBody(), segments, KEY, RULE);
    expect(undecided).toContain('Seriousness: Not decided yet. A person decides.');
  });

  it('records the reporter view, the rule, follow-ups and the confirmation', () => {
    const t = handoffText(
      makeBody(
        {},
        {
          reporterView: { quote: "I'm sure it's unrelated", segmentId: '10002' },
          followUps: [{ at: '2026-12-04T09:02:00.000Z', byAccountId: 'acct-sam', commentId: '10001', askedFor: ['patient'] }],
          confirmedBy: 'acct-lee',
          confirmedAt: '2026-12-05T08:00:00.000Z',
        },
      ),
      segments,
      KEY,
      RULE,
    );
    expect(t).toContain("Reporter's view (recorded, does not change the case): \"I'm sure it's unrelated\"");
    expect(t).toContain(`Reporting rule: ${RULE}`);
    expect(t).toContain('Follow-up: Fri, Dec 4, 2026 9:02 am UTC by acct-sam, asked for patient. [SUP-140, message 2,');
    expect(t).toContain('Confirmed by a person: acct-lee on Sat, Dec 5, 2026 8:00 am UTC.');
    for (const l of t.split('\n').filter((x) => x.trim() !== '' && !x.startsWith('Handoff summary for') && !x.startsWith('Prepared by'))) {
      expect(l, l).toMatch(CITATION);
    }
  });

  it('lists a second reaction on its own line without repeating the label', () => {
    const t = handoffText(
      makeBody({}, { reactions: [{ term: 'hives', quote: 'woke up with hives', segmentId: 'desc' }, { term: 'swelling', quote: 'his lips swelled', segmentId: '10002' }] }),
      segments,
      KEY,
      RULE,
    );
    expect(t).toContain('  Also: swelling, "his lips swelled" [SUP-140, message 3,');
    expect(count(t, 'E.i')).toBe(1);
  });

  it('still produces a cited line when day zero is not set', () => {
    const t = handoffText(makeBody({}, { dayZero: null }), segments, KEY, RULE);
    expect(t).toContain('Receipt date (C.1.4), day zero: Not set yet.');
  });
});

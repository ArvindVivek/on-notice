import { describe, expect, it } from 'vitest';
import { draftFollowUp } from '../../src/domain/followup';
import { DETAIL_KEYS } from '../../src/domain/types';
import type { CaseBody, Detail, DetailKey } from '../../src/domain/types';

const EMERGENCY = 'If this is an emergency, call your local emergency number.';

function detail(state: Detail['state']): Detail {
  return {
    state,
    source: state === 'found' ? 'quote' : null,
    quote: state === 'found' ? 'a quote' : null,
    segmentId: state === 'found' ? 'desc' : null,
    foundAt: state === 'found' ? '2026-12-01T09:00:00.000Z' : null,
    searchedSegmentIds: ['desc'],
  };
}

function bodyWith(states: Record<DetailKey, Detail['state']>): CaseBody {
  return {
    details: {
      patient: detail(states.patient),
      reporter: detail(states.reporter),
      reaction: detail(states.reaction),
      product: detail(states.product),
    },
    reactions: [],
    seriousness: { suggested: [], decided: null },
    reporterView: null,
    flags: { hearsay: false, outcomeOnly: false },
    dayZero: null,
    followUps: [],
    screenQuotes: [],
    models: { screen: 'test' },
  };
}

const ALL_FOUND = { patient: 'found', reporter: 'found', reaction: 'found', product: 'found' } as const;

const CASES: { name: string; states: Record<DetailKey, Detail['state']> }[] = [
  { name: 'all four missing', states: { patient: 'not-found-yet', reporter: 'not-found-yet', reaction: 'not-found-yet', product: 'not-found-yet' } },
  { name: 'only patient missing', states: { ...ALL_FOUND, patient: 'not-found-yet' } },
  { name: 'reaction and product missing', states: { ...ALL_FOUND, reaction: 'not-found-yet', product: 'not-found-yet' } },
  { name: 'one missing, one confirmed missing', states: { ...ALL_FOUND, reporter: 'not-found-yet', patient: 'confirmed-missing' } },
  { name: 'only confirmed missing', states: { ...ALL_FOUND, patient: 'confirmed-missing', product: 'confirmed-missing' } },
];

const FORBIDDEN = [/consent/i, /diagnos/i, /\bdose/i, /should stop taking/i, /stop taking/i, /\bmedical advice/i, /\bsee a doctor/i];

describe('draftFollowUp', () => {
  it.each(CASES)('asks for exactly the not-found-yet details: $name', ({ states }) => {
    const expected = DETAIL_KEYS.filter((k) => states[k] === 'not-found-yet');
    const { text, askedFor } = draftFollowUp(bodyWith(states), 'Restwell gummies');
    expect(askedFor).toEqual(expected);
    // One bullet per asked-for detail, and no others.
    expect(text.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(expected.length);
  });

  it('asks about the right thing for each detail', () => {
    const { text } = draftFollowUp(bodyWith({ patient: 'not-found-yet', reporter: 'not-found-yet', reaction: 'not-found-yet', product: 'not-found-yet' }), null);
    expect(text).toContain('Who had the problem');
    expect(text).toContain('Who is writing to us');
    expect(text).toContain('What happened');
    expect(text).toContain('Which product it was');
  });

  it('does not ask about a detail that is found', () => {
    const { text } = draftFollowUp(bodyWith({ ...ALL_FOUND, reaction: 'not-found-yet' }), null);
    expect(text).toContain('What happened');
    expect(text).not.toContain('Who had the problem');
    expect(text).not.toContain('Which product it was');
    expect(text).not.toContain('Who is writing to us');
  });

  it('uses the customer words for the product when given, and skips them otherwise', () => {
    const states = { ...ALL_FOUND, patient: 'not-found-yet' } as const;
    expect(draftFollowUp(bodyWith(states), 'Restwell gummies').text).toContain('about Restwell gummies');
    expect(draftFollowUp(bodyWith(states), '  ').text).not.toContain('about');
    expect(draftFollowUp(bodyWith(states), null).text).toContain('Thank you for telling us.');
  });

  it('always includes the emergency line', () => {
    for (const { states } of CASES) {
      expect(draftFollowUp(bodyWith(states), null).text).toContain(EMERGENCY);
    }
    expect(draftFollowUp(bodyWith(ALL_FOUND), null).text).toContain(EMERGENCY);
  });

  it('returns a short thank-you with askedFor [] when nothing is missing', () => {
    const { text, askedFor } = draftFollowUp(bodyWith(ALL_FOUND), 'Restwell gummies');
    expect(askedFor).toEqual([]);
    expect(text).toContain('Thank you for the details you sent about Restwell gummies.');
    expect(text).not.toContain('could you tell us');
    expect(text.split('\n').filter((l) => l.startsWith('- '))).toHaveLength(0);
    expect(text.split('\n').length).toBeLessThan(14);
  });

  it('never asks for consent or gives medical advice, in any draft', () => {
    const drafts = [
      ...CASES.map(({ states }) => draftFollowUp(bodyWith(states), 'Restwell gummies').text),
      draftFollowUp(bodyWith(ALL_FOUND), null).text,
    ];
    for (const text of drafts) {
      for (const re of FORBIDDEN) expect(text, String(re)).not.toMatch(re);
    }
  });

  it('is the same every time for the same input (fixed template, no AI)', () => {
    const body = bodyWith({ ...ALL_FOUND, patient: 'not-found-yet' });
    expect(draftFollowUp(body, 'x').text).toBe(draftFollowUp(body, 'x').text);
  });
});

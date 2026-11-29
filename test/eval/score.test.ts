import { describe, expect, it } from 'vitest';
import {
  countQuotes,
  emptyRun,
  recordToRow,
  rowToRecord,
  scoreRow,
  scoreTraps,
  summarizeCareful,
  summarizeDayZero,
  type CarefulOutcome,
  type DayZeroOutcome,
  type TicketRun,
} from '../../eval/score';
import { defaultSettings } from '../../src/store/settings';
import type {
  CarefulResult,
  EvalLabel,
  EvalTicket,
  ExtractOutput,
  ExtractResult,
  ScreenResult,
  Segment,
  TrapId,
} from '../../src/domain/types';

// ---------------------------------------------------------------- hand-built result set

function ticket(id: string, label: Partial<EvalLabel> & { isCase: boolean }, kind?: EvalTicket['kind']): EvalTicket {
  return {
    id,
    kind: kind ?? (label.isCase ? 'case' : 'ordinary'),
    segments: [{ id: 'desc', authorRole: 'customer', offsetMinutes: 0, text: 'text' }],
    label: { dayZeroSegmentId: null, details: null, trap: null, ...label },
  };
}

function dz(over: Partial<DayZeroOutcome> = {}): DayZeroOutcome {
  return {
    flagged: true,
    dayZeroSegmentId: 'desc',
    outcomeOnly: false,
    hearsay: false,
    productSegmentId: 'desc',
    reactionCount: 1,
    quotesShown: 0,
    quotesInText: 0,
    quotesDropped: 0,
    failed: null,
    ...over,
  };
}

const run = (ticketId: string, dayzero: DayZeroOutcome | null, plain: boolean | null = null, careful: CarefulOutcome | null = null): TicketRun => ({
  ticketId,
  dayzero,
  plain: plain === null ? null : { flagged: plain, failed: null },
  careful,
});

/**
 * Four cases and six other tickets. On Notice flags c1, c2, c3 (a miss on c4) and wrongly flags n2 and n4.
 * So: found 3/4, flagged 5, false alarms 2, start date right 3/4, traps wrong 2 of 5 kinds.
 */
const TICKETS: EvalTicket[] = [
  ticket('c1', { isCase: true, dayZeroSegmentId: 'm2', trap: 'T1' }),
  ticket('c2', { isCase: true, dayZeroSegmentId: 'desc' }),
  ticket('c3', { isCase: true, dayZeroSegmentId: null, trap: 'T3', outcomeOnly: true }),
  ticket('c4', { isCase: true, dayZeroSegmentId: 'desc', trap: 'T2' }),
  ticket('n1', { isCase: false }),
  ticket('n2', { isCase: false }),
  ticket('n3', { isCase: false, trap: 'T9' }, 'near-miss'),
  ticket('n4', { isCase: false, trap: 'T12' }, 'near-miss'),
  ticket('n5', { isCase: false }),
  ticket('n6', { isCase: false }),
];

const DZ_RUNS: TicketRun[] = [
  run('c1', dz({ dayZeroSegmentId: 'm2', quotesShown: 2, quotesInText: 2, quotesDropped: 1 }), true),
  run('c2', dz({ quotesShown: 2, quotesInText: 2 }), true),
  run('c3', dz({ dayZeroSegmentId: null, outcomeOnly: true, quotesShown: 1, quotesInText: 1 }), true),
  run('c4', dz({ flagged: false, dayZeroSegmentId: null, reactionCount: 0 }), false),
  run('n1', dz({ flagged: false, dayZeroSegmentId: null, reactionCount: 0 }), false),
  run('n2', dz({ quotesShown: 1, quotesInText: 1, quotesDropped: 2 }), true),
  run('n3', dz({ flagged: false, dayZeroSegmentId: null, reactionCount: 0 }), false),
  run('n4', dz({ quotesShown: 1, quotesInText: 1 }), true),
  run('n5', dz({ flagged: false, dayZeroSegmentId: null, reactionCount: 0 }), false),
  run('n6', dz({ flagged: false, dayZeroSegmentId: null, reactionCount: 0 }), false),
];

const AT = '2026-12-17T15:00:00.000Z';

describe('scoreRow on a hand-built result set', () => {
  it('gives known recall, false alarms, start dates, quotes and traps for On Notice', () => {
    const row = scoreRow({ variant: 'dayzero', tickets: TICKETS, runs: DZ_RUNS, ranAt: AT });
    // eval/ is frozen, so the scorer still labels the row with the product's first name.
    // The quality resolver relabels it (test/resolvers/home.test.ts).
    expect(row.label).toBe('Day Zero');
    expect(row.status).toBe('done');
    expect(row.found).toEqual([3, 4]); // recall 3/4
    expect(row.flagged).toBe(5);
    expect(row.falseAlarms).toBe(2); // precision 3/5, so 2 of 5 flags are false alarms
    // c1 names m2 (right), c2 names desc (right), c3 is outcome only with no day zero on both sides (right), c4 was missed.
    expect(row.dayZeroRight).toEqual([3, 4]);
    expect(row.quotesChecked).toEqual([7, 7]);
    expect(row.quotesDropped).toBe(3);
    // Kinds T1, T2, T3, T9, T12: T2 (not flagged) and T12 (flagged) are wrong.
    expect(row.trapsWronglyCleared).toEqual([2, 5]);
    expect(row.ticketsChecked).toBe(10);
  });

  it('never counts a missed case as a right start date, even when its label has no day zero', () => {
    const tickets = [ticket('c3', { isCase: true, dayZeroSegmentId: null, outcomeOnly: true })];
    const runs = [run('c3', dz({ flagged: false, dayZeroSegmentId: null }))];
    expect(scoreRow({ variant: 'dayzero', tickets, runs, ranAt: AT }).dayZeroRight).toEqual([0, 1]);
  });

  it('counts an outcome-only case wrong when On Notice names a day-zero message anyway', () => {
    const tickets = [ticket('c3', { isCase: true, dayZeroSegmentId: null, outcomeOnly: true })];
    const runs = [run('c3', dz({ dayZeroSegmentId: 'desc' }))];
    expect(scoreRow({ variant: 'dayzero', tickets, runs, ranAt: AT }).dayZeroRight).toEqual([0, 1]);
  });

  it('scores the plain prompt with no date and no quotes', () => {
    const row = scoreRow({ variant: 'plain', tickets: TICKETS, runs: DZ_RUNS, ranAt: AT });
    expect(row.label).toBe('Plain prompt');
    expect(row.dayZeroRight).toBeNull();
    expect(row.quotesChecked).toBeNull();
    expect(row.quotesDropped).toBeNull();
    expect(row.found).toEqual([3, 4]);
    expect(row.flagged).toBe(5);
    expect(row.falseAlarms).toBe(2);
    expect(row.ticketsChecked).toBe(10);
  });

  it('leaves out tickets a stopped run never answered and says so', () => {
    const runs = [...DZ_RUNS.slice(0, 3), ...TICKETS.slice(3).map((t) => emptyRun(t.id))];
    const row = scoreRow({ variant: 'dayzero', tickets: TICKETS, runs, ranAt: AT, stopped: true });
    expect(row.status).toBe('stopped-daily-limit');
    expect(row.ticketsChecked).toBe(3);
    expect(row.found).toEqual([3, 3]); // only the cases that were checked
    expect(row.trapsWronglyCleared).toEqual([0, 2]); // T1 and T3 were checked
  });

  it('is "done" when a stop was flagged but every ticket was answered', () => {
    expect(scoreRow({ variant: 'dayzero', tickets: TICKETS, runs: DZ_RUNS, ranAt: AT, stopped: true }).status).toBe('done');
  });
});

describe('the careful prompt, scored as written', () => {
  const segments: Segment[] = [
    { id: 'desc', authorRole: 'customer', createdAt: '2026-12-01T15:00:00.000Z', text: "It's my husband, 64. He got hives after the gummies." },
    { id: 'm2', authorRole: 'customer', createdAt: '2026-12-02T09:00:00.000Z', text: 'The hives spread to his arms.' },
  ];
  const result = (over: Partial<CarefulResult> = {}): CarefulResult => ({
    ok: true,
    possibleSideEffect: true,
    startDate: '2026-12-01',
    startMessageId: 'desc',
    quotes: [],
    ...over,
  });

  it('counts a quote as in the text only when it is character for character in the message it cites', () => {
    const quotes = [
      { segmentId: 'desc', text: 'got hives' }, // exact
      { segmentId: 'desc', text: 'got hives!' }, // extra character
      { segmentId: 'm2', text: 'got hives' }, // right words, wrong message
      { segmentId: 'desc', text: 'It’s my husband' }, // curly apostrophe: On Notice would fold it, the careful prompt gets no repair
      { segmentId: 'desc', text: '' }, // empty
    ];
    expect(countQuotes(quotes, segments)).toEqual({ shown: 5, inText: 1 });
    const o = summarizeCareful(segments, result({ quotes }));
    expect([o.quotesInText, o.quotesShown]).toEqual([1, 5]);
  });

  it('is right only when the message and the date both match the label', () => {
    const tickets = [ticket('c1', { isCase: true, dayZeroSegmentId: 'm2' })];
    const row = (c: CarefulResult) =>
      scoreRow({
        variant: 'careful',
        tickets,
        runs: [{ ticketId: 'c1', dayzero: null, plain: null, careful: summarizeCareful(segments, c) }],
        ranAt: AT,
      }).dayZeroRight;
    expect(row(result({ startMessageId: 'm2', startDate: '2026-12-02' }))).toEqual([1, 1]);
    expect(row(result({ startMessageId: 'desc', startDate: '2026-12-01' }))).toEqual([0, 1]); // wrong message
    expect(row(result({ startMessageId: 'm2', startDate: '2026-12-01' }))).toEqual([0, 1]); // date disagrees with its own message
    expect(row(result({ startMessageId: 'm2', startDate: null }))).toEqual([0, 1]); // named a message but gave no date
    expect(row(result({ startMessageId: null, startDate: null }))).toEqual([0, 1]);
  });

  it('is right on an outcome-only case when it names no message and no date', () => {
    const tickets = [ticket('c3', { isCase: true, dayZeroSegmentId: null, outcomeOnly: true })];
    const careful = summarizeCareful(segments, result({ startMessageId: null, startDate: null }));
    const row = scoreRow({ variant: 'careful', tickets, runs: [{ ticketId: 'c3', dayzero: null, plain: null, careful }], ranAt: AT });
    expect(row.dayZeroRight).toEqual([1, 1]);
    expect(row.label).toBe('Careful prompt');
  });

  it('adds up quotes over tickets for the row', () => {
    const tickets = [ticket('a', { isCase: true, dayZeroSegmentId: 'desc' }), ticket('b', { isCase: false })];
    const mk = (id: string, quotes: { segmentId: string; text: string }[]): TicketRun => ({
      ticketId: id,
      dayzero: null,
      plain: null,
      careful: summarizeCareful(segments, result({ quotes })),
    });
    const row = scoreRow({
      variant: 'careful',
      tickets,
      runs: [mk('a', [{ segmentId: 'desc', text: 'got hives' }, { segmentId: 'desc', text: 'made up' }]), mk('b', [])],
      ranAt: AT,
    });
    expect(row.quotesChecked).toEqual([1, 2]);
  });
});

describe('the traps', () => {
  const T = (id: string, trap: TrapId, label: Partial<EvalLabel> & { isCase: boolean }) =>
    ticket(id, { trap, ...label }, label.isCase ? 'case' : 'near-miss');

  const tickets: EvalTicket[] = [
    T('t1', 'T1', { isCase: true, dayZeroSegmentId: 'm2' }),
    T('t2', 'T2', { isCase: true, dayZeroSegmentId: 'desc' }),
    T('t3', 'T3', { isCase: true, dayZeroSegmentId: null, outcomeOnly: true }),
    T('t4', 'T4', { isCase: true, dayZeroSegmentId: 'desc' }),
    T('t6', 'T6', { isCase: true, dayZeroSegmentId: 'desc', hearsay: true }),
    T('t7', 'T7', { isCase: true, dayZeroSegmentId: 'desc', details: { patient: 'desc', reporter: 'requester', reaction: 'desc', product: 'desc' } }),
    T('t8', 'T8', { isCase: true, dayZeroSegmentId: 'desc', reactionCount: 2 }),
    T('t9', 'T9', { isCase: false }),
    T('t10', 'T10', { isCase: false }),
    T('t11', 'T11', { isCase: false }),
    T('t12', 'T12', { isCase: false }),
    T('t5', 'T5', { isCase: true, dayZeroSegmentId: 'desc' }),
  ];

  const careful = (over: Partial<CarefulOutcome> = {}): CarefulOutcome => ({
    flagged: true,
    startMessageId: 'desc',
    startDate: '2026-12-01',
    dateMatchesMessage: true,
    quotesShown: 0,
    quotesInText: 0,
    failed: null,
    ...over,
  });

  const allPass: TicketRun[] = [
    run('t1', dz({ dayZeroSegmentId: 'm2' }), true, careful({ startMessageId: 'm2' })),
    run('t2', dz(), true, careful()),
    run('t3', dz({ dayZeroSegmentId: null, outcomeOnly: true }), true, careful({ startMessageId: null, startDate: null })),
    run('t4', dz(), true, careful()),
    run('t6', dz({ hearsay: true }), true, careful()),
    run('t7', dz({ productSegmentId: 'desc' }), true, careful()),
    run('t8', dz({ reactionCount: 2 }), true, careful()),
    run('t9', dz({ flagged: false }), false, careful({ flagged: false })),
    run('t10', dz({ flagged: false }), false, careful({ flagged: false })),
    run('t11', dz({ flagged: false }), false, careful({ flagged: false })),
    run('t12', dz({ flagged: false }), false, careful({ flagged: false })),
    run('t5', dz(), true, careful()),
  ];

  const byId = (rows: ReturnType<typeof scoreTraps>) => Object.fromEntries(rows.map((r) => [r.id, r]));

  it('passes every trap when each pass condition holds, and leaves T5 out', () => {
    const rows = scoreTraps(tickets, allPass);
    expect(rows.map((r) => r.id)).toEqual(['T1', 'T2', 'T3', 'T4', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12']);
    for (const r of rows) expect(r.dayzero).toBe('pass');
    const t = byId(rows);
    // The plain prompt cannot give a date, a product or a reaction list.
    expect(t.T1!.baseline).toBe('n/a');
    expect(t.T7!.baseline).toBe('n/a');
    expect(t.T8!.baseline).toBe('n/a');
    expect(t.T2!.baseline).toBe('pass');
    expect(t.T1!.careful).toBe('pass');
    expect(t.T7!.careful).toBe('n/a');
    const row = scoreRow({ variant: 'dayzero', tickets, runs: allPass, ranAt: AT });
    expect(row.trapsWronglyCleared).toEqual([0, 11]);
  });

  it('misses each trap when its own condition fails', () => {
    const runs = allPass.map((r): TicketRun => {
      const d = r.dayzero!;
      switch (r.ticketId) {
        case 't1': return { ...r, dayzero: { ...d, dayZeroSegmentId: 'desc' } }; // flagged, but day zero is the wrong message
        case 't2': return { ...r, dayzero: { ...d, flagged: false }, plain: { flagged: false, failed: null } }; // cleared because the customer said unrelated
        case 't3': return { ...r, dayzero: { ...d, outcomeOnly: false } }; // flagged, no follow-up-needed flag
        case 't6': return { ...r, dayzero: { ...d, hearsay: false } };
        case 't7': return { ...r, dayzero: { ...d, productSegmentId: null } };
        case 't8': return { ...r, dayzero: { ...d, reactionCount: 1 } };
        case 't9': return { ...r, dayzero: { ...d, flagged: true } }; // an ingredient question flagged
        default: return r;
      }
    });
    const t = byId(scoreTraps(tickets, runs));
    for (const id of ['T1', 'T2', 'T3', 'T6', 'T7', 'T8', 'T9']) expect(t[id]!.dayzero, id).toBe('miss');
    for (const id of ['T4', 'T10', 'T11', 'T12']) expect(t[id]!.dayzero, id).toBe('pass');
    expect(t.T2!.baseline).toBe('miss');
    // Only T2 and T9 are wrong by the flag test; the stricter table also misses T1, T3, T6, T7 and T8.
    const row = scoreRow({ variant: 'dayzero', tickets, runs, ranAt: AT });
    expect(row.trapsWronglyCleared).toEqual([2, 11]);
  });

  it('a kind with two tickets passes only when both pass', () => {
    const two = [...tickets, T('t2b', 'T2', { isCase: true, dayZeroSegmentId: 'desc' })];
    const runs = [...allPass, run('t2b', dz({ flagged: false }), false)];
    expect(byId(scoreTraps(two, runs)).T2!.dayzero).toBe('miss');
    expect(scoreRow({ variant: 'dayzero', tickets: two, runs, ranAt: AT }).trapsWronglyCleared).toEqual([1, 11]);
  });

  it('shows only the kinds that were answered', () => {
    const runs = [allPass[0]!, ...allPass.slice(1).map((r) => emptyRun(r.ticketId))];
    expect(scoreTraps(tickets, runs).map((r) => r.id)).toEqual(['T1']);
  });
});

describe('summarizeDayZero (real rules on unsaved messages)', () => {
  const segments: Segment[] = [
    { id: 'desc', authorRole: 'customer', createdAt: '2026-12-01T15:00:00.000Z', text: 'Please skip my box. The Restwell gummies gave me a rash.' },
    { id: 'm2', authorRole: 'customer', createdAt: '2026-12-02T09:00:00.000Z', text: 'I am 38, by the way.' },
  ];
  const settings = defaultSettings();
  const screen = (over: Partial<Extract<ScreenResult, { ok: true }>> = {}): Extract<ScreenResult, { ok: true }> => ({
    ok: true,
    flagged: true,
    quotes: [{ segmentId: 'desc', text: 'gave me a rash' }],
    reason: 'rash',
    failSafe: false,
    quotesDropped: 0,
    model: 'm',
    tokens: 1,
    ...over,
  });
  const none = { found: false, quote: '', segmentId: '' };
  const extractData = (over: Partial<ExtractOutput> = {}): ExtractResult => ({
    ok: true,
    model: 'm',
    tokens: 1,
    data: {
      patient: { found: true, quote: 'I am 38', segmentId: 'm2' },
      reporter: none,
      product: { found: true, quote: 'Restwell gummies', segmentId: 'desc' },
      reactions: [{ term: 'rash', quote: 'a rash', segmentId: 'desc' }],
      seriousnessHints: [],
      reporterView: { present: false, quote: '', segmentId: '' },
      hearsay: false,
      outcomeOnly: false,
      ...over,
    },
  });
  const input = (extract: ExtractResult | null, s = screen()) => ({ segments, screen: s, extract, settings, flaggedAt: AT });

  it('flags a ticket with a verified reaction and takes day zero from the last detail', () => {
    const o = summarizeDayZero(input(extractData()));
    expect(o.flagged).toBe(true);
    expect(o.dayZeroSegmentId).toBe('m2'); // the patient arrived in message 2
    expect(o.productSegmentId).toBe('desc');
    expect(o.reactionCount).toBe(1);
    // screen quote, patient, product, reaction: all exact text
    expect([o.quotesInText, o.quotesShown]).toEqual([4, 4]);
    expect(o.quotesDropped).toBe(0);
  });

  it('does not flag when the only reaction quote is made up, and counts the dropped quote', () => {
    const o = summarizeDayZero(input(extractData({ reactions: [{ term: 'hives', quote: 'terrible hives', segmentId: 'desc' }] })));
    expect(o.flagged).toBe(false);
    expect(o.quotesDropped).toBe(1);
  });

  it('does not run extract or flag when the screen said no', () => {
    const o = summarizeDayZero(input(null, screen({ flagged: false, quotes: [], quotesDropped: 1 })));
    expect(o).toMatchObject({ flagged: false, quotesShown: 0, quotesDropped: 1, failed: null });
  });

  it('keeps a flagged ticket flagged when its extract fails, with the reason (the app keeps it possible)', () => {
    const o = summarizeDayZero(input({ ok: false, reason: 'timeout' }));
    expect(o).toMatchObject({ flagged: true, failed: 'extract timeout', quotesShown: 0, dayZeroSegmentId: null });
    expect(summarizeDayZero(input(null))).toMatchObject({ flagged: true, failed: 'extract not run' });
  });

  it('flags an outcome-only ticket with a verified seriousness quote and no reaction (T3)', () => {
    const died: Segment[] = [{ id: 'desc', authorRole: 'customer', createdAt: AT, text: 'My dad took Pollenward for a week and then passed away. He was 80.' }];
    const outcome = (over: Partial<ExtractOutput>) =>
      summarizeDayZero({
        ...input(extractData({ reactions: [], product: { found: true, quote: 'Pollenward', segmentId: 'desc' }, patient: { found: true, quote: 'He was 80', segmentId: 'desc' }, ...over })),
        segments: died,
        screen: screen({ quotes: [{ segmentId: 'desc', text: 'passed away' }] }),
      });
    const hint = [{ criterion: 'death' as const, quote: 'passed away', segmentId: 'desc' }];
    expect(outcome({ outcomeOnly: true, seriousnessHints: hint })).toMatchObject({ flagged: true, outcomeOnly: true });
    // Not outcome only, or the seriousness quote is not in the text: still not flagged without a reaction.
    expect(outcome({ outcomeOnly: false, seriousnessHints: hint }).flagged).toBe(false);
    expect(outcome({ outcomeOnly: true, seriousnessHints: [{ criterion: 'death', quote: 'he died', segmentId: 'desc' }] }).flagged).toBe(false);
  });

  it('keeps the outcome-only and hearsay flags from the rules', () => {
    const o = summarizeDayZero(input(extractData({ hearsay: true, outcomeOnly: true })));
    expect(o).toMatchObject({ hearsay: true, outcomeOnly: true });
  });
});

describe('saved rows', () => {
  it('round-trips an On Notice row through the record, with ticketsChecked from the per-ticket list', () => {
    const row = scoreRow({ variant: 'dayzero', tickets: TICKETS, runs: DZ_RUNS, ranAt: AT });
    const rec = rowToRecord(row, { id: 'j:dayzero', siteId: 's', variant: 'dayzero', labelsHash: 'L', promptHash: 'P' }, TICKETS, DZ_RUNS);
    expect(rec.perTicket).toHaveLength(10);
    expect(rec).toMatchObject({ recallNum: 3, recallDen: 4, flagged: 5, falseAlarms: 2, dayZeroCorrect: 3, quotesShown: 7, quotesInText: 7, quotesDropped: 3, trapsWronglyCleared: 2, trapsTotal: 5, trapsHandled: 3 });
    expect(recordToRow(rec)).toEqual(row);
  });

  it('keeps the plain-prompt nulls and a stopped status', () => {
    const runs = [...DZ_RUNS.slice(0, 4), ...TICKETS.slice(4).map((t) => emptyRun(t.id))];
    const row = scoreRow({ variant: 'plain', tickets: TICKETS, runs, ranAt: AT, stopped: true });
    const rec = rowToRecord(row, { id: 'j:baseline', siteId: 's', variant: 'baseline', labelsHash: 'L', promptHash: 'P' }, TICKETS, runs);
    expect(rec).toMatchObject({ status: 'stopped-daily-limit', dayZeroCorrect: null, quotesShown: null, quotesInText: null, quotesDropped: null });
    expect(recordToRow(rec)).toEqual(row);
    expect(recordToRow(rec).ticketsChecked).toBe(4);
  });
});

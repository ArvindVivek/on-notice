/**
 * Made-up panel views for the local harness and the component tests: the three hero requests
 * (H1, H2, H3 from seed/requests.json) and every panel state. Not shipped in the bundle.
 * test/panel/fixtures.test.ts keeps them honest: every quote must verify against its message,
 * and every due date and day count must match the real clock on FAKE_NOW.
 */
import type { CaseRow, PanelView } from '../../../../src/domain/api';
import type { CaseBody, Detail, DetailKey } from '../../../../src/domain/types';

/** "Now" for the harness and the fake API: Thu, Dec 17, 2026, 2:05 pm in New York. */
export const FAKE_NOW = '2026-12-17T19:05:00.000Z';
export const FAKE_TIME_ZONE = 'America/New_York';

/** The person looking at the panel, and a teammate. */
export const ME = 'acct-712020-you';
export const SAM = 'acct-712020-sam';
export const FAKE_PEOPLE: Record<string, string> = { [ME]: 'Dana Whitlock', [SAM]: 'Sam Okafor' };

const RULE_US_UNDECIDED = 'US: seriousness not decided yet. If serious, the report is due 15 business days after day zero.';
const RULE_US_SERIOUS = 'US: a serious report is due 15 business days after day zero (weekends and US federal holidays skipped).';
const RULE_EU_UNDECIDED = 'EU: seriousness not decided yet. Due 15 calendar days after day zero if serious, 90 if not.';

type Seg = PanelView['segments'][number];

function seg(id: string, n: number, createdAt: string, text: string, authorRole = 'customer'): Seg {
  return { id, label: `Message ${n}`, createdAt, authorRole, text };
}

function found(quote: string, s: Seg, searched: string[]): Detail {
  return { state: 'found', source: 'quote', quote, segmentId: s.id, foundAt: s.createdAt, searchedSegmentIds: searched };
}

/** Rule 3: nobody else is named, so the customer who wrote the request is the reporter. */
function requester(desc: Seg, searched: string[]): Detail {
  return { state: 'found', source: 'requester', quote: null, segmentId: desc.id, foundAt: desc.createdAt, searchedSegmentIds: searched };
}

function notFound(searched: string[]): Detail {
  return { state: 'not-found-yet', source: null, quote: null, segmentId: null, foundAt: null, searchedSegmentIds: searched };
}

const MODELS = { screen: 'claude-haiku-5-5', extract: 'claude-sonnet-5-5' };

// ---------------------------------------------------------------- H1: the hero

const H1_DESC = seg(
  'desc',
  1,
  '2026-12-02T21:41:00.000Z',
  'Hi, I ordered a box about two weeks ago and tracking has said "in transit" for a week now. Where is it? Also, the gummies knocked him out but he woke up with hives all over. Can you tell me when the box will get here?',
);
const H1_M2 = seg('10412', 2, '2026-12-03T15:14:00.000Z', "it's my husband, 64. They kept him in the hospital overnight.");
const H1_SEARCHED = [H1_DESC.id, H1_M2.id];

const H1_BODY: CaseBody = {
  details: {
    patient: found('my husband, 64', H1_M2, H1_SEARCHED),
    reporter: requester(H1_DESC, H1_SEARCHED),
    reaction: found('woke up with hives all over', H1_DESC, H1_SEARCHED),
    product: found('the gummies', H1_DESC, H1_SEARCHED),
  },
  reactions: [{ term: 'hives', quote: 'woke up with hives all over', segmentId: H1_DESC.id }],
  seriousness: {
    suggested: [{ criterion: 'hospitalization', quote: 'kept him in the hospital overnight', segmentId: H1_M2.id }],
    decided: null,
  },
  reporterView: null,
  flags: { hearsay: false, outcomeOnly: false },
  dayZero: { at: H1_M2.createdAt, segmentId: H1_M2.id },
  followUps: [],
  validSince: H1_M2.createdAt,
  screenQuotes: [{ segmentId: H1_DESC.id, text: 'the gummies knocked him out but he woke up with hives all over' }],
  models: MODELS,
};

const H1_ROW: CaseRow = {
  issueKey: 'SUP-140',
  summary: 'Question about my order',
  product: 'the gummies',
  status: 'valid',
  dayZero: H1_M2.createdAt,
  due: null,
  dueIfSerious: '2026-12-24',
  daysLeft: { n: 5, unit: 'business', pastDue: false },
  daysInReview: 14,
  demoTimeline: false,
};

export const H1: PanelView = {
  state: 'case',
  caseRow: H1_ROW,
  body: H1_BODY,
  mode: 'us-consumer',
  productType: 'supplement',
  segments: [H1_DESC, H1_M2],
  ruleText: RULE_US_UNDECIDED,
};

/** H1 after the viewer ticked "Hospital stay" and saved. */
export const H1_DECIDED: PanelView = {
  ...H1,
  caseRow: { ...H1_ROW, due: '2026-12-24' },
  body: { ...H1_BODY, seriousness: { ...H1_BODY.seriousness, decided: ['hospitalization'], decidedBy: ME, decidedAt: '2026-12-17T16:20:00.000Z' } },
  ruleText: RULE_US_SERIOUS,
};

/** H1 after the viewer confirmed the case. */
export const H1_CONFIRMED: PanelView = {
  ...H1_DECIDED,
  caseRow: { ...H1_ROW, due: '2026-12-24', status: 'confirmed' },
  body: { ...(H1_DECIDED.body as CaseBody), confirmedBy: ME, confirmedAt: '2026-12-17T16:24:00.000Z' },
};

// ---------------------------------------------------------------- H2: "I'm sure it's unrelated"

const H2_DESC = seg(
  'desc',
  1,
  '2026-12-09T14:27:00.000Z',
  "I'm sure it's unrelated, but after the serum my cheek blistered and swelled shut. I started it four nights ago. I'm 29 and my skin is never like this. It's probably the cold weather. Anyway, can I send back the rest of the bottle for a refund?",
);
const H2_SEARCHED = [H2_DESC.id];

const H2_BODY: CaseBody = {
  details: {
    // The words the real extract quotes for this text (live check, Nov 28). A patient quote
    // must identify a person: an age here, never a body part.
    patient: found("I'm 29", H2_DESC, H2_SEARCHED),
    reporter: requester(H2_DESC, H2_SEARCHED),
    reaction: found('my cheek blistered and swelled shut', H2_DESC, H2_SEARCHED),
    product: found('the serum', H2_DESC, H2_SEARCHED),
  },
  reactions: [{ term: 'blistering and swelling', quote: 'my cheek blistered and swelled shut', segmentId: H2_DESC.id }],
  seriousness: {
    suggested: [{ criterion: 'disfigurement', quote: 'my cheek blistered and swelled shut', segmentId: H2_DESC.id }],
    decided: null,
  },
  reporterView: { quote: "I'm sure it's unrelated", segmentId: H2_DESC.id },
  flags: { hearsay: false, outcomeOnly: false },
  dayZero: { at: H2_DESC.createdAt, segmentId: H2_DESC.id },
  followUps: [],
  validSince: H2_DESC.createdAt,
  screenQuotes: [{ segmentId: H2_DESC.id, text: 'my cheek blistered and swelled shut' }],
  models: MODELS,
};

const H2_ROW: CaseRow = {
  issueKey: 'SUP-141',
  summary: 'Return the rest of my serum',
  product: 'the serum',
  status: 'valid',
  dayZero: H2_DESC.createdAt,
  due: null,
  dueIfSerious: '2026-12-31',
  daysLeft: { n: 9, unit: 'business', pastDue: false },
  daysInReview: 8,
  demoTimeline: true,
};

export const H2: PanelView = {
  state: 'case',
  caseRow: H2_ROW,
  body: H2_BODY,
  mode: 'us-consumer',
  productType: 'cosmetic',
  segments: [H2_DESC],
  ruleText: RULE_US_UNDECIDED,
};

/** H2 after a teammate closed it as a duplicate. */
export const H2_CLOSED: PanelView = {
  ...H2,
  caseRow: { ...H2_ROW, status: 'not-a-case', daysLeft: null, daysInReview: 1 },
  body: { ...H2_BODY, notACase: { reason: 'duplicate', duplicateOf: 'SUP-118', by: SAM, at: '2026-12-10T15:02:00.000Z' } },
};

// ---------------------------------------------------------------- H3: an outcome-only death

const H3_DESC = seg(
  'desc',
  1,
  '2026-12-07T19:03:00.000Z',
  'My father died last week. He took Pollenward every day. Please cancel his monthly delivery and stop any more charges to his card. I can send the paperwork if you need it.',
);
const H3_SEARCHED = [H3_DESC.id];

const H3_BODY: CaseBody = {
  details: {
    patient: found('My father', H3_DESC, H3_SEARCHED),
    reporter: requester(H3_DESC, H3_SEARCHED),
    reaction: notFound(H3_SEARCHED),
    product: found('Pollenward', H3_DESC, H3_SEARCHED),
  },
  reactions: [],
  seriousness: {
    suggested: [{ criterion: 'death', quote: 'My father died last week', segmentId: H3_DESC.id }],
    decided: null,
  },
  reporterView: null,
  flags: { hearsay: false, outcomeOnly: true },
  dayZero: null,
  followUps: [],
  screenQuotes: [{ segmentId: H3_DESC.id, text: 'My father died last week' }],
  models: MODELS,
};

const H3_ROW: CaseRow = {
  issueKey: 'SUP-142',
  summary: "Please cancel my father's monthly delivery",
  product: 'Pollenward',
  status: 'possible',
  dayZero: null,
  due: null,
  dueIfSerious: null,
  daysLeft: null,
  daysInReview: 10,
  demoTimeline: true,
};

export const H3: PanelView = {
  state: 'case',
  caseRow: H3_ROW,
  body: H3_BODY,
  mode: 'us-consumer',
  productType: 'otc-drug',
  segments: [H3_DESC],
  ruleText: RULE_US_UNDECIDED,
};

const H3_FOLLOW_UP = { at: '2026-12-08T14:02:00.000Z', byAccountId: SAM, commentId: '10466', askedFor: ['reaction'] as DetailKey[] };

/** H3 after a teammate asked the customer what happened: "Mark confirmed missing" unlocks. */
export const H3_ASKED: PanelView = {
  ...H3,
  body: { ...H3_BODY, followUps: [H3_FOLLOW_UP] },
};

/** H3 after the customer could not say and a teammate confirmed the reaction is missing. */
export const H3_MISSING: PanelView = {
  ...H3,
  caseRow: { ...H3_ROW, status: 'needs-details' },
  body: {
    ...H3_BODY,
    followUps: [H3_FOLLOW_UP],
    details: {
      ...H3_BODY.details,
      reaction: { ...notFound(H3_SEARCHED), state: 'confirmed-missing', confirmedMissingBy: SAM, confirmedMissingAt: '2026-12-11T15:40:00.000Z' },
    },
  },
};

// ---------------------------------------------------------------- more clocks

const H5_DESC = seg(
  'desc',
  1,
  '2026-11-23T16:48:00.000Z',
  "I want my money back for the Pollenward I bought on the 2nd. Don't call me, just refund. Last Tuesday I took one and got dizzy and fell in the kitchen. I'm 67 and I can't have that. I'm done with it.",
);

/** H5: day zero Mon, Nov 23, 2026, so the if-serious date (Tue, Dec 15) has passed by two business days. */
export const LATE: PanelView = {
  state: 'case',
  caseRow: {
    issueKey: 'SUP-144',
    summary: 'Refund for Pollenward',
    product: 'Pollenward',
    status: 'valid',
    dayZero: H5_DESC.createdAt,
    due: null,
    dueIfSerious: '2026-12-15',
    daysLeft: { n: -2, unit: 'business', pastDue: true },
    daysInReview: 24,
    demoTimeline: true,
  },
  body: {
    details: {
      patient: found("I'm 67", H5_DESC, ['desc']),
      reporter: requester(H5_DESC, ['desc']),
      reaction: found('got dizzy and fell in the kitchen', H5_DESC, ['desc']),
      product: found('Pollenward', H5_DESC, ['desc']),
    },
    reactions: [{ term: 'dizziness and a fall', quote: 'got dizzy and fell in the kitchen', segmentId: 'desc' }],
    seriousness: { suggested: [], decided: null },
    reporterView: null,
    flags: { hearsay: false, outcomeOnly: false },
    dayZero: { at: H5_DESC.createdAt, segmentId: 'desc' },
    followUps: [],
    validSince: H5_DESC.createdAt,
    screenQuotes: [{ segmentId: 'desc', text: 'I took one and got dizzy and fell in the kitchen' }],
    models: MODELS,
  },
  mode: 'us-consumer',
  productType: 'otc-drug',
  segments: [H5_DESC],
  ruleText: RULE_US_UNDECIDED,
};

const EU_DESC = seg(
  'desc',
  1,
  '2026-12-03T15:14:00.000Z',
  "Pollenward gave me a racing heart, I'm 41. I took the first one on Monday morning and by lunch my heart was pounding. I've stopped taking them. Just wanted you to know.",
);

/** The EU clock: calendar days, and two dates until a person decides (Fri, Dec 18 if serious, Wed, Mar 3 if not). */
export const EU: PanelView = {
  state: 'case',
  caseRow: {
    issueKey: 'SUP-145',
    summary: 'Allergy pills: something felt off',
    product: 'Pollenward',
    status: 'valid',
    dayZero: EU_DESC.createdAt,
    due: null,
    dueIfSerious: '2026-12-18',
    daysLeft: { n: 1, unit: 'calendar', pastDue: false },
    daysInReview: 14,
    demoTimeline: false,
  },
  body: {
    details: {
      patient: found("I'm 41", EU_DESC, ['desc']),
      reporter: requester(EU_DESC, ['desc']),
      reaction: found('gave me a racing heart', EU_DESC, ['desc']),
      product: found('Pollenward', EU_DESC, ['desc']),
    },
    reactions: [{ term: 'racing heart', quote: 'gave me a racing heart', segmentId: 'desc' }],
    seriousness: { suggested: [], decided: null },
    reporterView: null,
    flags: { hearsay: false, outcomeOnly: false },
    dayZero: { at: EU_DESC.createdAt, segmentId: 'desc' },
    followUps: [],
    validSince: EU_DESC.createdAt,
    screenQuotes: [{ segmentId: 'desc', text: 'Pollenward gave me a racing heart' }],
    models: MODELS,
  },
  mode: 'eu-medicine',
  productType: 'medicine',
  segments: [EU_DESC],
  ruleText: RULE_EU_UNDECIDED,
};

// ---------------------------------------------------------------- the quiet states

const ORDINARY = seg(
  'desc',
  1,
  '2026-12-03T15:09:00.000Z',
  'Hi, my order 51907 still shows "label created" after six days. Can you check where it is? Thanks.',
);

const QUIET = { mode: 'us-consumer', productType: 'supplement', segments: [ORDINARY], ruleText: RULE_US_UNDECIDED } as const;

export const NOT_CHECKED: PanelView = { state: 'not-checked', ...QUIET, segments: [ORDINARY] };
export const CHECKING: PanelView = { state: 'checking', ...QUIET, segments: [ORDINARY] };
export const CLEAR: PanelView = { state: 'clear', checkedAt: '2026-12-03T15:15:00.000Z', ...QUIET, segments: [ORDINARY] };
export const LIMIT: PanelView = { state: 'limit', limitReason: 'daily-limit', ...QUIET, segments: [ORDINARY] };
export const AI_OFF: PanelView = { ...LIMIT, limitReason: 'ai-off' };
export const ERROR: PanelView = { state: 'error', mode: 'us-consumer', productType: 'supplement', segments: [], ruleText: '' };

// ---------------------------------------------------------------- the harness list

export interface Scenario {
  id: string;
  label: string;
  view: PanelView;
  /** What "Check now" or "Check again" lands on. Left out, the check never finishes (for the skeleton screenshot). */
  afterCheck?: PanelView;
  /** The first load itself fails: the panel must show the themed error, not a blank frame. */
  loadFails?: boolean;
}

export const SCENARIOS: readonly Scenario[] = [
  { id: 'h1', label: 'H1: hives, then a hospital stay', view: H1 },
  { id: 'h2', label: 'H2: "I\'m sure it\'s unrelated"', view: H2 },
  { id: 'h3', label: 'H3: a death, no reaction named', view: H3 },
  { id: 'h1-decided', label: 'H1: seriousness decided', view: H1_DECIDED },
  { id: 'h1-confirmed', label: 'H1: confirmed by a person', view: H1_CONFIRMED },
  { id: 'h2-closed', label: 'H2: closed as not a case', view: H2_CLOSED },
  { id: 'h3-asked', label: 'H3: follow-up logged', view: H3_ASKED },
  { id: 'h3-missing', label: 'H3: reaction confirmed missing', view: H3_MISSING },
  { id: 'late', label: 'H5: past due', view: LATE },
  { id: 'eu', label: 'EU clock: two dates', view: EU },
  { id: 'not-checked', label: 'Not checked yet', view: NOT_CHECKED, afterCheck: H1 },
  { id: 'checking', label: 'Checking', view: CHECKING },
  { id: 'clear', label: 'Clear', view: CLEAR, afterCheck: CLEAR },
  { id: 'limit', label: 'Limit reached', view: LIMIT },
  { id: 'ai-off', label: 'AI turned off', view: AI_OFF },
  { id: 'error', label: 'Error', view: ERROR, afterCheck: CLEAR },
  { id: 'load-error', label: 'Load fails', view: ERROR, loadFails: true },
];

export function scenarioById(id: string | null): Scenario {
  return SCENARIOS.find((s) => s.id === id) ?? (SCENARIOS[0] as Scenario);
}

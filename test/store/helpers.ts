import type { AuditRow, CaseBody, CaseRecord, Detail, EvalRunRecord } from '../../src/domain/types';

const notFound: Detail = {
  state: 'not-found-yet',
  source: null,
  quote: null,
  segmentId: null,
  foundAt: null,
  searchedSegmentIds: [],
};

export function makeBody(overrides: Partial<CaseBody> = {}): CaseBody {
  return {
    details: {
      patient: { ...notFound },
      reporter: { ...notFound },
      reaction: { ...notFound },
      product: { ...notFound },
    },
    reactions: [],
    seriousness: { suggested: [], decided: null },
    reporterView: null,
    flags: { hearsay: false, outcomeOnly: false },
    dayZero: null,
    followUps: [],
    screenQuotes: [],
    models: { screen: 'claude-haiku-5-5' },
    ...overrides,
  };
}

export function makeCase(overrides: Partial<CaseRecord> = {}): CaseRecord {
  return {
    id: '10001',
    issueKey: 'CF-1',
    projectKey: 'CF',
    summary: 'Rash after taking the gummies',
    mode: 'us-consumer',
    productType: 'supplement',
    status: 'possible',
    dayZeroAt: null,
    dueDate: null,
    dueIfSerious: null,
    flaggedAt: '2026-12-17T15:00:00.000Z',
    segmentsHash: 'a'.repeat(64),
    body: makeBody(),
    seedTag: null,
    updatedAt: '2026-12-17T15:00:00.000Z',
    ...overrides,
  };
}

export function makeAudit(overrides: Partial<AuditRow> = {}): AuditRow {
  return {
    id: 'audit-1',
    issueKey: 'CF-1',
    at: '2026-12-17T15:00:00.000Z',
    actor: 'on-notice',
    action: 'flagged',
    before: null,
    after: makeBody(),
    model: 'claude-haiku-5-5',
    tokens: 1200,
    ...overrides,
  };
}

export function makeEvalRun(overrides: Partial<EvalRunRecord> = {}): EvalRunRecord {
  return {
    id: 'run-1',
    siteId: 'site-test',
    startedAt: '2026-12-17T15:00:00.000Z',
    variant: 'dayzero',
    status: 'done',
    recallNum: 28,
    recallDen: 30,
    flagged: 33,
    falseAlarms: 5,
    trapsHandled: 9,
    trapsTotal: 10,
    trapsWronglyCleared: 1,
    dayZeroCorrect: 24,
    quotesShown: 80,
    quotesInText: 80,
    quotesDropped: 3,
    labelsHash: 'b'.repeat(64),
    promptHash: 'c'.repeat(64),
    perTicket: [{ id: 'T1', ok: true }],
    ...overrides,
  };
}

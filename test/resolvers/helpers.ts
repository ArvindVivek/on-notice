/** Shared setup for the resolver tests: a site with one flagged request, CF-1. */
import type { CaseBody, CaseRecord, Detail, DetailKey } from '../../src/domain/types';
import { DETAIL_KEYS } from '../../src/domain/types';
import { DZ_MIGRATIONS } from '../../src/store/migrations';
import { upsertCase } from '../../src/store/cases';
import { defaultSettings, saveSettings } from '../../src/store/settings';
import { setupFakes, type Fakes } from '../fakes';
import type { FakeIssue } from '../fakes/jira';

export const NOW = '2026-12-17T15:00:00.000Z';
/** Thu, Dec 3, 2026: the 15th business day after it is Thu, Dec 24 (Dec 25 is a holiday after that). */
export const DAY_ZERO = '2026-12-03T15:00:00.000Z';
export const DESC = 'I bought Restwell Sleep Gummies and broke out in hives.';

export const ACCOUNT = 'acct-1';

export function notFound(): Detail {
  return { state: 'not-found-yet', source: null, quote: null, segmentId: null, foundAt: null, searchedSegmentIds: ['desc'] };
}

export function found(quote: string, segmentId = 'desc', foundAt = DAY_ZERO): Detail {
  return { state: 'found', source: 'quote', quote, segmentId, foundAt, searchedSegmentIds: ['desc'] };
}

/** A case where only the patient is missing. Day zero is not set yet. */
export function bodyMissingPatient(): CaseBody {
  const details = {} as Record<DetailKey, Detail>;
  for (const k of DETAIL_KEYS) details[k] = notFound();
  details.product = found('Restwell Sleep Gummies');
  details.reaction = found('broke out in hives');
  details.reporter = { ...found('x'), source: 'requester', quote: null };
  return {
    details,
    reactions: [{ term: 'hives', quote: 'broke out in hives', segmentId: 'desc' }],
    seriousness: { suggested: [], decided: null },
    reporterView: null,
    flags: { hearsay: false, outcomeOnly: false },
    dayZero: null,
    followUps: [],
    screenQuotes: [],
    models: { screen: 'claude-haiku-5-5' },
  };
}

/** All four details found, so the clock runs from DAY_ZERO. */
export function bodyValid(): CaseBody {
  const body = bodyMissingPatient();
  body.details.patient = found('my husband, 64');
  body.dayZero = { at: DAY_ZERO, segmentId: 'desc' };
  body.validSince = DAY_ZERO;
  return body;
}

export function caseRecord(over: Partial<CaseRecord> = {}): CaseRecord {
  return {
    id: '10000',
    issueKey: 'CF-1',
    projectKey: 'CF',
    summary: 'Rash after gummies',
    mode: 'us-consumer',
    productType: 'supplement',
    status: 'needs-details',
    dayZeroAt: null,
    dueDate: null,
    dueIfSerious: null,
    flaggedAt: DAY_ZERO,
    segmentsHash: 'h',
    body: bodyMissingPatient(),
    seedTag: null,
    updatedAt: DAY_ZERO,
    ...over,
  };
}

export interface Site {
  f: Fakes;
  issue: FakeIssue;
}

/** Fakes, migrations, settings with project CF, and request CF-1 (no case row yet). */
export async function setupSite(): Promise<Site> {
  const f = setupFakes({ now: NOW });
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
  await saveSettings({ ...defaultSettings(), projectKey: 'CF' });
  // The kit creates this table on its first seed; the segment reader looks the request up in it.
  await f.sql.execute(
    'CREATE TABLE IF NOT EXISTS kit_seed_object (type VARCHAR(16), object_id VARCHAR(64), seed_tag VARCHAR(32), external_key VARCHAR(128), product VARCHAR(16), parent_key VARCHAR(128), seq INT, created_at DATETIME, PRIMARY KEY (external_key))',
  );
  const issue = f.jira.addIssue({ key: 'CF-1', summary: 'Rash after gummies', description: DESC, created: DAY_ZERO });
  return { f, issue };
}

export async function flagCase(over: Partial<CaseRecord> = {}): Promise<void> {
  await upsertCase(caseRecord(over));
}

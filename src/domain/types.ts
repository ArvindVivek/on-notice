/**
 * FROZEN CONTRACT (WP0). Work packages build against these types and never edit this
 * file; a needed change is reported to the orchestrator (build-plan section 0).
 * Shapes come from design 2.3 (data model), 2.5 (clock), 2.7 (AI calls), 4 (seed) and
 * 5.1 (eval sets).
 */
import type { CaseStatus, Settings } from './api';

// ---------------------------------------------------------------- segments (design 2.3)

/** One message on a request. Never stored, except as quotes inside a case. */
export interface Segment {
  /** 'desc' for the description, else the Jira comment id (or a seed ref in the eval). */
  id: 'desc' | string;
  authorRole: 'customer' | 'agent' | 'app';
  /** ISO instant. From the demo timeline when the request carries the dz-sample tag. */
  createdAt: string;
  /** Plain text from ADF, whitespace-normalized. */
  text: string;
}

// ---------------------------------------------------------------- case body (design 2.3)

export type DetailKey = 'patient' | 'reporter' | 'reaction' | 'product';
export const DETAIL_KEYS: readonly DetailKey[] = ['patient', 'reporter', 'reaction', 'product'];

export type DetailState = 'found' | 'not-found-yet' | 'confirmed-missing';

export interface Detail {
  state: DetailState;
  /** 'requester' only for reporter = the customer who sent the request. */
  source: 'quote' | 'requester' | null;
  /** Verified exact substring of the segment text. */
  quote: string | null;
  segmentId: string | null;
  /** segment.createdAt of the quote's segment. */
  foundAt: string | null;
  searchedSegmentIds: string[];
  confirmedMissingBy?: string;
  confirmedMissingAt?: string;
}

export type Seriousness =
  | 'death'
  | 'life-threatening'
  | 'hospitalization'
  | 'disability'
  | 'birth-defect'
  | 'important-medical-event'
  | 'infection'
  | 'disfigurement';

export const SERIOUSNESS: readonly Seriousness[] = [
  'death',
  'life-threatening',
  'hospitalization',
  'disability',
  'birth-defect',
  'important-medical-event',
  'infection',
  'disfigurement',
];

/** Only for cosmetics (MoCRA section 605). */
export const COSMETIC_ONLY_SERIOUSNESS: readonly Seriousness[] = ['infection', 'disfigurement'];

/** No 'unrelated' member. A type-level test asserts this union never gains one. */
export type NotACaseReason = 'no-health-effect' | 'not-our-product' | 'duplicate' | 'test-or-spam' | 'other';

export interface CaseBody {
  details: Record<DetailKey, Detail>;
  reactions: { term: string; quote: string; segmentId: string }[];
  seriousness: {
    suggested: { criterion: Seriousness; quote: string; segmentId: string }[];
    decided: Seriousness[] | 'not-serious' | null;
    decidedBy?: string;
    decidedAt?: string;
  };
  /** Recorded, never used by any rule (design 2.4 rule 6). */
  reporterView: { quote: string; segmentId: string } | null;
  flags: { hearsay: boolean; outcomeOnly: boolean };
  dayZero: { at: string; segmentId: string } | null;
  followUps: { at: string; byAccountId: string; commentId: string; askedFor: DetailKey[] }[];
  validSince?: string;
  confirmedBy?: string;
  confirmedAt?: string;
  notACase?: { reason: NotACaseReason; note?: string; duplicateOf?: string; by: string; at: string };
  screenQuotes: { segmentId: string; text: string }[];
  models: { screen: string; extract?: string };
}

// ---------------------------------------------------------------- clock (design 2.5)

export type Mode = 'us-consumer' | 'eu-medicine';

export interface DueResult {
  due: string | null;
  dueIfSerious: string;
  dueIfNotSerious: string | null;
  rule: string;
}

export interface DaysLeft {
  n: number;
  unit: 'business' | 'calendar';
  pastDue: boolean;
}

// ---------------------------------------------------------------- AI calls (design 2.7)

/** The kit's failure reasons (kit contract Part 1, `LlmResult`). */
export type LlmFailReason = 'cap_reached' | 'refused' | 'invalid_output' | 'timeout' | 'provider_error' | 'ai_off';

/** The model's answer to `screen`, after trimming in code (at most 3 quotes, reason at most 200 chars). */
export interface ScreenOutput {
  possibleSideEffect: boolean;
  quotes: { segmentId: string; text: string }[];
  reason: string;
}

export interface ExtractedDetail {
  found: boolean;
  quote: string;
  segmentId: string;
}

/** The model's answer to `extract` (design 2.7). Every quote is still unverified here. */
export interface ExtractOutput {
  patient: ExtractedDetail;
  reporter: ExtractedDetail;
  product: ExtractedDetail;
  reactions: { term: string; quote: string; segmentId: string }[];
  seriousnessHints: { criterion: Seriousness; quote: string; segmentId: string }[];
  reporterView: { present: boolean; quote: string; segmentId: string };
  hearsay: boolean;
  outcomeOnly: boolean;
}

/**
 * Result of `screen()`. `refused` and `invalid_output` never appear as failures: they
 * become `{ ok: true, flagged: true, failSafe: true }` with the fixed reason (fail safe).
 * `quotes` holds only quotes that passed `verify`; `quotesDropped` counts the rest.
 */
export type ScreenResult =
  | {
      ok: true;
      flagged: boolean;
      quotes: { segmentId: string; text: string }[];
      reason: string;
      failSafe: boolean;
      quotesDropped: number;
      model: string;
      tokens: number;
    }
  | { ok: false; reason: Exclude<LlmFailReason, 'refused' | 'invalid_output'> };

/** Result of `extract()`. The output is raw; `rules.evaluate` verifies every quote. */
export type ExtractResult =
  | { ok: true; data: ExtractOutput; model: string; tokens: number }
  | { ok: false; reason: LlmFailReason };

/** The careful single-prompt baseline (reference run only). Scored as written, never repaired. */
export interface CarefulResult {
  ok: true;
  possibleSideEffect: boolean;
  /** yyyy-mm-dd as the model wrote it, or null. */
  startDate: string | null;
  startMessageId: string | null;
  quotes: { segmentId: string; text: string }[];
}

// ---------------------------------------------------------------- store rows (design 2.3)

/** One dz_case row. `summary` is stored so the Cases list needs no Jira call per row. */
export interface CaseRecord {
  id: string;
  issueKey: string;
  projectKey: string;
  summary: string;
  mode: Mode;
  productType: Settings['productType'];
  status: CaseStatus;
  dayZeroAt: string | null;
  dueDate: string | null;
  dueIfSerious: string | null;
  flaggedAt: string;
  segmentsHash: string;
  body: CaseBody;
  seedTag: string | null;
  updatedAt: string;
}

export type AuditAction =
  | 'flagged'
  | 'details-updated'
  | 'seriousness-decided'
  | 'follow-up-sent'
  | 'confirmed-missing'
  | 'confirmed'
  | 'not-a-case'
  | 'reopened';

/** One dz_audit row. INSERT only. `actor` is an accountId or 'on-notice' for the app. */
export interface AuditRow {
  id: string;
  issueKey: string;
  at: string;
  actor: string;
  action: AuditAction;
  before: CaseBody | null;
  after: CaseBody | null;
  model: string | null;
  tokens: number | null;
}

/** One dz_eval_run row (design 2.3). The careful variant lives only in eval/reference-result.json. */
export interface EvalRunRecord {
  id: string;
  siteId: string;
  startedAt: string;
  variant: 'dayzero' | 'baseline';
  status: 'done' | 'stopped-daily-limit';
  recallNum: number;
  recallDen: number;
  flagged: number;
  falseAlarms: number;
  trapsHandled: number;
  trapsTotal: number;
  trapsWronglyCleared: number;
  dayZeroCorrect: number | null;
  quotesShown: number | null;
  quotesInText: number | null;
  quotesDropped: number | null;
  labelsHash: string;
  promptHash: string;
  perTicket: unknown[];
}

// ---------------------------------------------------------------- eval sets (design 5.1, 5.2)

export type TrapId = 'T1' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7' | 'T8' | 'T9' | 'T10' | 'T11' | 'T12';
export const TRAP_IDS: readonly TrapId[] = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];

export interface EvalSegment {
  id: string;
  authorRole: 'customer' | 'agent';
  /** Minutes after the first message. The first segment is 0. */
  offsetMinutes: number;
  text: string;
}

export interface EvalLabel {
  isCase: boolean;
  /** The segment where the last of the four details arrived; null for non-cases and outcome-only. */
  dayZeroSegmentId: string | null;
  /** Segment id per detail; reporter is 'requester' when the customer is the reporter. null for non-cases. */
  details: Record<DetailKey, string | null> | null;
  trap: TrapId | null;
  /** T6. */
  hearsay?: boolean;
  /** T3. */
  outcomeOnly?: boolean;
  /** T8: how many distinct reactions the ticket describes. */
  reactionCount?: number;
}

export interface EvalTicket {
  id: string;
  kind: 'case' | 'near-miss' | 'ordinary';
  segments: EvalSegment[];
  label: EvalLabel;
}

export interface EvalSet {
  setId: 'golden' | 'tuning';
  tickets: EvalTicket[];
}

// ---------------------------------------------------------------- seed data (design 4, WP4)

export interface SeedSegment {
  /** 'desc' for the description, else a comment ref such as 'm2', used as the ensureComment key suffix. */
  ref: string;
  authorRole: 'customer' | 'agent';
  text: string;
  /** Business days before "now at seed time" on judges' sites (demo timeline). */
  demoOffsetBusinessDays: number;
}

export interface SeedRequest {
  externalKey: string;
  summary: string;
  requestType: string;
  segments: SeedSegment[];
  expected: {
    isCase: boolean;
    trap?: TrapId;
    seriousnessHint?: { criterion: Seriousness; quote: string };
  };
}

export interface SeedFile {
  brand: string;
  products: Settings['products'];
  requests: SeedRequest[];
}

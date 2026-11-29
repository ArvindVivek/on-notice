/**
 * FROZEN RESOLVER CONTRACT (WP0), exactly as build-plan WP0 freezes it. The panel and
 * home bundles and src/resolvers/ build against these; nobody edits this file.
 */
import type { CaseBody, DetailKey, Seriousness, NotACaseReason, Mode } from './types';

export interface CaseRow {
  issueKey: string;
  summary: string;
  /** The product's name from Settings when the customer's words point at one; else their own words. Null until a product is found. */
  product: string | null;
  /** False when Settings has a product list and the customer's words match nothing on it. Absent with no list or no product. */
  productMatched?: boolean;
  status: CaseStatus;
  dayZero: string | null;
  due: string | null;
  dueIfSerious: string | null;
  daysLeft: { n: number; unit: 'business' | 'calendar'; pastDue: boolean } | null;
  daysInReview: number;
  demoTimeline: boolean;
}

export type CaseStatus = 'possible' | 'needs-details' | 'valid' | 'confirmed' | 'not-a-case';

export interface PanelView {
  state: 'not-checked' | 'checking' | 'clear' | 'case' | 'limit' | 'error';
  checkedAt?: string;
  /** `limit` only: why the AI could not check it, so the panel says what will happen next. */
  limitReason?: 'ai-off' | 'daily-limit';
  caseRow?: CaseRow;
  body?: CaseBody;
  mode: Mode;
  productType: string;
  segments: { id: string; label: string; createdAt: string; authorRole: string; text: string }[];
  ruleText: string;
}

export interface PanelApi {
  getPanel(p: { issueKey: string }): Promise<PanelView>;
  checkNow(p: { issueKey: string }): Promise<{ jobId: string }>;
  saveSeriousness(p: { issueKey: string; decided: Seriousness[] | 'not-serious' }): Promise<PanelView>;
  draftReply(p: { issueKey: string }): Promise<{ text: string; askedFor: DetailKey[] }>;
  sendReply(p: { issueKey: string; text: string; askedFor: DetailKey[] }): Promise<PanelView>;
  confirmMissing(p: { issueKey: string; detail: DetailKey }): Promise<PanelView>;
  confirmCase(p: { issueKey: string }): Promise<PanelView>;
  markNotACase(p: { issueKey: string; reason: NotACaseReason; note?: string; duplicateOf?: string }): Promise<PanelView>;
  handoffSummary(p: { issueKey: string }): Promise<{ text: string }>;
}

export interface QualityView {
  reference: EvalRow; // bundled eval/reference-result.json: shown at once, no AI call
  site: EvalRow | null; // null until "Run it on this site" has finished
  baseline: EvalRow; // plain prompt, from the reference run (or the site run if newer)
  careful: EvalRow; // careful prompt, reference run only
  traps: {
    id: string;
    label: string;
    dayzero: 'pass' | 'miss';
    baseline: 'pass' | 'miss' | 'n/a';
    careful: 'pass' | 'miss' | 'n/a';
  }[];
  labelsHash: string;
  promptHash: string;
  canRerun: boolean;
  /** Jira admin or project admin; only they may start `rerunEval` (about half the daily AI limit). */
  isAdmin: boolean;
  jobId?: string;
}

export interface EvalRow {
  label: string;
  ranAt: string;
  status: 'done' | 'stopped-daily-limit';
  dayZeroRight: [number, number] | null; // "Gives a start date"; null = "Cannot give a date"
  quotesChecked: [number, number] | null; // [in the text, shown]; null = "No quotes"
  trapsWronglyCleared: [number, number];
  found: [number, number];
  flagged: number;
  falseAlarms: number;
  quotesDropped: number | null; // On Notice rows only
  ticketsChecked?: number; // tickets scored before the run ended; WP14 sets it on every row (needed for "after N of 100 tickets")
}

export interface Settings {
  projectKey: string | null;
  mode: Mode;
  productType: 'supplement' | 'otc-drug' | 'cosmetic' | 'medicine';
  timeZone: string;
  products: { name: string; nicknames: string[] }[];
  sampleDates: 'shifted' | 'real'; // 'real' only for the owner's video site (WP4)
}

export interface HomeApi {
  listCases(p: { filter: 'open' | 'confirmed' | 'not-a-case' | 'all' }): Promise<CaseRow[]>;
  startSweep(): Promise<{ jobId: string } | { refused: 'running' | 'hourly-limit' | 'no-project' }>;
  /**
   * A sweep's checks keep running after its own job is done, so the page reads this every
   * few seconds while `pending` is above 0. Every count covers only the requests the caller
   * can browse. `total` is the requests in the run. `checked` is those whose check has
   * finished (the screen, and the extract it started); `pending` is `total` minus `checked`.
   * Two parts of `checked` did not get an answer: `waiting` requests are saved for the
   * hourly recheck because AI was unavailable, and `failed` ones had a check that gave up.
   */
  sweepResult(p: { jobId: string }): Promise<{
    total: number;
    checked: number;
    pending: number;
    waiting: number;
    failed: number;
    cases: CaseRow[];
    earliest?: { issueKey: string; dayZero: string; quote: string };
  }>;
  getQuality(): Promise<QualityView>;
  rerunEval(): Promise<{ jobId: string } | { refused: 'already-today' | 'no-project' }>; // backs both "Run it on this site" and "Run again"
  getSettings(): Promise<Settings & { sampleCount: number; canEdit: boolean }>; // canEdit: Jira admin or project admin (saveSettings and sample data need it)
  saveSettings(p: Settings): Promise<Settings>;
  listProjects(): Promise<{ key: string; name: string }[]>;
  addSampleData(): Promise<{ jobId: string }>;
  removeSampleData(): Promise<{ removed: number; cases: number }>;
}

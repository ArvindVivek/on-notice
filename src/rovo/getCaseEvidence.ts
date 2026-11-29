/**
 * Rovo action `get-case-evidence` (GET, design 3.4): why a request was flagged, from the
 * stored case. No AI call ever: every value comes from dz_case, the thread and the clock.
 * The permission check runs first, as the caller, exactly as in `screen-request`.
 */
import { BRAND, LIMITS_LINE } from '../brand';
import type { CaseStatus } from '../domain/api';
import { computeDue } from '../domain/clock';
import { DETAIL_KEYS, type CaseRecord, type DetailKey, type Segment, type Seriousness } from '../domain/types';
import { canUserView, loadSegments } from '../jira/segments';
import { runInRovoAction } from '../platform/kit';
import { getCase } from '../store/cases';
import { getSettings } from '../store/settings';
import {
  DETAIL_STATE_TEXT,
  callerAccountId,
  dayText,
  dueText,
  logFailure,
  messageLabeler,
  noAccessText,
  readIssueKey,
  reviewLink,
  toAnswerText,
} from './shared';

export const NO_CASE_MESSAGE = `${BRAND.name} has no case for this request. It was not flagged, or it has not been checked yet.`;
export const COULD_NOT_LOAD_MESSAGE = `${BRAND.name} could not load this request's evidence. Try again, or open the ${BRAND.name} panel on the request.`;
/** Design 3.4: the reporter's opinion is recorded and never used by any rule. */
export const REPORTER_VIEW_NOTE = 'Recorded. It does not change whether this is a case.';
const CLOCK_NOT_STARTED_RULE = 'The clock starts on the day the last of the four details arrives.';

const STATUS_TEXT: Record<CaseStatus, string> = {
  possible: 'Flagged, waiting for a person to review',
  'needs-details': 'Waiting for missing details',
  valid: 'All four details found, waiting for a person to confirm',
  confirmed: 'Confirmed by a person',
  'not-a-case': 'Marked not a case by a person',
};

const SERIOUSNESS_TEXT: Record<Seriousness, string> = {
  death: 'Death',
  'life-threatening': 'Life-threatening',
  hospitalization: 'Hospital stay',
  disability: 'Lasting disability',
  'birth-defect': 'Birth defect',
  'important-medical-event': 'Other important medical event',
  infection: 'Infection',
  disfigurement: 'Significant disfigurement',
};

type Label = (segmentId: string | null) => string | null;

function detailsOf(c: CaseRecord, label: Label) {
  return Object.fromEntries(
    DETAIL_KEYS.map((k) => {
      const d = c.body.details[k];
      return [
        k,
        {
          state: DETAIL_STATE_TEXT[d.state],
          quote: d.quote,
          message: label(d.segmentId),
          source: d.source === 'requester' ? 'the customer who sent the request' : null,
        },
      ];
    }),
  ) as Record<DetailKey, { state: string; quote: string | null; message: string | null; source: string | null }>;
}

/** "The last of the four details to arrive (patient) came in message 2, Fri, Dec 4, 2026." */
function dayZeroReason(c: CaseRecord, label: Label): string {
  const dz = c.body.dayZero;
  if (!dz) {
    const open = DETAIL_KEYS.filter((k) => c.body.details[k].state !== 'found');
    const list = open.length > 0 ? ` Not found yet: ${open.join(', ')}.` : '';
    return `Day zero starts once all four details are found.${list}`;
  }
  const last = DETAIL_KEYS.filter((k) => c.body.details[k].state === 'found' && c.body.details[k].segmentId === dz.segmentId);
  const which = last.length > 0 ? ` (${last.join(' and ')})` : '';
  const where = label(dz.segmentId) ?? 'a message no longer on the request';
  return `The last of the four details to arrive${which} came in ${where}.`;
}

function clockOf(c: CaseRecord, timeZone: string): { due: string | null; dueIfSerious: string | null; rule: string } {
  if (!c.dayZeroAt) return { due: null, dueIfSerious: null, rule: CLOCK_NOT_STARTED_RULE };
  try {
    const r = computeDue({ mode: c.mode, dayZeroAt: c.dayZeroAt, timeZone, seriousness: c.body.seriousness.decided });
    return {
      due: r.due ? dueText(r.due, c.mode, timeZone) : null,
      dueIfSerious: dueText(r.dueIfSerious, c.mode, timeZone),
      rule: r.rule,
    };
  } catch (err) {
    // Outside the holiday table the clock refuses to guess; show what is stored.
    logFailure('get-case-evidence clock', err);
    return {
      due: c.dueDate ? dueText(c.dueDate, c.mode, timeZone) : null,
      dueIfSerious: c.dueIfSerious ? dueText(c.dueIfSerious, c.mode, timeZone) : null,
      rule: CLOCK_NOT_STARTED_RULE,
    };
  }
}

function evidence(c: CaseRecord, segments: readonly Segment[], timeZone: string) {
  const label = messageLabeler(segments, timeZone);
  const b = c.body;
  const decided = b.seriousness.decided;
  return {
    issueKey: c.issueKey,
    status: STATUS_TEXT[c.status],
    quotes: b.screenQuotes.map((q) => ({ message: label(q.segmentId), text: q.text })),
    details: detailsOf(c, label),
    reactions: b.reactions.map((r) => ({ term: r.term, quote: r.quote, message: label(r.segmentId) })),
    dayZero: c.dayZeroAt ? dayText(c.dayZeroAt, timeZone) : null,
    dayZeroReason: dayZeroReason(c, label),
    ...clockOf(c, timeZone),
    reporterView: b.reporterView
      ? { quote: b.reporterView.quote, message: label(b.reporterView.segmentId), note: REPORTER_VIEW_NOTE }
      : null,
    seriousness: {
      suggested: b.seriousness.suggested.map((s) => ({
        criterion: SERIOUSNESS_TEXT[s.criterion],
        quote: s.quote,
        message: label(s.segmentId),
      })),
      decided: decided === null ? null : decided === 'not-serious' ? 'Not serious' : decided.map((s) => SERIOUSNESS_TEXT[s]),
    },
    followUps: b.followUps.map((f) => ({ sentOn: dayText(f.at, timeZone), askedFor: [...f.askedFor] })),
    reviewLink: reviewLink(c.issueKey),
  };
}

async function run(issueKey: string | null, context: unknown): Promise<string> {
  if (!issueKey || !callerAccountId(context)) return noAccessText(issueKey);
  if (!(await canUserView(issueKey))) return noAccessText(issueKey);
  const found = await getCase(issueKey);
  if (!found) return toAnswerText({ issueKey, message: NO_CASE_MESSAGE });
  const settings = await getSettings();
  const loaded = await loadSegments(issueKey);
  return JSON.stringify({ ...evidence(found, loaded.segments, settings.timeZone), limits: LIMITS_LINE });
}

/** Forge Rovo action handler. Returns JSON text; the agent explains it in plain words. */
export async function getCaseEvidence(payload: unknown, context: unknown): Promise<string> {
  const issueKey = readIssueKey(payload);
  try {
    return await runInRovoAction(() => run(issueKey, context));
  } catch (err) {
    logFailure('get-case-evidence', err);
    return toAnswerText({ issueKey, message: COULD_NOT_LOAD_MESSAGE });
  }
}

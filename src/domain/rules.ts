/**
 * Rules engine (design 2.4). Pure, no AI. Turns the model's unverified extract into a
 * CaseBody, a status and a day zero. Due dates are not computed here: the clock is a
 * separate module, and the caller combines the two.
 *
 * Two principles shape every choice below:
 * - Failures fail toward flagging. An unverifiable quote makes a detail "not found yet",
 *   which keeps the request open; it never clears it.
 * - On Notice never decides a request is or is not a case. `confirmed` and `not-a-case`
 *   come only from a person's action stored in the body.
 */
import type { CaseStatus, Settings } from './api';
import type { CaseBody, Detail, DetailKey, ExtractOutput, Segment, Seriousness } from './types';
import { COSMETIC_ONLY_SERIOUSNESS, DETAIL_KEYS } from './types';
import { verify } from './quotes';

/** confirmMissing was called for a detail that no logged follow-up asked for (rule 7). */
export class NoFollowUpLogged extends Error {
  constructor(public readonly detail: DetailKey) {
    super(`No logged follow-up asked for the ${detail}.`);
    this.name = 'NoFollowUpLogged';
  }
}

/** confirmMissing was called for a detail that is already found: there is nothing missing to confirm. */
export class DetailAlreadyFound extends Error {
  constructor(public readonly detail: DetailKey) {
    super(`The ${detail} is already found.`);
    this.name = 'DetailAlreadyFound';
  }
}

export interface EvaluateInput {
  segments: Segment[];
  /** null until the extract has run (status stays `possible`). */
  extract: ExtractOutput | null;
  settings: Settings;
  prior: CaseBody | null;
  flaggedAt: string;
}

export interface EvaluateResult {
  body: CaseBody;
  status: CaseStatus;
  dayZeroAt: string | null;
}

interface Found {
  quote: string;
  segmentId: string;
  foundAt: string;
}

function emptyDetail(): Detail {
  return { state: 'not-found-yet', source: null, quote: null, segmentId: null, foundAt: null, searchedSegmentIds: [] };
}

function emptyBody(): CaseBody {
  const details = {} as Record<DetailKey, Detail>;
  for (const k of DETAIL_KEYS) details[k] = emptyDetail();
  return {
    details,
    reactions: [],
    seriousness: { suggested: [], decided: null },
    reporterView: null,
    flags: { hearsay: false, outcomeOnly: false },
    dayZero: null,
    followUps: [],
    screenQuotes: [],
    models: { screen: '' },
  };
}

function union(a: readonly string[], b: readonly string[]): string[] {
  return [...new Set([...a, ...b])];
}

/** The extract has run on this request if any detail records searched segments (set on every extract). */
function extractHasRun(body: CaseBody): boolean {
  return DETAIL_KEYS.some((k) => body.details[k].searchedSegmentIds.length > 0);
}

export function evaluate(input: EvaluateInput): EvaluateResult {
  const { segments, extract, settings, prior, flaggedAt } = input;
  const base = prior ?? emptyBody();

  const segById = new Map(segments.map((s) => [s.id, s]));
  const order = new Map(segments.map((s, i) => [s.id, i]));

  /** Earlier instant first; ties (or unparseable dates) fall back to message order. */
  const compare = (a: Found, b: Found): number => {
    const d = Date.parse(a.foundAt) - Date.parse(b.foundAt);
    if (d) return d;
    return (order.get(a.segmentId) ?? Infinity) - (order.get(b.segmentId) ?? Infinity) || 0;
  };
  const isLater = (a: string, b: string): boolean => Date.parse(a) > Date.parse(b);

  // Rule 1: a quote counts only if it verifies against the segment it claims to come from.
  // On Notice's own messages ('app') are never evidence. The stored quote is the original
  // substring, so it is exactly what was written.
  const check = (quote: string, segmentId: string): Found | null => {
    const seg = segById.get(segmentId);
    if (!seg || seg.authorRole === 'app') return null;
    const r = verify(quote, seg);
    if (!r.ok) return null;
    return { quote: seg.text.slice(r.start, r.end), segmentId, foundAt: seg.createdAt };
  };

  const searched = extract ? segments.filter((s) => s.authorRole !== 'app').map((s) => s.id) : [];
  const extractRan = extract !== null || extractHasRun(base);

  // Reactions: verified only, merged with earlier ones, in message order.
  const reactions = [...base.reactions];
  for (const r of extract?.reactions ?? []) {
    const f = check(r.quote, r.segmentId);
    if (f && !reactions.some((x) => x.segmentId === f.segmentId && x.quote === f.quote)) {
      reactions.push({ term: r.term, quote: f.quote, segmentId: f.segmentId });
    }
  }
  const foundAtOf = (segmentId: string): string => segById.get(segmentId)?.createdAt ?? flaggedAt;
  reactions.sort((a, b) =>
    compare(
      { quote: a.quote, segmentId: a.segmentId, foundAt: foundAtOf(a.segmentId) },
      { quote: b.quote, segmentId: b.segmentId, foundAt: foundAtOf(b.segmentId) },
    ),
  );

  // Seriousness hints: verified only. Infection and disfigurement are criteria only for
  // cosmetics (MoCRA section 605), so they are not suggested for other product types.
  const allowed = (c: Seriousness): boolean =>
    settings.productType === 'cosmetic' || !COSMETIC_ONLY_SERIOUSNESS.includes(c);
  const suggested = base.seriousness.suggested.filter((s) => allowed(s.criterion));
  for (const h of extract?.seriousnessHints ?? []) {
    if (!allowed(h.criterion)) continue;
    const f = check(h.quote, h.segmentId);
    if (f && !suggested.some((x) => x.criterion === h.criterion && x.segmentId === f.segmentId && x.quote === f.quote)) {
      suggested.push({ criterion: h.criterion, quote: f.quote, segmentId: f.segmentId });
    }
  }

  // Candidates per detail from this extract.
  const candidates: Record<DetailKey, Found[]> = { patient: [], reporter: [], reaction: [], product: [] };
  if (extract) {
    for (const k of ['patient', 'reporter', 'product'] as const) {
      const d = extract[k];
      const f = d.found ? check(d.quote, d.segmentId) : null;
      if (f) candidates[k].push(f);
    }
  }
  for (const r of reactions) candidates.reaction.push({ quote: r.quote, segmentId: r.segmentId, foundAt: foundAtOf(r.segmentId) });

  const requesterSeg = segById.get('desc') ?? segments[0];
  const details = {} as Record<DetailKey, Detail>;
  for (const k of DETAIL_KEYS) {
    const p = base.details[k];
    const searchedSegmentIds = union(p.searchedSegmentIds, searched);
    const quoted = [...candidates[k]];
    if (p.state === 'found' && p.source === 'quote' && p.quote !== null && p.segmentId !== null && p.foundAt !== null) {
      quoted.push({ quote: p.quote, segmentId: p.segmentId, foundAt: p.foundAt });
    }
    // Rule 2: the earliest verified quote wins. New information also overrides an earlier
    // "confirmed missing", because the detail is no longer missing.
    const earliest = quoted.sort(compare)[0];
    if (earliest) {
      details[k] = { state: 'found', source: 'quote', ...earliest, searchedSegmentIds };
    } else if (p.state === 'found') {
      details[k] = { ...p, searchedSegmentIds };
    } else if (k === 'reporter' && extractRan) {
      // Rule 3: no other named reporter, so the customer who wrote the request is the reporter.
      details[k] = {
        state: 'found',
        source: 'requester',
        quote: null,
        segmentId: requesterSeg?.id ?? 'desc',
        foundAt: requesterSeg?.createdAt ?? flaggedAt,
        searchedSegmentIds,
      };
    } else {
      details[k] = { ...p, searchedSegmentIds };
    }
  }

  // Rule 6: the reporter's view is stored and read by no rule below.
  let reporterView = base.reporterView;
  if (extract?.reporterView.present) {
    const f = check(extract.reporterView.quote, extract.reporterView.segmentId);
    if (f) reporterView = { quote: f.quote, segmentId: f.segmentId };
  }

  // Rule 8: hearsay, once seen, stays flagged. Outcome-only follows the latest extract,
  // because a later message can describe the reaction.
  const flags = {
    hearsay: base.flags.hearsay || (extract?.hearsay ?? false),
    outcomeOnly: extract ? extract.outcomeOnly : base.flags.outcomeOnly,
  };

  // Rule 4: day zero is the latest foundAt across the four details, only when all four are found.
  let dayZero: CaseBody['dayZero'] = null;
  if (DETAIL_KEYS.every((k) => details[k].state === 'found')) {
    for (const k of DETAIL_KEYS) {
      const d = details[k];
      if (d.foundAt === null || d.segmentId === null) continue;
      if (!dayZero || isLater(d.foundAt, dayZero.at)) dayZero = { at: d.foundAt, segmentId: d.segmentId };
    }
  }
  // The clock never moves later once started (for example when a named reporter replaces
  // the requester): a later day zero pushes the due date later and could make a report
  // late, so the earlier start is the safe one.
  if (dayZero && base.dayZero && isLater(dayZero.at, base.dayZero.at)) dayZero = base.dayZero;

  let body: CaseBody = {
    ...base,
    details,
    reactions,
    seriousness: { ...base.seriousness, suggested },
    reporterView,
    flags,
    dayZero,
  };
  if (dayZero) body.validSince = base.validSince ?? dayZero.at;

  // Rule 5: a not-a-case request reopens when a newer message brings a verified reaction.
  // The caller writes the `reopened` audit row when prior.notACase is set and body.notACase is not.
  const notACase = base.notACase;
  if (notACase && extract) {
    const reopened = reactions.some((r) => isLater(foundAtOf(r.segmentId), notACase.at));
    if (reopened) {
      const { notACase: _cleared, ...rest } = body;
      body = rest;
    }
  }

  return { body, status: statusOf(body, extractRan), dayZeroAt: dayZero?.at ?? null };
}

/** Rule 5. Only a person's stored action yields `confirmed` or `not-a-case`. */
function statusOf(body: CaseBody, extractRan: boolean): CaseStatus {
  if (body.notACase) return 'not-a-case';
  if (body.confirmedBy) return 'confirmed';
  if (!extractRan) return 'possible';
  if (body.dayZero) return 'valid';
  // Rule 4 exception: an outcome-only death is treated as urgent ("follow-up needed"),
  // and stays a possible case with no day zero until the details arrive.
  if (body.flags.outcomeOnly && body.seriousness.suggested.some((s) => s.criterion === 'death')) return 'possible';
  return 'needs-details';
}

/**
 * Rule 7. A person confirms a detail is missing, allowed only after a logged follow-up
 * asked for it. Returns a new body; the input is not changed.
 */
export function confirmMissing(body: CaseBody, detail: DetailKey, actor: string, at: string): CaseBody {
  if (!body.followUps.some((f) => f.askedFor.includes(detail))) throw new NoFollowUpLogged(detail);
  const d = body.details[detail];
  if (d.state === 'found') throw new DetailAlreadyFound(detail);
  return {
    ...body,
    details: {
      ...body.details,
      [detail]: { ...d, state: 'confirmed-missing', confirmedMissingBy: actor, confirmedMissingAt: at },
    },
  };
}

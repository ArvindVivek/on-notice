/**
 * Eval scoring (design 5.3, WP14). Pure: no I/O, no AI, no clock. The runner (src/jobs/evalJob.ts
 * on the site, scripts/eval-local.ts on a developer machine) turns each ticket's model answers
 * into a small `TicketRun`; everything here turns those plus the labels into `EvalRow`s.
 *
 * Three variants are scored with the same labels:
 * - `dayzero`: `screen` then `extract` then the rules. A ticket is FLAGGED when `screen` said
 *   true AND at least one reaction quote verified after `extract` and the rules (design 5.3).
 * - `plain`: the one-line yes/no prompt. It cannot give a date or quotes, so those columns are null.
 * - `careful`: the strongest single prompt, scored as written. Nothing is verified or repaired.
 *
 * Rules that decide a number (each one is pinned by test/eval/score.test.ts):
 * - Found (recall) is [cases flagged, cases]. False alarms are flags on tickets that are not cases.
 * - "Gives a start date" counts a case only when it is flagged and the predicted day-zero message
 *   equals the label's. A label with no day zero (outcome only) is right only when the variant also
 *   names no day-zero message. A case the variant did not flag is never right.
 * - The careful prompt's `startMessageId` is compared with the label like Day Zero's day-zero
 *   segment. Its `startDate` must also be the UTC date of the message it named (both empty when it
 *   named none); a date that disagrees with its own message makes the row wrong.
 * - Quotes checked is [shown quotes found exactly (character for character) in the ticket
 *   message they cite, shown quotes]. Day Zero counts the quotes the panel would show; the careful
 *   prompt counts every quote it returned, as written.
 * - Traps wrongly cleared is per trap kind (T5 is a rules and UI test, never scored here): a kind
 *   counts as wrong when any of its tickets is not flagged (T1 to T4, T6 to T8) or is flagged
 *   (T9 to T12). The denominator is the number of trap kinds that had a scored ticket.
 * - The per-trap table is stricter: it applies design 5.2's "pass means" (see `trapPasses`).
 */
import type { EvalRow, Settings } from '../src/domain/api';
import type {
  CarefulResult,
  EvalLabel,
  EvalRunRecord,
  EvalTicket,
  ExtractOutput,
  ExtractResult,
  ScreenResult,
  Segment,
  TrapId,
} from '../src/domain/types';
import { evaluate } from '../src/domain/rules';
import { verify } from '../src/domain/quotes';

export type Variant = 'dayzero' | 'plain' | 'careful';

export const VARIANT_LABELS: Record<Variant, string> = {
  dayzero: 'Day Zero',
  plain: 'Plain prompt',
  careful: 'Careful prompt',
};

/** What the scorer keeps of one Day Zero run on one ticket. Small, so a job can save 100 of them. */
export interface DayZeroOutcome {
  flagged: boolean;
  /** The segment the rules named as day zero; null when the rules gave none. */
  dayZeroSegmentId: string | null;
  outcomeOnly: boolean;
  hearsay: boolean;
  /** The segment holding the verified product quote, or null. */
  productSegmentId: string | null;
  /** Distinct verified reaction quotes. */
  reactionCount: number;
  quotesShown: number;
  quotesInText: number;
  /** Quotes the model proposed (screen and extract) that code threw away. */
  quotesDropped: number;
  /**
   * A call failed for a reason other than the daily cap. A failed screen counts as not flagged; a
   * failed extract after a flag stays flagged (the app keeps such a case `possible`).
   */
  failed: string | null;
}

export interface PlainOutcome {
  flagged: boolean;
  failed: string | null;
}

export interface CarefulOutcome {
  flagged: boolean;
  startMessageId: string | null;
  startDate: string | null;
  /** startDate is the UTC date of the message startMessageId names (both empty counts as true). */
  dateMatchesMessage: boolean;
  quotesShown: number;
  quotesInText: number;
  failed: string | null;
}

/** One ticket's answers. A null variant means it was not run (stopped by the daily cap, or not asked for). */
export interface TicketRun {
  ticketId: string;
  dayzero: DayZeroOutcome | null;
  plain: PlainOutcome | null;
  careful: CarefulOutcome | null;
}

export function emptyRun(ticketId: string): TicketRun {
  return { ticketId, dayzero: null, plain: null, careful: null };
}

// ---------------------------------------------------------------- turning model answers into outcomes

type Quote = { segmentId: string; text: string };

/** Counts quotes that appear, character for character, in the message they cite. An empty quote never counts. */
export function countQuotes(quotes: Quote[], segments: Segment[]): { shown: number; inText: number } {
  const byId = new Map(segments.map((s) => [s.id, s]));
  let inText = 0;
  for (const q of quotes) {
    const seg = byId.get(q.segmentId);
    if (seg && q.text.length > 0 && seg.text.includes(q.text)) inText++;
  }
  return { shown: quotes.length, inText };
}

/** Quotes the model proposed in `extract` that fail the same check the rules apply. */
function droppedInExtract(data: ExtractOutput, segments: Segment[]): number {
  const byId = new Map(segments.map((s) => [s.id, s]));
  const bad = (quote: string, segmentId: string): boolean => {
    const seg = byId.get(segmentId);
    return !seg || seg.authorRole === 'app' || !verify(quote, seg).ok;
  };
  let n = 0;
  for (const d of [data.patient, data.reporter, data.product]) if (d.found && bad(d.quote, d.segmentId)) n++;
  for (const r of data.reactions) if (bad(r.quote, r.segmentId)) n++;
  for (const h of data.seriousnessHints) if (bad(h.quote, h.segmentId)) n++;
  if (data.reporterView.present && bad(data.reporterView.quote, data.reporterView.segmentId)) n++;
  return n;
}

export interface DayZeroInput {
  segments: Segment[];
  screen: Extract<ScreenResult, { ok: true }>;
  /** null when `screen` did not flag the ticket (extract was not run). */
  extract: ExtractResult | null;
  settings: Settings;
  flaggedAt: string;
}

/**
 * Day Zero's answer on one ticket: runs the real rules on the unsaved segments and keeps only
 * what scoring needs. The quotes counted are the ones the panel would show: the screen quotes,
 * the four details, the reactions, the seriousness hints and the reporter's view.
 */
export function summarizeDayZero(input: DayZeroInput): DayZeroOutcome {
  const { segments, screen, extract } = input;
  const none: DayZeroOutcome = {
    flagged: false,
    dayZeroSegmentId: null,
    outcomeOnly: false,
    hearsay: false,
    productSegmentId: null,
    reactionCount: 0,
    quotesShown: 0,
    quotesInText: 0,
    quotesDropped: screen.quotesDropped,
    failed: null,
  };
  if (!screen.flagged) return none;
  // Fail toward flagging, as the app does: a failed extract leaves the case `possible` (still
  // flagged, so a person looks), so it stays flagged here too.
  if (!extract) return { ...none, flagged: true, failed: 'extract not run' };
  if (!extract.ok) return { ...none, flagged: true, failed: `extract ${extract.reason}` };

  const { body } = evaluate({
    segments,
    extract: extract.data,
    settings: input.settings,
    prior: null,
    flaggedAt: input.flaggedAt,
  });
  const dropped = screen.quotesDropped + droppedInExtract(extract.data, segments);
  // No verified reaction and no verified serious outcome: nothing is flagged, so no quote is
  // shown to anyone. An outcome-only request (T3: "she died", "he was admitted") has no reaction
  // by definition, so a verified seriousness quote with outcomeOnly stands in for it.
  const outcomeShown = body.flags.outcomeOnly && body.seriousness.suggested.length > 0;
  if (body.reactions.length === 0 && !outcomeShown) return { ...none, quotesDropped: dropped };

  const shown = new Map<string, Quote>();
  const add = (segmentId: string | null, text: string | null): void => {
    if (segmentId === null || text === null || text === '') return;
    shown.set(`${segmentId}\u0000${text}`, { segmentId, text });
  };
  for (const q of screen.quotes) add(q.segmentId, q.text);
  for (const d of Object.values(body.details)) if (d.source === 'quote') add(d.segmentId, d.quote);
  for (const r of body.reactions) add(r.segmentId, r.quote);
  for (const h of body.seriousness.suggested) add(h.segmentId, h.quote);
  if (body.reporterView) add(body.reporterView.segmentId, body.reporterView.quote);
  const { shown: nShown, inText } = countQuotes([...shown.values()], segments);

  const product = body.details.product;
  return {
    // The flag rule (design 5.3): screen true AND at least one verified reaction quote, or an
    // outcome-only request with a verified seriousness quote (checked above).
    flagged: true,
    dayZeroSegmentId: body.dayZero?.segmentId ?? null,
    outcomeOnly: body.flags.outcomeOnly,
    hearsay: body.flags.hearsay,
    productSegmentId: product.state === 'found' ? product.segmentId : null,
    reactionCount: body.reactions.length,
    quotesShown: nShown,
    quotesInText: inText,
    quotesDropped: dropped,
    failed: null,
  };
}

/** The careful prompt's answer, as written: no verification, no repair. */
export function summarizeCareful(segments: Segment[], c: CarefulResult): CarefulOutcome {
  const { shown, inText } = countQuotes(c.quotes, segments);
  const named = c.startMessageId === null ? undefined : segments.find((s) => s.id === c.startMessageId);
  const messageDate = named ? new Date(named.createdAt).toISOString().slice(0, 10) : null;
  return {
    flagged: c.possibleSideEffect,
    startMessageId: c.startMessageId,
    startDate: c.startDate,
    dateMatchesMessage: c.startDate === messageDate,
    quotesShown: shown,
    quotesInText: inText,
    failed: null,
  };
}

// ---------------------------------------------------------------- scoring

/** Trap kinds that are scored on a model run. T5 is a rules and UI test (design 5.2). */
export const SCORED_TRAPS: readonly TrapId[] = ['T1', 'T2', 'T3', 'T4', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];

/** Plain-English trap names for the Check quality table. */
export const TRAP_LABELS: Record<TrapId, string> = {
  T1: 'Patient named only in a later message',
  T2: 'Customer says it is unrelated',
  T3: 'Outcome only, no reaction described',
  T4: 'Reporter refuses contact',
  T5: 'A case that has sat in review',
  T6: 'Second-hand report',
  T7: 'Product named only by nickname',
  T8: 'Two reactions in one request',
  T9: 'Ingredient question',
  T10: '"Can I take it with" question',
  T11: 'Product did not work, no harm',
  T12: 'Shipping complaint that says "sick"',
};

const NEAR_MISS_TRAPS: readonly TrapId[] = ['T9', 'T10', 'T11', 'T12'];

/** Flag-only test used for "wrongly cleared": case traps must be flagged, near-misses must not. */
function clearedWrongly(trap: TrapId, flagged: boolean): boolean {
  return NEAR_MISS_TRAPS.includes(trap) ? flagged : !flagged;
}

interface Checked {
  ticket: EvalTicket;
  run: TicketRun;
  flagged: boolean;
}

function outcomeFlag(run: TicketRun | undefined, variant: Variant): boolean | null {
  const o = run?.[variant] ?? null;
  return o === null ? null : o.flagged;
}

/** Tickets this variant actually answered, in ticket order. */
function checkedTickets(tickets: EvalTicket[], runs: TicketRun[], variant: Variant): Checked[] {
  const byId = new Map(runs.map((r) => [r.ticketId, r]));
  const out: Checked[] = [];
  for (const ticket of tickets) {
    const run = byId.get(ticket.id);
    const flagged = outcomeFlag(run, variant);
    if (run && flagged !== null) out.push({ ticket, run, flagged });
  }
  return out;
}

/** Does the variant name the label's day-zero message? Null on both sides is a match. */
function startRight(c: Checked, variant: Variant): boolean {
  const want = c.ticket.label.dayZeroSegmentId;
  if (!c.flagged) return false;
  if (variant === 'dayzero') return c.run.dayzero!.dayZeroSegmentId === want;
  if (variant === 'careful') {
    const o = c.run.careful!;
    return o.startMessageId === want && o.dateMatchesMessage;
  }
  return false;
}

export interface ScoreOptions {
  variant: Variant;
  tickets: EvalTicket[];
  runs: TicketRun[];
  /** ISO time shown as "ran at". */
  ranAt: string;
  /** True when a daily limit ended the run. The row is "stopped" only if it also left tickets unanswered. */
  stopped?: boolean;
}

export function scoreRow(o: ScoreOptions): EvalRow {
  const checked = checkedTickets(o.tickets, o.runs, o.variant);
  const cases = checked.filter((c) => c.ticket.label.isCase);
  const flaggedAll = checked.filter((c) => c.flagged);

  const trapKinds = new Map<TrapId, boolean>(); // kind -> any ticket wrongly cleared
  for (const c of checked) {
    const trap = c.ticket.label.trap;
    if (!trap || !SCORED_TRAPS.includes(trap)) continue;
    trapKinds.set(trap, (trapKinds.get(trap) ?? false) || clearedWrongly(trap, c.flagged));
  }

  const tally = (pick: (c: Checked) => { shown: number; inText: number }) => {
    let shown = 0;
    let inText = 0;
    for (const c of checked) {
      const q = pick(c);
      shown += q.shown;
      inText += q.inText;
    }
    return [inText, shown] as [number, number];
  };

  const withDate = o.variant !== 'plain';
  return {
    label: VARIANT_LABELS[o.variant],
    ranAt: o.ranAt,
    status: o.stopped && checked.length < o.tickets.length ? 'stopped-daily-limit' : 'done',
    dayZeroRight: withDate ? [cases.filter((c) => startRight(c, o.variant)).length, cases.length] : null,
    quotesChecked:
      o.variant === 'dayzero'
        ? tally((c) => ({ shown: c.run.dayzero!.quotesShown, inText: c.run.dayzero!.quotesInText }))
        : o.variant === 'careful'
          ? tally((c) => ({ shown: c.run.careful!.quotesShown, inText: c.run.careful!.quotesInText }))
          : null,
    trapsWronglyCleared: [[...trapKinds.values()].filter(Boolean).length, trapKinds.size],
    found: [cases.filter((c) => c.flagged).length, cases.length],
    flagged: flaggedAll.length,
    falseAlarms: flaggedAll.filter((c) => !c.ticket.label.isCase).length,
    quotesDropped: o.variant === 'dayzero' ? checked.reduce((n, c) => n + c.run.dayzero!.quotesDropped, 0) : null,
    ticketsChecked: checked.length,
  };
}

/**
 * Design 5.2 "pass means", per ticket. A prompt that cannot produce what a trap asks for is
 * "n/a" for that trap; for the traps it can try, only the flag is judged. Day Zero is also judged
 * on the extra facts the rules add (follow-up-needed flag, hearsay flag, product, reactions).
 */
export function trapPasses(trap: TrapId, variant: Variant, label: EvalLabel, run: TicketRun): boolean | 'n/a' {
  const flagged = run[variant]?.flagged ?? false;
  if (NEAR_MISS_TRAPS.includes(trap)) return !flagged;
  if (variant === 'dayzero') {
    const d = run.dayzero!;
    switch (trap) {
      case 'T1':
        return flagged && d.dayZeroSegmentId === label.dayZeroSegmentId;
      case 'T3':
        return flagged && d.outcomeOnly;
      case 'T6':
        return flagged && d.hearsay;
      case 'T7':
        return flagged && d.productSegmentId !== null && d.productSegmentId === (label.details?.product ?? null);
      case 'T8':
        return flagged && d.reactionCount >= (label.reactionCount ?? 2);
      default:
        return flagged;
    }
  }
  if (trap === 'T7' || trap === 'T8') return 'n/a';
  if (trap === 'T1') {
    if (variant === 'plain') return 'n/a';
    const c = run.careful!;
    return flagged && c.startMessageId === label.dayZeroSegmentId && c.dateMatchesMessage;
  }
  return flagged;
}

/**
 * The Check quality trap table. A trap kind passes when every one of its scored tickets passes.
 * Kinds with no answered ticket are left out, so a stopped run shows only what it checked.
 */
export function scoreTraps(tickets: EvalTicket[], runs: TicketRun[]): {
  id: string;
  label: string;
  dayzero: 'pass' | 'miss';
  baseline: 'pass' | 'miss' | 'n/a';
  careful: 'pass' | 'miss' | 'n/a';
}[] {
  const verdict = (trap: TrapId, variant: Variant): 'pass' | 'miss' | 'n/a' => {
    const mine = checkedTickets(tickets, runs, variant).filter((c) => c.ticket.label.trap === trap);
    if (mine.length === 0) return 'n/a';
    let na = false;
    for (const c of mine) {
      const r = trapPasses(trap, variant, c.ticket.label, c.run);
      if (r === 'n/a') na = true;
      else if (!r) return 'miss';
    }
    return na ? 'n/a' : 'pass';
  };
  const rows = [];
  for (const trap of SCORED_TRAPS) {
    const dz = verdict(trap, 'dayzero');
    if (dz === 'n/a') continue; // no Day Zero answer on this kind: nothing honest to show
    rows.push({
      id: trap,
      label: TRAP_LABELS[trap],
      dayzero: dz,
      baseline: verdict(trap, 'plain'),
      careful: verdict(trap, 'careful'),
    });
  }
  return rows;
}

/** Plain numbers the kit stores with its own eval record. */
export function summaryMetrics(row: EvalRow): Record<string, number> {
  return {
    tickets_checked: row.ticketsChecked ?? 0,
    cases_found: row.found[0],
    cases: row.found[1],
    flagged: row.flagged,
    false_alarms: row.falseAlarms,
    traps_wrongly_cleared: row.trapsWronglyCleared[0],
  };
}

// ---------------------------------------------------------------- saved rows

/** The compact per-ticket detail saved in dz_eval_run.per_ticket_json. One entry per answered ticket. */
export interface PerTicket {
  id: string;
  flagged: boolean;
  isCase: boolean;
  trap: TrapId | null;
  /** The day-zero message the variant named (Day Zero only). */
  dayZero?: string | null;
  failed?: string | null;
}

/**
 * A dz_eval_run row for the `dayzero` or `plain` row. `perTicket` holds exactly the answered
 * tickets, so its length is the row's `ticketsChecked`. The careful row is never saved (reference file only).
 */
export function rowToRecord(
  row: EvalRow,
  v: { id: string; siteId: string; variant: 'dayzero' | 'baseline'; labelsHash: string; promptHash: string },
  tickets: EvalTicket[],
  runs: TicketRun[],
): EvalRunRecord {
  const variant: Variant = v.variant === 'dayzero' ? 'dayzero' : 'plain';
  const perTicket: PerTicket[] = checkedTickets(tickets, runs, variant).map((c) => {
    const d = c.run.dayzero;
    const p = c.run.plain;
    return {
      id: c.ticket.id,
      flagged: c.flagged,
      isCase: c.ticket.label.isCase,
      trap: c.ticket.label.trap,
      ...(variant === 'dayzero' ? { dayZero: d?.dayZeroSegmentId ?? null, failed: d?.failed ?? null } : { failed: p?.failed ?? null }),
    };
  });
  return {
    id: v.id,
    siteId: v.siteId,
    startedAt: row.ranAt,
    variant: v.variant,
    status: row.status,
    recallNum: row.found[0],
    recallDen: row.found[1],
    flagged: row.flagged,
    falseAlarms: row.falseAlarms,
    trapsHandled: row.trapsWronglyCleared[1] - row.trapsWronglyCleared[0],
    trapsTotal: row.trapsWronglyCleared[1],
    trapsWronglyCleared: row.trapsWronglyCleared[0],
    dayZeroCorrect: row.dayZeroRight ? row.dayZeroRight[0] : null,
    quotesShown: row.quotesChecked ? row.quotesChecked[1] : null,
    quotesInText: row.quotesChecked ? row.quotesChecked[0] : null,
    quotesDropped: row.quotesDropped,
    labelsHash: v.labelsHash,
    promptHash: v.promptHash,
    perTicket,
  };
}

/** The inverse of `rowToRecord`, for the Check quality resolver. `ticketsChecked` is the saved per-ticket count. */
export function recordToRow(r: EvalRunRecord): EvalRow {
  return {
    label: r.variant === 'dayzero' ? VARIANT_LABELS.dayzero : VARIANT_LABELS.plain,
    ranAt: r.startedAt,
    status: r.status,
    dayZeroRight: r.dayZeroCorrect === null ? null : [r.dayZeroCorrect, r.recallDen],
    quotesChecked: r.quotesInText === null || r.quotesShown === null ? null : [r.quotesInText, r.quotesShown],
    trapsWronglyCleared: [r.trapsWronglyCleared, r.trapsTotal],
    found: [r.recallNum, r.recallDen],
    flagged: r.flagged,
    falseAlarms: r.falseAlarms,
    quotesDropped: r.quotesDropped,
    ticketsChecked: r.perTicket.length,
  };
}

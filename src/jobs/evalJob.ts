/**
 * `dz.eval` (design 2.6, 5.4): runs the 100 golden tickets through `screen` then `extract` then
 * the rules (all in memory, no Jira writes), plus the plain-prompt question for each, then scores
 * and saves two `dz_eval_run` rows (`dayzero`, `baseline`). The careful prompt is not run here: its
 * row comes only from the bundled reference (design 2.6) so one run stays near 220,000 tokens.
 *
 * - Steps: 1 run the tickets through the kit `runEval` (3 at a time, inside this job step),
 *   2 save the On Notice row, 3 save the plain-prompt row.
 * - No reservations: every call goes through `generateJSON`, which applies the kit caps itself.
 *   On `cap_reached` the run stops, nothing is retried, and the rows are saved as
 *   `stopped-daily-limit` with `ticketsChecked`.
 * - Only `rerunEval` (the resolver, gated by the kit `canRerun`) enqueues this job. Nothing here
 *   runs at module load.
 */
import {
  emptyRun,
  rowToRecord,
  scoreRow,
  summarizeCareful,
  summarizeDayZero,
  summaryMetrics,
  type CarefulOutcome,
  type DayZeroOutcome,
  type PlainOutcome,
  type TicketRun,
} from '../../eval/score';
import { baseline, careful } from '../ai/baseline';
import { extract } from '../ai/extract';
import { screen } from '../ai/screen';
import { SAMPLE_PRODUCTS } from '../config';
import type { Settings } from '../domain/api';
import type { EvalSet, EvalTicket, ExtractResult, Segment } from '../domain/types';
import { siteId } from '../platform/context';
import { defineJob, enqueue, kitUserError, runEval } from '../platform/kit';
import { nowIso } from '../platform/time';
import { insertEvalRun } from '../store/evalRuns';
import { rowId } from '../store/sqlValues';
import { defaultSettings } from '../store/settings';

export const EVAL_JOB = 'dz.eval';
/** The kit eval set id: the golden tickets. */
export const EVAL_SET_ID = 'golden';

/** Tickets are given these times (offsets are minutes after the first message). Any fixed instant works; the day is not scored. */
export const EVAL_BASE_MS = Date.parse('2026-12-01T15:00:00Z');

// ---------------------------------------------------------------- tickets

export function toSegments(t: EvalTicket): Segment[] {
  return t.segments.map((s) => ({
    id: s.id,
    authorRole: s.authorRole,
    createdAt: new Date(EVAL_BASE_MS + s.offsetMinutes * 60_000).toISOString(),
    text: s.text,
  }));
}

/** Checks the shape of an eval file and returns it typed. Throws a plain Error naming the first problem. */
export function parseEvalSet(raw: unknown, expected: EvalSet['setId']): EvalSet {
  const bad = (what: string): never => {
    throw new Error(`The ${expected} eval file is not in the expected shape: ${what}.`);
  };
  const o = raw as { setId?: unknown; tickets?: unknown } | null;
  if (!o || typeof o !== 'object') return bad('not an object');
  if (o.setId !== expected) return bad(`setId is ${JSON.stringify(o.setId)}`);
  if (!Array.isArray(o.tickets) || o.tickets.length === 0) return bad('no tickets');
  for (const t of o.tickets as Partial<EvalTicket>[]) {
    if (typeof t?.id !== 'string') return bad('a ticket has no id');
    if (t.kind !== 'case' && t.kind !== 'near-miss' && t.kind !== 'ordinary') return bad(`${t.id} has no kind`);
    if (!Array.isArray(t.segments) || t.segments.length === 0) return bad(`${t.id} has no segments`);
    for (const s of t.segments) {
      if (typeof s?.id !== 'string' || typeof s.text !== 'string' || typeof s.offsetMinutes !== 'number') {
        return bad(`${t.id} has a malformed segment`);
      }
      if (s.authorRole !== 'customer' && s.authorRole !== 'agent') return bad(`${t.id} segment ${s.id} has no author role`);
    }
    if (typeof t.label?.isCase !== 'boolean') return bad(`${t.id} has no label`);
  }
  return raw as EvalSet;
}

type GoldenLoader = () => Promise<EvalSet>;

/** The golden file is imported only when the job needs it, so loading this module never reads labels. */
const bundledGolden: GoldenLoader = async () => {
  const mod: { default?: unknown } = await import('../../eval/golden.json');
  return parseEvalSet(mod.default ?? mod, 'golden');
};

let goldenLoader: GoldenLoader = bundledGolden;

/** Tests give the job a small hand-made set. */
export function setGoldenLoader(fn: GoldenLoader | null): void {
  goldenLoader = fn ?? bundledGolden;
}

export function loadGolden(): Promise<EvalSet> {
  return goldenLoader();
}

// ---------------------------------------------------------------- running one ticket

export interface RunContext {
  products: Settings['products'];
  settings: Settings;
  /** Also ask the careful prompt (reference run only). */
  careful: boolean;
  /** Set when a call returned `cap_reached`; later tickets then make no calls. */
  stop: { stopped: boolean };
}

/** Builds the context both runners use. The eval always uses the made-up Calder & Finch products so results are comparable. */
export function makeRunContext(opts: { careful: boolean }): RunContext {
  return {
    products: SAMPLE_PRODUCTS.map((p) => ({ name: p.name, nicknames: [...p.nicknames] })),
    // Default settings, not the site's: the golden tickets are about the made-up products and the US consumer rule.
    settings: defaultSettings(),
    careful: opts.careful,
    stop: { stopped: false },
  };
}

const CAP = 'cap_reached';

function failedDayZero(reason: string): DayZeroOutcome {
  return {
    flagged: false,
    dayZeroSegmentId: null,
    outcomeOnly: false,
    hearsay: false,
    productSegmentId: null,
    reactionCount: 0,
    quotesShown: 0,
    quotesInText: 0,
    quotesDropped: 0,
    failed: reason,
  };
}

async function runDayZero(segments: Segment[], ctx: RunContext): Promise<DayZeroOutcome | 'cap'> {
  const s = await screen(segments, ctx.products);
  if (!s.ok) return s.reason === CAP ? 'cap' : failedDayZero(`screen ${s.reason}`);
  let ex: ExtractResult | null = null;
  if (s.flagged) {
    ex = await extract(segments, ctx.products);
    if (!ex.ok && ex.reason === CAP) return 'cap';
  }
  return summarizeDayZero({ segments, screen: s, extract: ex, settings: ctx.settings, flaggedAt: segments[0]!.createdAt });
}

async function runPlain(segments: Segment[]): Promise<PlainOutcome | 'cap'> {
  const r = await baseline(segments);
  if (r.ok) return { flagged: r.answer, failed: null };
  return r.reason === CAP ? 'cap' : { flagged: false, failed: r.reason };
}

async function runCareful(segments: Segment[], ctx: RunContext): Promise<CarefulOutcome | 'cap'> {
  const r = await careful(segments, ctx.products);
  if (r.ok) return summarizeCareful(segments, r);
  if (r.reason === CAP) return 'cap';
  return {
    flagged: false,
    startMessageId: null,
    startDate: null,
    dateMatchesMessage: true,
    quotesShown: 0,
    quotesInText: 0,
    failed: r.reason,
  };
}

/**
 * Runs one ticket. The variants run side by side (the plain and careful questions do not depend on
 * On Notice), so a ticket takes as long as its slowest chain. After a `cap_reached` the ticket's
 * unanswered variants stay null and every later ticket makes no calls.
 */
export async function runTicket(ticket: EvalTicket, ctx: RunContext): Promise<TicketRun> {
  const run = emptyRun(ticket.id);
  if (ctx.stop.stopped) return run;
  const segments = toSegments(ticket);
  const [dz, plain, car] = await Promise.all([
    runDayZero(segments, ctx),
    runPlain(segments),
    ctx.careful ? runCareful(segments, ctx) : Promise.resolve(null),
  ]);
  if (dz === 'cap' || plain === 'cap' || car === 'cap') ctx.stop.stopped = true;
  run.dayzero = dz === 'cap' ? null : dz;
  run.plain = plain === 'cap' ? null : plain;
  run.careful = car === 'cap' ? null : car;
  return run;
}

// ---------------------------------------------------------------- the job

/**
 * The kit's `runEval<I, L>` wants the label and the run's answer to share one type L, but a
 * golden label (what is right) and a TicketRun (what the models said) differ. L is the union;
 * the scorer here reads only the runs, and the labels go in only to be hashed.
 */
type EvalPairValue = TicketRun | EvalTicket['label'];

function isTicketRun(v: EvalPairValue): v is TicketRun {
  return typeof (v as Partial<TicketRun>).ticketId === 'string';
}

/** The items handed to the kit `runEval`: each ticket with its frozen label, in file order. */
export function evalItems(set: EvalSet): { input: EvalTicket; label: EvalPairValue }[] {
  return set.tickets.map((t) => ({ input: t, label: t.label }));
}

interface EvalJobState {
  startedAt: string;
  runs: TicketRun[];
  stopped: boolean;
  /** From the kit's EvalResult: hashes of the labels and of the prompts that were actually sent. */
  labelsHash: string;
  promptHash: string;
}

function need(state: EvalJobState | undefined): EvalJobState {
  if (!state) throw kitUserError('The quality check lost its place. Please run it again.');
  return state;
}

/** Called once at handler load by src/jobs/register.ts, after the kit is bound. */
export function registerEvalJob(): void {
  defineJob<Record<string, never>, EvalJobState>(EVAL_JOB, [
    {
      name: 'run-tickets',
      async run(ctx) {
        const startedAt = nowIso();
        const set = await loadGolden();
        const rc = makeRunContext({ careful: false });
        const total = set.tickets.length;
        let answered = 0;
        let runs: TicketRun[] = [];
        await ctx.progress(`Checking ${total} sample tickets`);
        const result = await runEval<EvalTicket, EvalPairValue>(
          EVAL_SET_ID,
          // The frozen labels themselves, so the kit's labelsHash fingerprints them (kit C12).
          // An empty run per ticket here made it a hash of the ticket ids only.
          evalItems(set),
          async (t) => {
            const r = await runTicket(t, rc);
            answered++;
            if (answered % 5 === 0) await ctx.progress(`Checked ${answered} of ${total} tickets`);
            return r;
          },
          (pairs) => {
            runs = pairs.flatMap((p) => (p.predicted && isTicketRun(p.predicted) ? [p.predicted] : []));
            return summaryMetrics(scoreRow({ variant: 'dayzero', tickets: set.tickets, runs, ranAt: startedAt, stopped: rc.stop.stopped }));
          },
        );
        return { startedAt, runs, stopped: rc.stop.stopped, labelsHash: result.labelsHash, promptHash: result.promptHash };
      },
    },
    {
      name: 'save-dayzero',
      async run(ctx) {
        const state = need(ctx.state);
        const { tickets } = await loadGolden();
        const row = scoreRow({ variant: 'dayzero', tickets, runs: state.runs, ranAt: state.startedAt, stopped: state.stopped });
        await insertEvalRun(
          rowToRecord(row, { id: rowId(ctx.jobId, 'dayzero'), siteId: siteId(), variant: 'dayzero', labelsHash: state.labelsHash, promptHash: state.promptHash }, tickets, state.runs),
        );
        return state;
      },
    },
    {
      name: 'save-baseline',
      async run(ctx) {
        const state = need(ctx.state);
        const { tickets } = await loadGolden();
        const row = scoreRow({ variant: 'plain', tickets, runs: state.runs, ranAt: state.startedAt, stopped: state.stopped });
        await insertEvalRun(
          rowToRecord(row, { id: rowId(ctx.jobId, 'baseline'), siteId: siteId(), variant: 'baseline', labelsHash: state.labelsHash, promptHash: state.promptHash }, tickets, state.runs),
        );
        if (state.stopped) {
          await ctx.progress(`Stopped: the daily limit was reached after ${row.ticketsChecked ?? 0} of ${tickets.length} tickets.`);
        }
        return state;
      },
    },
  ]);
}

/** Starts an eval run. Only the `rerunEval` resolver calls this, after the kit `canRerun` check. */
export function enqueueEval(owner: string | null): Promise<{ jobId: string }> {
  return enqueue(EVAL_JOB, {}, `eval:${nowIso()}`, { owner });
}

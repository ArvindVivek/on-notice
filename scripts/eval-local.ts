/**
 * `npm run eval:local -- --set tuning|golden [--write-reference] [--careful] [--max-in N] [--max-out N]`
 *
 * Runs the eval against the real API from this machine (needs ANTHROPIC_API_KEY, see local-llm.ts).
 * - `--set tuning`: prompt work. Prints the scores and the tickets that went wrong.
 * - `--set golden`: refused unless the SHA-256 of eval/golden.json equals eval/LABELS.sha256, so the
 *   labels cannot change after the prompts were written. It prints scores only, never per-ticket
 *   detail, so the golden set cannot be used to tune a prompt.
 * - `--write-reference` (golden only): also runs the careful prompt, then writes
 *   eval/reference-result.json, the file that ships in the app bundle. It is not written if a token
 *   cap or a daily limit stopped the run.
 * On Notice, the plain prompt and the careful prompt all use the same fast model (the extract step
 * too: LLM_TIER_EXTRACT must not be 'smart' for the reference run).
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { scoreRow, scoreTraps, trapPasses, type TicketRun, type Variant } from '../eval/score';
import { PROMPT_HASH } from '../src/ai/prompts';
import type { EvalRow, QualityView } from '../src/domain/api';
import type { EvalSet, EvalTicket } from '../src/domain/types';
import { makeRunContext, parseEvalSet, runTicket, type RunContext } from '../src/jobs/evalJob';
import { bindKit, type KitApi } from '../src/platform/kit';
import { createLocalLlm } from './local-llm';

const EVAL_DIR = new URL('../eval/', import.meta.url);
const GOLDEN_URL = new URL('golden.json', EVAL_DIR);
const TUNING_URL = new URL('tuning.json', EVAL_DIR);
const LABELS_URL = new URL('LABELS.sha256', EVAL_DIR);
const REFERENCE_URL = new URL('reference-result.json', EVAL_DIR);

/** Same number of tickets in flight as the kit's runEval on the site. */
const CONCURRENCY = 3;

/**
 * Token caps for one local run, so a loop or a bad prompt cannot spend freely. A golden run with
 * the careful prompt is about 320,000 tokens in and 70,000 out (the on-site run is about 220,000
 * in total); the caps leave room for retries. Tuning is 44 tickets, about 120,000 tokens in.
 */
const DEFAULT_CAPS = {
  golden: { maxIn: 600_000, maxOut: 120_000 },
  tuning: { maxIn: 250_000, maxOut: 60_000 },
} as const;

// ---------------------------------------------------------------- pure parts

export interface EvalLocalArgs {
  set: 'tuning' | 'golden';
  writeReference: boolean;
  careful: boolean;
  maxIn: number;
  maxOut: number;
}

/** Parses the command line. Throws an Error with a plain message that tells the person what to type. */
export function parseArgs(argv: string[]): EvalLocalArgs {
  const flagValue = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const known = new Set(['--set', '--write-reference', '--careful', '--max-in', '--max-out']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (!a.startsWith('--')) {
      if (i > 0 && ['--set', '--max-in', '--max-out'].includes(argv[i - 1]!)) continue;
      throw new Error(`Unexpected "${a}". Use --set tuning or --set golden.`);
    }
    if (!known.has(a)) throw new Error(`Unknown option "${a}". Use --set tuning|golden, --write-reference, --careful, --max-in, --max-out.`);
  }
  const set = flagValue('--set');
  if (set !== 'tuning' && set !== 'golden') throw new Error('Choose a set: --set tuning or --set golden.');
  const writeReference = argv.includes('--write-reference');
  if (writeReference && set !== 'golden') throw new Error('--write-reference needs --set golden: the reference result is scored on the golden set.');
  const num = (name: string, fallback: number): number => {
    const v = flagValue(name);
    if (v === undefined) return fallback;
    const n = Number(v);
    if (!Number.isFinite(n) || n <= 0) throw new Error(`${name} needs a positive number, not "${v}".`);
    return n;
  };
  return {
    set,
    writeReference,
    careful: writeReference || argv.includes('--careful'),
    maxIn: num('--max-in', DEFAULT_CAPS[set].maxIn),
    maxOut: num('--max-out', DEFAULT_CAPS[set].maxOut),
  };
}

export function sha256Hex(data: Uint8Array | string): string {
  return createHash('sha256').update(data).digest('hex');
}

/** The first hex word of a LABELS.sha256 line ("<hash>  eval/golden.json"). */
export function expectedLabelsHash(labelsFile: string): string | null {
  const m = /^\s*([0-9a-f]{64})\b/i.exec(labelsFile);
  return m ? m[1]!.toLowerCase() : null;
}

export type HashCheck = { ok: true; hash: string } | { ok: false; message: string };

/** Compares the golden file's bytes with the frozen hash. A mismatch means the labels changed after they were frozen. */
export function checkLabelsHash(goldenBytes: Uint8Array | string, labelsFile: string): HashCheck {
  const expected = expectedLabelsHash(labelsFile);
  if (!expected) {
    return { ok: false, message: 'Refusing to run the golden set: eval/LABELS.sha256 is missing or does not hold a SHA-256.' };
  }
  const actual = sha256Hex(goldenBytes);
  if (actual !== expected) {
    return {
      ok: false,
      message:
        'Refusing to run the golden set: eval/golden.json does not match eval/LABELS.sha256, so the labels changed after they were frozen.\n' +
        `  frozen:  ${expected}\n  current: ${actual}`,
    };
  }
  return { ok: true, hash: actual };
}

/** The shape of eval/reference-result.json. `baseline` is the plain prompt. */
export interface ReferenceFile {
  reference: EvalRow;
  baseline: EvalRow;
  careful: EvalRow;
  traps: QualityView['traps'];
  labelsHash: string;
  promptHash: string;
}

/** Scores a finished run and builds the reference file. `stopped` marks a run that a cap ended early. */
export function buildReferenceFile(opts: {
  tickets: EvalTicket[];
  runs: TicketRun[];
  ranAt: string;
  stopped: boolean;
  labelsHash: string;
  promptHash: string;
}): ReferenceFile {
  const row = (variant: Variant): EvalRow =>
    scoreRow({ variant, tickets: opts.tickets, runs: opts.runs, ranAt: opts.ranAt, stopped: opts.stopped });
  return {
    reference: row('dayzero'),
    baseline: row('plain'),
    careful: row('careful'),
    traps: scoreTraps(opts.tickets, opts.runs),
    labelsHash: opts.labelsHash,
    promptHash: opts.promptHash,
  };
}

/** Runs every ticket, `CONCURRENCY` at a time, in ticket order in the result. */
export async function runAll(tickets: EvalTicket[], ctx: RunContext, onTicket?: (done: number) => void): Promise<TicketRun[]> {
  const out: TicketRun[] = new Array(tickets.length);
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < tickets.length) {
        const i = next++;
        out[i] = await runTicket(tickets[i]!, ctx);
        onTicket?.(++done);
      }
    }),
  );
  return out;
}

/** Calls that failed for a reason other than a cap, across all variants. */
export function countFailures(runs: TicketRun[]): number {
  return runs.reduce((n, r) => n + [r.dayzero?.failed, r.plain?.failed, r.careful?.failed].filter(Boolean).length, 0);
}

const pair = (p: [number, number] | null, none = 'n/a'): string => (p ? `${p[0]}/${p[1]}` : none);

export function formatRow(r: EvalRow): string {
  return [
    `${r.label} (${r.status}, ${r.ticketsChecked ?? 0} tickets)`,
    `  found            ${pair(r.found)}`,
    `  flagged          ${r.flagged}  (false alarms ${r.falseAlarms})`,
    `  start date right ${pair(r.dayZeroRight, 'cannot give a date')}`,
    `  quotes in text   ${pair(r.quotesChecked, 'no quotes')}`,
    `  traps cleared    ${pair(r.trapsWronglyCleared)}  (wrongly)`,
    `  quotes dropped   ${r.quotesDropped ?? 'n/a'}`,
  ].join('\n');
}

// ---------------------------------------------------------------- the command

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  let set: EvalSet;
  let labelsHash: string | null = null;
  if (args.set === 'golden') {
    const bytes = readFileSync(GOLDEN_URL);
    const check = checkLabelsHash(bytes, readFileSync(LABELS_URL, 'utf8'));
    if (!check.ok) throw new Error(check.message);
    labelsHash = check.hash;
    set = parseEvalSet(JSON.parse(bytes.toString('utf8')), 'golden');
  } else {
    set = parseEvalSet(JSON.parse(readFileSync(TUNING_URL, 'utf8')), 'tuning');
  }
  if (args.writeReference && process.env.LLM_TIER_EXTRACT === 'smart') {
    throw new Error('The reference run uses the fast model for every prompt. Unset LLM_TIER_EXTRACT (or set it to fast) and run again.');
  }

  const llm = createLocalLlm({ maxTokensIn: args.maxIn, maxTokensOut: args.maxOut, maxRejects: 2 });
  bindKit({ getLlm: () => llm } as unknown as KitApi);

  const ranAt = new Date().toISOString();
  const ctx = makeRunContext({ careful: args.careful });
  console.log(`Running ${set.tickets.length} ${args.set} tickets (prompts ${PROMPT_HASH.slice(0, 12)}).`);
  const runs = await runAll(set.tickets, ctx, (n) => {
    if (n % 10 === 0) console.log(`  ${n} of ${set.tickets.length} tickets`);
  });

  const file = buildReferenceFile({
    tickets: set.tickets,
    runs,
    ranAt,
    stopped: ctx.stop.stopped,
    labelsHash: labelsHash ?? sha256Hex(JSON.stringify(set)),
    promptHash: PROMPT_HASH,
  });
  console.log(formatRow(file.reference));
  console.log(formatRow(file.baseline));
  if (args.careful) console.log(formatRow(file.careful));
  console.log('Traps (On Notice / plain / careful)');
  for (const t of file.traps) console.log(`  ${t.id} ${t.label}: ${t.dayzero} / ${t.baseline} / ${t.careful}`);

  if (args.set === 'tuning') {
    const byId = new Map(set.tickets.map((t) => [t.id, t]));
    for (const r of runs) {
      const t = byId.get(r.ticketId)!;
      if (r.dayzero && (r.dayzero.flagged !== t.label.isCase || r.dayzero.failed)) {
        console.log(`  miss ${t.id} ${t.kind} ${t.label.trap ?? ''} want ${t.label.isCase ? 'flag' : 'clear'} got ${r.dayzero.flagged ? 'flag' : 'clear'} ${r.dayzero.failed ?? ''}`.trimEnd());
      } else if (r.dayzero?.flagged && t.label.isCase) {
        const trap = t.label.trap;
        if (trap && trapPasses(trap, 'dayzero', t.label, r) === false) console.log(`  trap ${t.id} ${trap} missed`);
        if (r.dayzero.dayZeroSegmentId !== t.label.dayZeroSegmentId) {
          console.log(`  start ${t.id} want ${t.label.dayZeroSegmentId ?? 'none'} got ${r.dayzero.dayZeroSegmentId ?? 'none'}`);
        }
      }
    }
  }

  const failures = countFailures(runs);
  const tot = llm.totals;
  console.log(`tokens  in ${tot.tokensIn}  out ${tot.tokensOut}  calls ${tot.calls}  cost $${tot.costUsd.toFixed(4)}`);
  if (failures > 0) console.log(`failed calls (a failed screen or baseline counts as not flagged; a failed extract stays flagged): ${failures}`);
  if (tot.errors.length) console.log(`errors  ${tot.errors.slice(0, 3).join(' | ')}`);

  if (args.writeReference) {
    if (ctx.stop.stopped) {
      console.error('Not writing eval/reference-result.json: a token cap or daily limit stopped the run early.');
      process.exitCode = 1;
      return;
    }
    writeFileSync(REFERENCE_URL, `${JSON.stringify(file, null, 2)}\n`);
    console.log('Wrote eval/reference-result.json');
  }
}

// Run only when started as a script, never when a test imports the pure parts.
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e: unknown) => {
    console.error(`eval:local failed: ${(e as Error).message}`);
    process.exitCode = 1;
  });
}

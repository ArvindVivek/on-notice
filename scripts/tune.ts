/**
 * Prompt tuning on eval/tuning.json only (WP5). It never opens eval/golden.json.
 *
 *   npm --prefix <repo> exec -- tsx <repo>/scripts/tune.ts --max-in 60000 --max-out 10000
 *   (npm exec runs in the caller's folder, so give tsx the absolute script path.)
 *
 * Runs `screen` on every ticket and `extract` on the flagged ones through the local
 * provider, then scores with a simple local scorer:
 * - recall: flagged cases / cases;
 * - precision: flagged cases / flagged tickets;
 * - day-zero right: cases whose predicted day-zero message matches the label.
 * Prints the prompt hash and the token totals. The caps stop calls before a total is passed.
 */
import { readFileSync } from 'node:fs';
import { extract } from '../src/ai/extract';
import { PROMPT_HASH } from '../src/ai/prompts';
import { screen } from '../src/ai/screen';
import { SAMPLE_PRODUCTS } from '../src/config';
import { verify } from '../src/domain/quotes';
import type { DetailKey, EvalSet, EvalTicket, ExtractOutput, Segment } from '../src/domain/types';
import { bindKit, type KitApi } from '../src/platform/kit';
import { createLocalLlm } from './local-llm';

const TUNING_PATH = new URL('../eval/tuning.json', import.meta.url);
const BASE_MS = Date.parse('2026-12-01T15:00:00Z');
/** One call at a time: a rejected request shape stops after 2 calls, never a burst of parallel ones. */
const CONCURRENCY = 1;

function arg(name: string): number | undefined {
  const i = process.argv.indexOf(name);
  const v = i >= 0 ? Number(process.argv[i + 1]) : NaN;
  return Number.isFinite(v) ? v : undefined;
}

function toSegments(t: EvalTicket): Segment[] {
  return t.segments.map((s) => ({
    id: s.id,
    authorRole: s.authorRole,
    createdAt: new Date(BASE_MS + s.offsetMinutes * 60_000).toISOString(),
    text: s.text,
  }));
}

/** The predicted segment per detail: the model's verified quote, reporter defaults to the requester. */
function predictDetails(data: ExtractOutput, segs: Segment[]): Record<DetailKey, string | null> {
  const byId = new Map(segs.map((s) => [s.id, s]));
  const ok = (quote: string, id: string) => {
    const s = byId.get(id);
    return !!s && s.authorRole === 'customer' && quote.trim() !== '' && verify(quote, s).ok;
  };
  const one = (d: { found: boolean; quote: string; segmentId: string }) => (d.found && ok(d.quote, d.segmentId) ? d.segmentId : null);
  const order = (id: string) => byId.get(id)?.createdAt ?? '';
  const reactions = data.reactions.filter((r) => ok(r.quote, r.segmentId)).map((r) => r.segmentId);
  reactions.sort((a, b) => order(a).localeCompare(order(b)));
  return {
    patient: one(data.patient),
    reporter: one(data.reporter) ?? 'requester',
    reaction: reactions[0] ?? null,
    product: one(data.product),
  };
}

function dayZero(details: Record<DetailKey, string | null>, segs: Segment[], outcomeOnly: boolean): string | null {
  if (outcomeOnly && details.reaction === null) return null;
  const at = (id: string) => (id === 'requester' ? segs[0]!.createdAt : (segs.find((s) => s.id === id)?.createdAt ?? ''));
  let last: string | null = null;
  for (const id of Object.values(details)) {
    if (id === null) return null;
    if (last === null || at(id) > at(last)) last = id;
  }
  return last === 'requester' ? segs[0]!.id : last;
}

async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]!);
      }
    }),
  );
  return out;
}

async function main(): Promise<void> {
  const set = JSON.parse(readFileSync(TUNING_PATH, 'utf8')) as EvalSet;
  if (set.setId !== 'tuning') throw new Error('tune.ts runs on the tuning set only.');
  const llm = createLocalLlm({ maxTokensIn: arg('--max-in'), maxTokensOut: arg('--max-out'), maxRejects: 2 });
  bindKit({ getLlm: () => llm } as unknown as KitApi);
  const products = SAMPLE_PRODUCTS.map((p) => ({ name: p.name, nicknames: [...p.nicknames] }));

  const rows = await pool(set.tickets, CONCURRENCY, async (t) => {
    const segs = toSegments(t);
    const s = await screen(segs, products);
    if (!s.ok) return { t, error: `screen ${s.reason}`, flagged: false, dz: null as string | null, details: null };
    if (!s.flagged) return { t, flagged: false, failSafe: false, dz: null, details: null, error: '' };
    const e = await extract(segs, products);
    if (!e.ok) return { t, flagged: true, failSafe: s.failSafe, dz: null, details: null, error: `extract ${e.reason}` };
    const details = predictDetails(e.data, segs);
    return { t, flagged: true, failSafe: s.failSafe, dz: dayZero(details, segs, e.data.outcomeOnly), details, error: '' };
  });

  const cases = rows.filter((r) => r.t.label.isCase);
  const flagged = rows.filter((r) => r.flagged);
  const tp = cases.filter((r) => r.flagged).length;
  const dzRight = cases.filter((r) => r.dz === r.t.label.dayZeroSegmentId).length;
  let detailRight = 0;
  let detailTotal = 0;
  for (const r of cases) {
    for (const k of ['patient', 'reporter', 'reaction', 'product'] as const) {
      detailTotal++;
      if (r.details && r.details[k] === r.t.label.details?.[k]) detailRight++;
    }
  }

  console.log(`prompt hash   ${PROMPT_HASH}`);
  console.log(`recall        ${tp}/${cases.length}`);
  console.log(`precision     ${tp}/${flagged.length}`);
  console.log(`day zero      ${dzRight}/${cases.length}`);
  console.log(`details       ${detailRight}/${detailTotal}`);
  for (const r of rows) {
    const miss = r.t.label.isCase !== r.flagged || (r.t.label.isCase && r.dz !== r.t.label.dayZeroSegmentId) || r.error;
    if (!miss) continue;
    const want = r.t.label.isCase ? `dz=${r.t.label.dayZeroSegmentId} ${JSON.stringify(r.t.label.details)}` : 'not a case';
    const got = r.flagged ? `dz=${r.dz} ${JSON.stringify(r.details)}` : 'not flagged';
    console.log(`  ${r.t.id} ${r.t.kind} ${r.t.label.trap ?? ''} want ${want} got ${got} ${r.error ?? ''}`.trimEnd());
  }
  const tot = llm.totals;
  console.log(`tokens        in ${tot.tokensIn}  out ${tot.tokensOut}  calls ${tot.calls}  cost $${tot.costUsd.toFixed(4)}`);
  if (tot.errors.length) console.log(`errors        ${tot.errors.slice(0, 3).join(' | ')}`);
}

main().catch((e: unknown) => {
  console.error(`tune failed: ${(e as Error).message}`);
  process.exitCode = 1;
});

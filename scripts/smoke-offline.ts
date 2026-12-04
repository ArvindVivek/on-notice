/**
 * `npm run smoke` (WP19s): acceptance checks 1 to 6 and 8 to 11 through the real handlers, in one
 * process, with no network. Jira, KVS, SQL, the queue and the clock are the in-memory fakes in
 * test/fakes/. The model is a fake that replays test/fixtures/smoke-llm.json.
 *
 * - Prints one line per check ("check 4: ok") and "smoke: X/10 checks ok". Exits 1 on any failure.
 * - The clock is pinned to Thu Dec 17, 2026. Nothing waits on a real timer.
 * - The fake model fails the run when it is asked for a prompt or a ticket the fixture has no answer
 *   for, so changing a prompt forces a fixture refresh (see `promptHash` in the fixture).
 * - src/index.ts is not imported (it binds the real kit); the handlers are imported directly.
 */
import fixtureFile from '../test/fixtures/smoke-llm.json';
import seedFile from '../seed/requests.json';
import { KIT_SEED_OBJECT_DDL, setupFakes, llmFail, llmOk, type Fakes } from '../test/fakes';
import { PROMPT_HASH, PROMPT_PARTS } from '../src/ai/prompts';
import { unescapeText } from '../src/ai/format';
import { setGoldenLoader } from '../src/jobs/evalJob';
import { registerJobs } from '../src/jobs/register';
import { setJiraClient } from '../src/platform/jira';
import { homeHandlers } from '../src/resolvers/home';
import { panelHandlers } from '../src/resolvers/panel';
import { getCaseEvidence } from '../src/rovo/getCaseEvidence';
import { screenRequest } from '../src/rovo/screenRequest';
import { MUST_SAY_RULE } from '../src/rovo/shared';
import { getCase } from '../src/store/cases';
import { DZ_MIGRATIONS } from '../src/store/migrations';
import { defaultSettings } from '../src/store/settings';
import { onIssueCreated } from '../src/triggers/onIssueCreated';
import type { LlmRequest, LlmResult } from '../src/platform/kit';
import type { PanelView } from '../src/domain/api';
import type { EvalSet, EvalTicket } from '../src/domain/types';

/** Thu, Dec 17, 2026, the day the owner records the video. */
const NOW = '2026-12-17T15:00:00.000Z';
const PROJECT = 'CF';
const ACCOUNT = 'acct-smoke';
const ctx = { accountId: ACCOUNT };
const rovoCtx = { principal: { accountId: ACCOUNT } };
const PORTAL_KEY = 'CF-100';
const PORTAL_TEXT = 'I took two Restwell gummies and woke up with hives, my daughter is 9';
/** Written out here, not imported, so the check still fails if someone edits the line in src/brand.ts. */
const LIMITS =
  'Triage aid, not a validated system of record. Sample data is made up. A person confirms every case. On Notice never files a report.';
const TOTAL_CHECKS = 10;

// ---------------------------------------------------------------- the fake model

interface FixtureTicket {
  /** Only for tickets that are not in seed/requests.json. */
  segments?: { ref: string; text: string }[];
  [job: string]: unknown;
}

interface Fixture {
  promptHash: string;
  tickets: Record<string, FixtureTicket>;
}

const fixture = fixtureFile as unknown as Fixture;

interface SeedFileShape {
  requests: { externalKey: string; segments: { ref: string; text: string }[] }[];
}

/** Message refs and texts for every ticket the fake model knows, by ticket key. */
const knownTickets = new Map<string, { ref: string; text: string }[]>();
for (const r of (seedFile as unknown as SeedFileShape).requests) knownTickets.set(r.externalKey, r.segments);
for (const [key, t] of Object.entries(fixture.tickets)) if (t.segments) knownTickets.set(key, t.segments);

/** Every time the fake model had no answer. Any entry fails the run. */
const llmMisses: string[] = [];

function miss(message: string): LlmResult<never> {
  if (!llmMisses.includes(message)) llmMisses.push(message);
  return llmFail('provider_error');
}

const MESSAGE_TAG = /<message id="([^"]*)" from="([^"]*)" sent="[^"]*">([\s\S]*?)<\/message>/g;

/** Swaps seed refs ('desc', 'm2') for the real message ids in a canned answer. */
function withIds<T>(value: T, idOf: Map<string, string>): T {
  if (Array.isArray(value)) return value.map((v) => withIds(v, idOf)) as unknown as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = k === 'segmentId' && typeof v === 'string' && idOf.has(v) ? idOf.get(v) : withIds(v, idOf);
    }
    return out as T;
  }
  return value;
}

function canned(job: string, req: LlmRequest): LlmResult<unknown> {
  const part = PROMPT_PARTS.find((p) => p.name === job);
  if (!part) return miss(`${job}: not one of the four prompts`);
  // The request must carry the prompt this fixture was written for.
  const sameSystem = job === 'dz.baseline' ? req.user.startsWith(part.system) : req.system === part.system;
  if (!sameSystem || JSON.stringify(req.schema) !== JSON.stringify(part.schema)) {
    return miss(`${job}: the prompt or schema differs from the one in PROMPT_PARTS`);
  }
  const messages = [...req.user.matchAll(MESSAGE_TAG)].map((m) => ({ id: unescapeText(m[1]!), text: unescapeText(m[3]!) }));
  const first = messages[0]?.text;
  const key = [...knownTickets].find(([, segs]) => segs[0]?.text === first)?.[0];
  if (!key) return miss(`${job}: no ticket starts with "${(first ?? '').slice(0, 40)}"`);
  const answer = fixture.tickets[key]?.[job];
  if (answer === undefined) return miss(`${job}: no canned answer for ticket ${key}`);
  const segs = knownTickets.get(key)!;
  const idOf = new Map<string, string>();
  for (const m of messages) {
    const ref = segs.find((s) => s.text === m.text)?.ref;
    if (ref) idOf.set(ref, m.id);
  }
  return llmOk(withIds(answer, idOf));
}

function installFakeModel(f: Fakes): void {
  for (const job of ['dz.screen', 'dz.extract', 'dz.baseline']) f.kit.llm.on(job, (req) => canned(job, req));
}

function installFailingModel(f: Fakes, reason: 'ai_off' | 'cap_reached'): void {
  for (const job of ['dz.screen', 'dz.extract', 'dz.baseline', 'dz.careful']) f.kit.llm.on(job, () => llmFail(reason));
}

// ---------------------------------------------------------------- worlds

/** The fake Jira has no service desk routes; answer the request type lookup the seeder makes. */
function bindRequestTypes(f: Fakes): void {
  setJiraClient(async (req) => {
    if (req.path.startsWith('/rest/servicedeskapi/servicedesk/')) {
      return {
        status: 200,
        json: {
          values: [
            { id: '10', name: 'Get help' },
            { id: '11', name: 'Order or shipping' },
          ],
        },
      };
    }
    return f.jira.client(req);
  });
}

/** Fresh fakes, tables, settings and jobs. Nothing is seeded. */
async function freshWorld(): Promise<Fakes> {
  const f = setupFakes({ now: NOW });
  bindRequestTypes(f);
  await f.kit.api.runMigrations(DZ_MIGRATIONS);
  registerJobs();
  // The kit creates this table on its first seed; the segment reader looks every request up in it.
  await f.sql.execute(KIT_SEED_OBJECT_DDL);
  await homeHandlers.saveSettings({ ...defaultSettings(), projectKey: PROJECT }, ctx);
  return f;
}

interface Site {
  f: Fakes;
  /** Seed external key (H1) to Jira issue key. */
  keys: Record<string, string>;
  sweepJobId: string;
  /** Read when the sweep job had ended and none of the checks it queued had run. */
  sweepEarly: Awaited<ReturnType<typeof homeHandlers.sweepResult>>;
  /** Read after every check had finished. */
  sweep: Awaited<ReturnType<typeof homeHandlers.sweepResult>>;
}

/** Add sample data, then run the sweep: the path a judge takes first. */
async function seededSite(): Promise<Site> {
  const f = await freshWorld();
  installFakeModel(f);
  const seeded = await homeHandlers.addSampleData(undefined, ctx);
  await f.kit.drain();
  const seedJob = f.kit.jobs.find((j) => j.id === seeded.jobId);
  const keys = (seedJob?.state as { issueKeys?: Record<string, string> } | undefined)?.issueKeys;
  if (!keys || Object.keys(keys).length !== 40) throw new Error(`the seed job made ${Object.keys(keys ?? {}).length} requests, not 40`);
  const started = await homeHandlers.startSweep(undefined, ctx);
  if (!('jobId' in started)) throw new Error(`the sweep was refused: ${started.refused}`);
  // The sweep job alone first, as on a real site: it ends once the checks are queued, and
  // the page reads the result while they still run.
  await f.kit.runOnly(started.jobId);
  const job = f.kit.jobs.find((j) => j.id === started.jobId);
  if (job?.status !== 'done') throw new Error(`the sweep job ended as ${job?.status ?? 'missing'}`);
  const sweepEarly = await homeHandlers.sweepResult({ jobId: started.jobId }, ctx);
  await f.kit.drain();
  return { f, keys, sweepJobId: started.jobId, sweepEarly, sweep: await homeHandlers.sweepResult({ jobId: started.jobId }, ctx) };
}

let sitePromise: Promise<Site> | null = null;
/** The one seeded and swept site that checks 1 to 6, 9 and 10 share. Built once, on first use. */
function site(): Promise<Site> {
  sitePromise ??= seededSite();
  return sitePromise;
}

// ---------------------------------------------------------------- helpers

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

function keyOf(s: Site, externalKey: string): string {
  const k = s.keys[externalKey];
  assert(k, `no request was made for ${externalKey}`);
  return k;
}

async function caseView(s: Site, externalKey: string): Promise<PanelView> {
  return panelHandlers.getPanel({ issueKey: keyOf(s, externalKey) }, ctx);
}

function parseJson(text: string): Record<string, unknown> {
  return JSON.parse(text) as Record<string, unknown>;
}

/** A tiny golden set for the Check quality run, made from sample requests the fixture already covers. */
function smallGolden(): EvalSet {
  const seed = (seedFile as unknown as SeedFileShape).requests;
  const ticket = (key: string, kind: EvalTicket['kind'], label: EvalTicket['label']): EvalTicket => ({
    id: key,
    kind,
    segments: seed
      .find((r) => r.externalKey === key)!
      .segments.map((s, i) => ({
        id: s.ref,
        authorRole: (s as { authorRole?: 'customer' | 'agent' }).authorRole ?? 'customer',
        offsetMinutes: i * 1440,
        text: s.text,
      })),
    label,
  });
  const all = (id: string): NonNullable<EvalTicket['label']['details']> => ({ patient: id, reporter: 'requester', reaction: id, product: id });
  const none: EvalTicket['label'] = { isCase: false, dayZeroSegmentId: null, details: null, trap: null };
  return {
    setId: 'golden',
    tickets: [
      ticket('H1', 'case', { isCase: true, dayZeroSegmentId: 'm2', details: { patient: 'm2', reporter: 'requester', reaction: 'desc', product: 'desc' }, trap: 'T1' }),
      ticket('H2', 'case', { isCase: true, dayZeroSegmentId: 'desc', details: all('desc'), trap: 'T2' }),
      ticket('H4', 'case', { isCase: true, dayZeroSegmentId: 'desc', details: all('desc'), trap: null }),
      ticket('N1', 'near-miss', none),
      ticket('O1', 'ordinary', none),
    ],
  };
}

// ---------------------------------------------------------------- the checks

type Check = { n: number; run: () => Promise<void> };

/**
 * Checks 8 and 11 build their own worlds, and building a world rebinds the global adapters (Jira, SQL,
 * the kit). So they run after every check that reads the shared seeded site; the lines still print in
 * check order.
 */
const RUN_ORDER = [1, 2, 3, 4, 5, 6, 9, 10, 8, 11];

const checks: Check[] = [
  {
    // 1: seed 40, sweep, 6 cases, past due first.
    n: 1,
    async run() {
      const s = await site();
      // Before the checks ran, the result must say so: nothing counted as checked, nothing found.
      const early = s.sweepEarly;
      assert(early.total === 40, `the sweep found ${early.total} requests, not 40`);
      assert(early.pending > 0, 'the result showed nothing pending before any check had run');
      assert(early.checked === 0 && early.cases.length === 0, `before any check ran, the result said ${early.checked} checked and ${early.cases.length} cases`);
      const { checked, cases } = s.sweep;
      assert(s.sweep.pending === 0, `${s.sweep.pending} checks were still pending after the queue was empty`);
      assert(s.sweep.waiting === 0 && s.sweep.failed === 0, `${s.sweep.waiting} requests were left waiting and ${s.sweep.failed} failed`);
      assert(checked === 40, `the sweep checked ${checked} requests, not 40`);
      assert(cases.length === 6, `the sweep listed ${cases.length} cases, not 6`);
      const want = ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'].map((k) => keyOf(s, k)).sort();
      assert(JSON.stringify(cases.map((c) => c.issueKey).sort()) === JSON.stringify(want), `the cases are ${cases.map((c) => c.issueKey).join(', ')}`);
      // No seriousness is decided yet, so each case counts from its "if serious" date
      // (src/store/cases.ts workingDeadline). H5, furthest back on the sample timeline, is first and past due.
      const summary = cases.map((c) => `${c.issueKey} due ${c.due ?? `${c.dueIfSerious} if serious`} ${JSON.stringify(c.daysLeft)}`).join('; ');
      const first = cases[0]!;
      assert(first.issueKey === keyOf(s, 'H5') && first.daysLeft?.pastDue === true, `the first case is not H5 past due (${summary})`);
      const pastDue = cases.map((c) => c.daysLeft?.pastDue === true);
      assert(pastDue.every((p, i) => !p || pastDue.slice(0, i).every(Boolean)), `a past-due case comes after one that is not (${summary})`);
    },
  },
  {
    // 2: a portal ticket written by hand is flagged and shows four details.
    n: 2,
    async run() {
      const s = await site();
      const issue = s.f.jira.addIssue({ key: PORTAL_KEY, summary: 'Hives after gummies', description: PORTAL_TEXT, created: NOW });
      await onIssueCreated({ issue: { id: issue.id, key: issue.key, fields: { project: { key: PROJECT }, labels: [] } } });
      const queued = s.f.kit.jobs.find((j) => j.type === 'dz.screen' && j.idemKey === `screen:${issue.id}:desc`);
      assert(queued, 'the trigger did not queue a screen job');
      await s.f.kit.drain();
      const c = await getCase(PORTAL_KEY);
      assert(c, 'the portal ticket was not flagged');
      const d = c.body.details;
      for (const k of ['patient', 'reporter', 'reaction', 'product'] as const) assert(d[k].state === 'found', `${k} was not found (${d[k].state})`);
      assert(d.patient.quote === 'my daughter is 9', `patient quote is ${JSON.stringify(d.patient.quote)}`);
      assert(d.product.quote === 'Restwell gummies', `product quote is ${JSON.stringify(d.product.quote)}`);
      assert(d.reaction.quote === 'woke up with hives', `reaction quote is ${JSON.stringify(d.reaction.quote)}`);
      assert(d.reporter.source === 'requester', 'the reporter is not the requester');
      assert(c.status === 'valid', `status is ${c.status}, not valid`);
    },
  },
  {
    // 3: every quote shown is an exact substring of its message.
    n: 3,
    async run() {
      const s = await site();
      const rows = await homeHandlers.listCases({ filter: 'all' }, ctx);
      assert(rows.length >= 6, `only ${rows.length} cases to check`);
      let quotes = 0;
      for (const row of rows) {
        const view = await panelHandlers.getPanel({ issueKey: row.issueKey }, ctx);
        assert(view.state === 'case' && view.body, `${row.issueKey} has no case view`);
        const b = view.body;
        const shown: { quote: string | null; segmentId: string | null }[] = [
          ...b.screenQuotes.map((q) => ({ quote: q.text, segmentId: q.segmentId })),
          ...Object.values(b.details),
          ...b.reactions,
          ...b.seriousness.suggested,
          ...(b.reporterView ? [b.reporterView] : []),
        ];
        for (const q of shown) {
          if (!q.quote) continue;
          const seg = view.segments.find((x) => x.id === q.segmentId);
          assert(seg, `${row.issueKey}: the quote ${JSON.stringify(q.quote)} names a message that is not there`);
          assert(seg.text.includes(q.quote), `${row.issueKey}: ${JSON.stringify(q.quote)} is not in ${seg.label}`);
          quotes++;
        }
      }
      assert(quotes >= 20, `only ${quotes} quotes were checked`);
      void s;
    },
  },
  {
    // 4: H1, the patient arrives in message 2, so day zero is message 2.
    n: 4,
    async run() {
      const s = await site();
      const view = await caseView(s, 'H1');
      assert(view.state === 'case' && view.body && view.caseRow, `H1 is ${view.state}, not a case`);
      const [m1, m2] = view.segments;
      assert(m1 && m2 && view.segments.length === 2, 'H1 does not have two messages');
      const dz = view.body.dayZero;
      assert(dz, 'H1 has no day zero');
      assert(dz.segmentId === m2.id, `day zero is ${dz.segmentId}, not message 2 (${m2.id})`);
      assert(dz.at === m2.createdAt && dz.at !== m1.createdAt, 'day zero is not the time of message 2');
      assert(view.body.details.patient.segmentId === m2.id, 'the patient was not found in message 2');
      assert(view.caseRow.dayZero === dz.at, 'the case row shows a different day zero');
    },
  },
  {
    // 5: "I'm sure it's unrelated" leaves H2 flagged, and the Not-a-case dialog has no such option.
    n: 5,
    async run() {
      const s = await site();
      const issueKey = keyOf(s, 'H2');
      const view = await caseView(s, 'H2');
      assert(view.state === 'case' && view.body && view.caseRow, `H2 is ${view.state}, not a case`);
      assert(view.body.reporterView?.quote.includes('unrelated'), 'the reporter view was not recorded');
      assert(view.caseRow.status !== 'not-a-case' && view.caseRow.status !== 'confirmed', `H2 is ${view.caseRow.status}`);
      for (const reason of ['unrelated', 'reporter-says-unrelated', 'customer-thinks-unrelated']) {
        let refused = '';
        try {
          await panelHandlers.markNotACase({ issueKey, reason: reason as never }, ctx);
        } catch (err) {
          refused = err instanceof Error ? err.message : String(err);
        }
        assert(refused === 'Choose a reason from the list.', `reason "${reason}" was not refused (${refused || 'no error'})`);
      }
      const after = await getCase(issueKey);
      assert(after && after.status !== 'not-a-case', 'H2 was cleared');
    },
  },
  {
    // 6: "Mark confirmed missing" is refused until a follow-up asking for that detail is logged.
    n: 6,
    async run() {
      const s = await site();
      const issueKey = keyOf(s, 'H3');
      const before = await caseView(s, 'H3');
      assert(before.body?.details.reaction.state === 'not-found-yet', `H3 reaction is ${before.body?.details.reaction.state}`);
      let refused = '';
      try {
        await panelHandlers.confirmMissing({ issueKey, detail: 'reaction' }, ctx);
      } catch (err) {
        refused = err instanceof Error ? err.message : String(err);
      }
      assert(refused === 'Ask the customer first. The rules require a recorded attempt.', `not refused before a follow-up (${refused || 'no error'})`);
      const draft = await panelHandlers.draftReply({ issueKey }, ctx);
      assert(draft.askedFor.includes('reaction'), `the draft does not ask for the reaction (${draft.askedFor.join(', ')})`);
      await panelHandlers.sendReply({ issueKey, text: draft.text, askedFor: draft.askedFor }, ctx);
      const after = await panelHandlers.confirmMissing({ issueKey, detail: 'reaction' }, ctx);
      assert(after.body?.details.reaction.state === 'confirmed-missing', `reaction is ${after.body?.details.reaction.state} after the follow-up`);
    },
  },
  {
    // 8: Check quality. Reference rows with no AI call, run adds the site row, then the run is refused.
    n: 8,
    async run() {
      const f = await freshWorld();
      installFakeModel(f);
      setGoldenLoader(async () => smallGolden());
      try {
        const q = await homeHandlers.getQuality(undefined, ctx);
        assert(q.reference.label && q.baseline.label && q.careful.label, 'a bundled reference row is missing');
        assert(q.site === null, 'a site row exists before any run');
        assert(q.canRerun, 'the run is not offered on a fresh site');
        assert(f.kit.llm.calls.length === 0, `getQuality made ${f.kit.llm.calls.length} model calls`);

        const first = await homeHandlers.rerunEval(undefined, ctx);
        assert('jobId' in first, `the first run was refused (${JSON.stringify(first)})`);
        await f.kit.drain();
        const done = await homeHandlers.getQuality(undefined, ctx);
        assert(done.site, 'no site row after the run');
        assert(done.site.status === 'done' && done.site.ticketsChecked === 5, `the site row is ${done.site.status} after ${done.site.ticketsChecked} tickets`);
        assert(f.kit.llm.calls.length > 0, 'the run made no model calls');

        // One run a day (EVAL_RUNS_PER_DAY, passed to the kit's init; kit v0.1.0 canRerun). A minute
        // later is a new job key, so only the daily rule can refuse it.
        f.setNow('2026-12-17T15:01:00.000Z');
        const second = await homeHandlers.rerunEval(undefined, ctx);
        assert('refused' in second && second.refused === 'already-today', `a second run the same day was not refused (${JSON.stringify(second)})`);
        assert(!(await homeHandlers.getQuality(undefined, ctx)).canRerun, 'canRerun is still true after the refusal');
      } finally {
        setGoldenLoader(null);
      }
    },
  },
  {
    // 9: the Rovo pre-close action returns the verdict with quotes.
    n: 9,
    async run() {
      const s = await site();
      const issueKey = keyOf(s, 'H1');
      const callsBefore = s.f.kit.llm.calls.length;
      const raw = await screenRequest({ issueKey }, rovoCtx);
      const answer = parseJson(raw);
      assert(typeof answer.verdict === 'string' && answer.verdict.startsWith('Do not close'), `the verdict is ${JSON.stringify(answer.verdict)} (${raw.slice(0, 200)})`);
      assert(answer.flagged === true && answer.safeToClose === false, 'H1 is not flagged and unsafe to close');
      const quotes = answer.quotes as { text: string }[];
      assert(Array.isArray(quotes) && quotes.length > 0, 'the answer has no quotes');
      const view = await caseView(s, 'H1');
      for (const q of quotes) assert(view.segments.some((x) => x.text.includes(q.text)), `the quote ${JSON.stringify(q.text)} is not in the request`);
      assert(s.f.kit.llm.calls.length === callsBefore, 'a case with an unchanged thread made a model call');
    },
  },
  {
    // 10: the limits line is in every Rovo answer.
    n: 10,
    async run() {
      const s = await site();
      const issueKey = keyOf(s, 'H1');
      const answers: Record<string, string> = {
        'screen-request': await screenRequest({ issueKey }, rovoCtx),
        'get-case-evidence': await getCaseEvidence({ issueKey }, rovoCtx),
        'screen-request, no such request': await screenRequest({ issueKey: 'CF-9999' }, rovoCtx),
        'get-case-evidence, no such request': await getCaseEvidence({ issueKey: 'CF-9999' }, rovoCtx),
      };
      for (const [name, text] of Object.entries(answers)) {
        const answer = parseJson(text);
        assert(answer.mustSay === LIMITS, `${name} does not carry the limits line as mustSay`);
        assert(answer.mustSayRule === MUST_SAY_RULE, `${name} does not tell the agent to repeat mustSay`);
        assert(Object.keys(answer).at(-1) === 'mustSayRule', `${name} does not end with the mustSay fields`);
      }
      // The two answers about a real request must be real answers, not the no-access line.
      for (const name of ['screen-request', 'get-case-evidence']) {
        assert(!('message' in parseJson(answers[name]!)), `${name} answered with a plain message for H1`);
      }
    },
  },
  {
    // 11: AI off and daily cap reached show the themed state, never a raw error.
    n: 11,
    async run() {
      const raw = /ai_off|cap_reached|provider_error|invalid_output|\bError\b|undefined|stack|at .*\.ts/;
      for (const reason of ['ai_off', 'cap_reached'] as const) {
        const f = await freshWorld();
        installFailingModel(f, reason);
        const issue = f.jira.addIssue({ key: 'CF-1', summary: 'Hives after gummies', description: PORTAL_TEXT, created: NOW });
        const started = await panelHandlers.checkNow({ issueKey: issue.key }, ctx);
        await f.kit.drain();
        const job = await f.kit.api.getJob(started.jobId);
        assert(job.status === 'done', `${reason}: the check job ended as ${job.status}`);
        const view = await panelHandlers.getPanel({ issueKey: issue.key }, ctx);
        assert(view.state === 'limit', `${reason}: the panel state is ${view.state}`);
        assert(!view.body && !raw.test(JSON.stringify(view)), `${reason}: the panel view shows a case or a raw error`);
        assert(!(await getCase(issue.key)), `${reason}: a case was written without a model answer`);

        const rovo = parseJson(await screenRequest({ issueKey: issue.key }, rovoCtx));
        assert(rovo.safeToClose === false && String(rovo.verdict).startsWith('Do not close'), `${reason}: the Rovo answer says it is safe to close`);
        assert(String(rovo.reason).includes('Treat it as not safe to close.'), `${reason}: the Rovo reason is ${JSON.stringify(rovo.reason)}`);
        assert(!raw.test(JSON.stringify(rovo)), `${reason}: the Rovo answer shows a raw error`);

        if (reason === 'cap_reached') {
          setGoldenLoader(async () => smallGolden());
          try {
            const run = await homeHandlers.rerunEval(undefined, ctx);
            assert('jobId' in run, `${reason}: the quality run was refused`);
            await f.kit.drain();
            const q = await homeHandlers.getQuality(undefined, ctx);
            assert(q.site?.status === 'stopped-daily-limit', `${reason}: the site row is ${q.site?.status}`);
            assert(!raw.test(JSON.stringify(q.site)), `${reason}: the quality row shows a raw error`);
          } finally {
            setGoldenLoader(null);
          }
        }
      }
    },
  },
];

// ---------------------------------------------------------------- main

async function main(): Promise<void> {
  if (fixture.promptHash !== PROMPT_HASH) {
    console.log(`smoke: FAIL the prompts changed (fixture ${fixture.promptHash}, now ${PROMPT_HASH}).`);
    console.log('Review the answers in test/fixtures/smoke-llm.json against the new prompts, then set promptHash to the new value.');
    process.exit(1);
  }
  const lines = new Map<number, string>();
  let ok = 0;
  for (const n of RUN_ORDER) {
    const c = checks.find((x) => x.n === n)!;
    try {
      await c.run();
      lines.set(n, `check ${n}: ok`);
      ok++;
    } catch (err) {
      lines.set(n, `check ${n}: FAIL ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  for (const n of [...lines.keys()].sort((a, b) => a - b)) console.log(lines.get(n));
  if (llmMisses.length > 0) {
    ok = Math.min(ok, TOTAL_CHECKS - 1);
    console.log('smoke: FAIL the fake model had no answer for:');
    for (const m of llmMisses) console.log(`  ${m}`);
    console.log('Update test/fixtures/smoke-llm.json (and promptHash) so every prompt and ticket has an answer.');
  }
  console.log(`smoke: ${ok}/${TOTAL_CHECKS} checks ok`);
  process.exit(ok === TOTAL_CHECKS ? 0 : 1);
}

main().catch((err) => {
  console.log(`smoke: FAIL ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});

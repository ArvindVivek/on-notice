/**
 * Resolvers for the global page (HomeApi, src/domain/api.ts): Cases, Sweep, Check quality
 * and Settings. No AI here. The only things that start AI work are the jobs these
 * resolvers enqueue: a sweep (screens requests) and `rerunEval` (the on-site quality run).
 *
 * Access: every handler that returns issue data filters it to the requests the person
 * can browse (`visibleIssueKeys`, run as the user), and fails closed. Settings, sample
 * data and the quality re-run need a Jira admin or a project admin (`canAdministerOnNotice`);
 * a sweep needs browse access to the configured project.
 */
import reference from '../../eval/reference-result.json';
import { recordToRow } from '../../eval/score';
import { BRAND } from '../brand';
import { SAMPLE_SEED_TAG } from '../config';
import type { EvalRow, HomeApi, QualityView, Settings } from '../domain/api';
import type { CaseRecord } from '../domain/types';
import { EVAL_SET_ID, enqueueEval } from '../jobs/evalJob';
import { enqueueSeed } from '../jobs/seedJob';
import type { ScreenJobState } from '../jobs/screenJob';
import { enqueueSweep, getSweepRun, sweepKey, sweepMarksKey, type SweepMark, type SweepRun } from '../jobs/sweepJob';
import { canAdministerOnNotice, canBrowseProject, visibleIssueKeys } from '../jira/access';
import { siteId } from '../platform/context';
import { jiraOk } from '../platform/jira';
import { canRerun, getJob, kitUserError } from '../platform/kit';
import { buildResolver, type ResolverDefinitions, type ResolverHandler } from '../platform/resolver';
import { kvs } from '../platform/kvs';
import { nowIso } from '../platform/time';
import { removeSampleRequests } from '../seed/seeder';
import { deleteBySeedTag, listCases, type CaseFilter } from '../store/cases';
import { countSeededRequests } from '../store/seedIndex';
import { latestEvalRuns } from '../store/evalRuns';
import { getSettings, saveSettings } from '../store/settings';
import { toCaseRows, type ResolverCtx } from './caseRow';
import { kitResolverOptions } from './kitAccess';

export type { ResolverCtx } from './caseRow';

/** KVS: the newest sweep, `{ jobId, startedAt }`, for the "running" and "hourly-limit" refusals. */
const LAST_SWEEP_KEY = 'dz:lastSweep';
/** KVS: the newest on-site eval run, `{ jobId, startedAt }`, so the page can follow it after a reload. */
const EVAL_RERUN_KEY = 'dz:evalRerun';
/**
 * Kit job rows read at once while counting a sweep's finished checks. Each read is one SQL
 * query. 20 keeps the largest sweep (200 requests) to about ten rounds per page poll and
 * leaves most of Forge SQL's per-second allowance to the checks themselves.
 */
const JOB_READS_AT_ONCE = 20;

interface JobRef {
  jobId: string;
  startedAt: string;
}

/** The shape of eval/reference-result.json (the same as `ReferenceFile` in scripts/eval-local.ts). */
interface ReferenceResult {
  reference: EvalRow;
  baseline: EvalRow;
  careful: EvalRow;
  traps: QualityView['traps'];
  labelsHash: string;
  promptHash: string;
}

const REFERENCE = reference as unknown as ReferenceResult;

/**
 * The scorer and the bundled reference live in eval/, which is frozen, and still label the
 * app's own rows with the product's first name ("Day Zero"). A row leaves this resolver
 * under the current name.
 */
const branded = (row: EvalRow): EvalRow => ({ ...row, label: BRAND.name });

const MODES: readonly Settings['mode'][] = ['us-consumer', 'eu-medicine'];
const PRODUCT_TYPES: readonly Settings['productType'][] = ['supplement', 'otc-drug', 'cosmetic', 'medicine'];
const SAMPLE_DATES: readonly Settings['sampleDates'][] = ['shifted', 'real'];
const FILTERS: readonly CaseFilter[] = ['open', 'confirmed', 'not-a-case', 'all'];

export const ADMIN_ONLY_MESSAGE = 'Only a Jira admin can change On Notice settings.';
export const RERUN_ADMIN_ONLY_MESSAGE = 'Only a Jira admin can run the quality check on this site.';
export const SWEEP_NO_ACCESS_MESSAGE = 'You need access to the service project in Settings to run a sweep.';
export const VISIBILITY_FAILED_MESSAGE = 'On Notice could not check which requests you can see. Try again.';

/**
 * The person's visible subset of `keys`. Fails closed: if Jira cannot answer, nothing is
 * returned and the page shows its themed error state; the cause goes to the console.
 */
async function visibleOrFail(keys: readonly string[]): Promise<Set<string>> {
  if (keys.length === 0) return new Set();
  try {
    return await visibleIssueKeys(keys);
  } catch (err) {
    console.error('on-notice: could not check request visibility', err instanceof Error ? err.message : String(err));
    throw kitUserError(VISIBILITY_FAILED_MESSAGE);
  }
}

/** The configured project, plus `nextProjectKey` when Settings switch to another one. */
async function adminProjectKeys(nextProjectKey?: string | null): Promise<string[]> {
  const { projectKey } = await getSettings();
  // With no project configured yet, only a Jira admin may pick one.
  if (!projectKey) return [];
  return nextProjectKey && nextProjectKey !== projectKey ? [projectKey, nextProjectKey] : [projectKey];
}

async function requireAdmin(nextProjectKey?: string | null, message = ADMIN_ONLY_MESSAGE): Promise<void> {
  if (!(await canAdministerOnNotice(await adminProjectKeys(nextProjectKey)))) throw kitUserError(message);
}

async function isActive(ref: JobRef | undefined): Promise<boolean> {
  if (!ref) return false;
  const job = await getJob(ref.jobId);
  return job.status === 'queued' || job.status === 'running';
}

/** How far the check of one request got: its screen job, then the extract that screen started. */
async function checkMark(screenJobId: string | undefined): Promise<SweepMark> {
  // A run that holds no job for this request has nothing to wait for.
  if (!screenJobId) return 'c';
  const screen = await getJob(screenJobId);
  if (screen.status === 'failed') return 'f';
  if (screen.status !== 'done') return '.';
  const state = screen.state as Partial<ScreenJobState> | undefined;
  if (state?.outcome === 'not-checked') return 'w';
  if (!state?.extractJobId) return 'c';
  const extract = await getJob(state.extractJobId);
  // A failed extract still counts: the flagged case is in the list for a person to open.
  return extract.status === 'queued' || extract.status === 'running' ? '.' : 'c';
}

/**
 * One mark per request of the run, in the run's order. Asks the kit only about checks that
 * are still open and that the caller can browse, then saves what finished for the next read.
 */
async function sweepMarks(jobId: string, run: SweepRun, visible: ReadonlySet<string>): Promise<SweepMark[]> {
  const stored = await kvs().get<string>(sweepMarksKey(jobId));
  const saved = typeof stored === 'string' ? stored : '';
  const marks = run.issueKeys.map((_, i) => (saved[i] ?? '.') as SweepMark);
  const open = run.issueKeys.flatMap((key, i) => (marks[i] === '.' && visible.has(key) ? [i] : []));
  for (let at = 0; at < open.length; at += JOB_READS_AT_ONCE) {
    await Promise.all(
      open.slice(at, at + JOB_READS_AT_ONCE).map(async (i) => {
        marks[i] = await checkMark(run.screenJobIds[i]);
      }),
    );
  }
  const next = marks.join('');
  if (next !== saved) {
    try {
      await kvs().set(sweepMarksKey(jobId), next);
    } catch (err) {
      // Only a shortcut for the next read; this read is already right without it.
      console.error('on-notice: could not save sweep progress', err instanceof Error ? err.message : String(err));
    }
  }
  return marks;
}

/**
 * The quote shown under the earliest case, taken from the message that started its clock: what
 * happened (the reaction) when that message says it, else the detail that arrived with it. So a
 * request with everything in one message shows "got dizzy and fell", not "I'm 67". A case with
 * no quote in that message shows its first quote.
 */
function earliestQuote(c: CaseRecord): string {
  const { details, dayZero } = c.body;
  const quoted = Object.values(details).filter((d) => d.quote);
  const atDayZero = quoted.filter((d) => d.segmentId === dayZero?.segmentId);
  const reaction = atDayZero.find((d) => d === details.reaction);
  const first = [...quoted].sort((a, b) => Date.parse(a.foundAt ?? '') - Date.parse(b.foundAt ?? ''))[0];
  return (reaction ?? atDayZero[0] ?? first)?.quote ?? '';
}

function parseSettings(p: Settings): Settings {
  if (!p || typeof p !== 'object') throw kitUserError('Those settings could not be read.');
  if (!MODES.includes(p.mode)) throw kitUserError('Choose a mode from the list.');
  if (!PRODUCT_TYPES.includes(p.productType)) throw kitUserError('Choose a product type from the list.');
  if (!SAMPLE_DATES.includes(p.sampleDates)) throw kitUserError('Choose how sample dates work from the list.');
  if (typeof p.timeZone !== 'string' || p.timeZone.trim() === '') throw kitUserError('Choose a time zone.');
  if (!Array.isArray(p.products)) throw kitUserError('Those products could not be read.');
  const projectKey = typeof p.projectKey === 'string' && p.projectKey.trim() !== '' ? p.projectKey.trim() : null;
  return {
    projectKey,
    mode: p.mode,
    productType: p.productType,
    timeZone: p.timeZone.trim(),
    products: p.products.map((x) => ({
      name: String(x?.name ?? '').trim(),
      nicknames: (Array.isArray(x?.nicknames) ? x.nicknames : []).map((n) => String(n).trim()).filter((n) => n !== ''),
    })),
    sampleDates: p.sampleDates,
  };
}

// ---------------------------------------------------------------- handlers

export const homeHandlers: { [K in keyof HomeApi]: (p: Parameters<HomeApi[K]>[0], ctx: ResolverCtx) => ReturnType<HomeApi[K]> } = {
  async listCases(p) {
    const filter = FILTERS.find((f) => f === p?.filter) ?? 'open';
    const all = await listCases(filter);
    const visible = await visibleOrFail(all.map((c) => c.issueKey));
    return toCaseRows(all.filter((c) => visible.has(c.issueKey)));
  },

  async startSweep(_p, ctx) {
    const { projectKey } = await getSettings();
    if (!projectKey) return { refused: 'no-project' };
    // Open to anyone who can browse the project (the core triage flow; the kit caps its cost).
    if (!(await canBrowseProject(projectKey))) throw kitUserError(SWEEP_NO_ACCESS_MESSAGE);
    const last = await kvs().get<JobRef>(LAST_SWEEP_KEY);
    if (await isActive(last)) return { refused: 'running' };
    // One sweep per site per UTC hour: the same rule as the job's idempotency key.
    const now = nowIso();
    if (last && sweepKey(siteId(), last.startedAt) === sweepKey(siteId(), now)) return { refused: 'hourly-limit' };
    const { jobId } = await enqueueSweep(ctx.accountId || null);
    await kvs().set(LAST_SWEEP_KEY, { jobId, startedAt: now } satisfies JobRef);
    return { jobId };
  },

  // No app `getJob`: pages poll `kit.getJob`, which shows a job's state and messages only to
  // its owner (or an admin, for eval and seed runs; see kitAccess.ts).

  async sweepResult(p) {
    const run = typeof p?.jobId === 'string' ? await getSweepRun(p.jobId) : null;
    if (!run) return { total: 0, checked: 0, pending: 0, waiting: 0, failed: 0, cases: [] };
    // Filter first: the counts, the rows, the earliest entry and its quote cover only
    // requests this person can browse.
    const keys = await visibleOrFail(run.issueKeys);
    // The marks come before the case list, so once nothing is pending the list is complete.
    const marks = (await sweepMarks(p.jobId, run, keys)).filter((_, i) => keys.has(run.issueKeys[i]!));
    const count = (mark: SweepMark) => marks.filter((m) => m === mark).length;
    const pending = count('.');
    const found = (await listCases('all')).filter((c) => keys.has(c.issueKey));
    const cases = await toCaseRows(found);
    const started = found.filter((c) => c.dayZeroAt !== null).sort((a, b) => Date.parse(a.dayZeroAt!) - Date.parse(b.dayZeroAt!))[0];
    return {
      total: marks.length,
      checked: marks.length - pending,
      pending,
      waiting: count('w'),
      failed: count('f'),
      cases,
      ...(started?.dayZeroAt ? { earliest: { issueKey: started.issueKey, dayZero: started.dayZeroAt, quote: earliestQuote(started) } } : {}),
    };
  },

  async getQuality() {
    const runs = await latestEvalRuns();
    const site = runs.dayzero ? branded(recordToRow(runs.dayzero)) : null;
    const siteBaseline = runs.baseline ? recordToRow(runs.baseline) : null;
    // The site's plain-prompt run replaces the reference one only when it is newer.
    const baseline = siteBaseline && Date.parse(siteBaseline.ranAt) > Date.parse(REFERENCE.baseline.ranAt) ? siteBaseline : REFERENCE.baseline;
    const eval_ = await kvs().get<JobRef>(EVAL_RERUN_KEY);
    return {
      reference: branded(REFERENCE.reference),
      site,
      baseline,
      careful: REFERENCE.careful,
      traps: REFERENCE.traps,
      labelsHash: REFERENCE.labelsHash,
      promptHash: REFERENCE.promptHash,
      canRerun: await canRerun(EVAL_SET_ID),
      isAdmin: await canAdministerOnNotice(await adminProjectKeys()),
      ...(eval_ && (await isActive(eval_)) ? { jobId: eval_.jobId } : {}),
    };
  },

  async rerunEval(_p, ctx) {
    // Admin only: one on-site run uses about 220,000 of the 400,000 daily tokens.
    await requireAdmin(undefined, RERUN_ADMIN_ONLY_MESSAGE);
    const { projectKey } = await getSettings();
    if (!projectKey) return { refused: 'no-project' };
    if (!(await canRerun(EVAL_SET_ID))) return { refused: 'already-today' };
    const { jobId } = await enqueueEval(ctx.accountId || null);
    await kvs().set(EVAL_RERUN_KEY, { jobId, startedAt: nowIso() } satisfies JobRef);
    return { jobId };
  },

  async getSettings() {
    const settings = await getSettings();
    return {
      ...settings,
      sampleCount: await countSeededRequests(SAMPLE_SEED_TAG),
      canEdit: await canAdministerOnNotice(settings.projectKey ? [settings.projectKey] : []),
    };
  },

  async saveSettings(p) {
    // The admin check comes first, so a person who may not save learns nothing from validation.
    await requireAdmin(typeof p?.projectKey === 'string' ? p.projectKey.trim() : null);
    const clean = parseSettings(p);
    try {
      return await saveSettings(clean);
    } catch (err) {
      // The store's messages are already plain ("Every product needs a name.").
      throw kitUserError(err instanceof Error ? err.message : 'Those settings could not be saved.');
    }
  },

  async listProjects() {
    const out: { key: string; name: string }[] = [];
    // Service projects only; a few pages of 100 cover any site this app is built for.
    for (let startAt = 0, page = 0; page < 5; page++) {
      const res = (await jiraOk({
        as: 'app',
        method: 'GET',
        path: `/rest/api/3/project/search?typeKey=service_desk&orderBy=name&maxResults=100&startAt=${startAt}`,
      })) as { values?: { key?: string; name?: string }[]; isLast?: boolean } | null;
      const values = res?.values ?? [];
      for (const v of values) if (v.key) out.push({ key: v.key, name: v.name ?? v.key });
      if (res?.isLast !== false || values.length === 0) break;
      startAt += values.length;
    }
    return out;
  },

  async addSampleData(_p, ctx) {
    await requireAdmin();
    const { projectKey, sampleDates } = await getSettings();
    if (!projectKey) throw kitUserError('Choose a project in Settings before adding sample data.');
    return enqueueSeed({ demoTimeline: sampleDates === 'shifted' }, ctx.accountId || null);
  },

  async removeSampleData() {
    await requireAdmin();
    const { removed } = await removeSampleRequests();
    const cases = await deleteBySeedTag(SAMPLE_SEED_TAG);
    return { removed, cases };
  },
};

// ---------------------------------------------------------------- Forge wiring

/** One resolver function per HomeApi method; the function key is the method name. */
export function createHomeResolver(): ResolverDefinitions {
  return buildResolver(homeHandlers as unknown as Record<string, ResolverHandler>, kitResolverOptions);
}

/**
 * The local harness for the global page: the real App, against made-up resolver answers, with
 * `@forge/bridge` swapped for the panel's bridge mock (static/home/vite.dev.config.ts).
 * static/home/scripts/screens.mjs builds it for production and captures it, so a fault that
 * only shows in a production bundle (an Atlaskit icon arriving as `{ default: Icon }`) cannot
 * hide behind the dev server. The address picks what to show:
 *   ?scene=sweep-result   a name from SCENES below (default: cases)
 *   &theme=dark           light (default) or dark
 * The requests are the ones the panel harness shows (static/panel/src/dev/fixtures.ts), so the
 * list and the panel tell one story. Nothing here is deployed: the production build starts
 * from index.html and never imports src/dev.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@atlaskit/css-reset';
import reference from '../../../../eval/reference-result.json';
import { productShown } from '../../../../src/ai/aliases';
import { SAMPLE_PRODUCTS } from '../../../../src/config';
import type { CaseRow, EvalRow, HomeApi, PanelView, QualityView } from '../../../../src/domain/api';
import type { JobStatus } from '../../../../src/kit/types';
import { configureBridge } from '../../../panel/src/dev/bridgeMock';
import { FAKE_LIMITS } from '../../../panel/src/dev/fakeApi';
import { H1, H2, H3, LATE } from '../../../panel/src/dev/fixtures';
import { App, TAB_STORAGE_KEY } from '../App';
import type { TabId } from '../nav';

type SweepAnswer = Awaited<ReturnType<HomeApi['sweepResult']>>;
type SettingsAnswer = Awaited<ReturnType<HomeApi['getSettings']>>;

// ---------------------------------------------------------------- made-up answers

/** The sample site's own product list, so the lists here name products the way a seeded site does. */
const PRODUCTS = SAMPLE_PRODUCTS.map((p) => ({ name: p.name, nicknames: [...p.nicknames] }));

/** The resolver's own step (`toCaseRow`): the customer's words become the product's name from Settings. */
function named(row: CaseRow): CaseRow {
  return { ...row, ...productShown(row.product, PRODUCTS) };
}

function rowOf(view: PanelView): CaseRow {
  if (!view.caseRow) throw new Error('The home harness lists only requests that have a case.');
  return named(view.caseRow);
}

/** In the order a store would return them, not the order the page shows them. */
const OPEN_ROWS: CaseRow[] = [rowOf(H2), rowOf(H3), rowOf(H1), rowOf(LATE)];

/** Decided requests exist only here: the panel harness has no request for them. */
const CONFIRMED_ROW: CaseRow = {
  issueKey: 'SUP-131',
  summary: 'Stomach cramps since the new bottle',
  product: 'Restwell Sleep Gummies',
  status: 'confirmed',
  dayZero: '2026-11-30T15:22:00.000Z',
  due: '2026-12-21',
  dueIfSerious: '2026-12-21',
  daysLeft: { n: 2, unit: 'business', pastDue: false },
  daysInReview: 0,
  demoTimeline: false,
};

/** Its product is on no list, so the "All" list shows how a phrase with no match reads. */
const CLOSED_ROW: CaseRow = named({
  issueKey: 'SUP-127',
  summary: 'Same rash question as last week',
  product: 'the face cream',
  status: 'not-a-case',
  dayZero: null,
  due: null,
  dueIfSerious: null,
  daysLeft: null,
  daysInReview: 0,
  demoTimeline: false,
});

const CASES: Record<Parameters<HomeApi['listCases']>[0]['filter'], CaseRow[]> = {
  open: OPEN_ROWS,
  confirmed: [CONFIRMED_ROW],
  'not-a-case': [CLOSED_ROW],
  all: [...OPEN_ROWS, CONFIRMED_ROW, CLOSED_ROW],
};

/**
 * The same rule as the resolver's `earliestQuote`: from the message that started the clock,
 * what happened when that message says it, else the detail that arrived with it.
 */
function earliestOf(views: PanelView[]): SweepAnswer['earliest'] {
  const at = (v: PanelView): number => Date.parse(v.body?.dayZero?.at ?? '');
  const started = views.filter((v) => v.body?.dayZero).sort((a, b) => at(a) - at(b))[0];
  if (!started?.body?.dayZero) return undefined;
  const { dayZero, details } = started.body;
  const there = Object.values(details).filter((d) => d.quote && d.segmentId === dayZero.segmentId);
  const quote = (there.find((d) => d === details.reaction) ?? there[0])?.quote ?? '';
  return { issueKey: rowOf(started).issueKey, dayZero: dayZero.at, quote };
}

function sweepAnswer(over: Partial<SweepAnswer> = {}): SweepAnswer {
  return { total: 40, checked: 40, pending: 0, waiting: 0, failed: 0, cases: OPEN_ROWS, earliest: earliestOf([H1, H2, H3, LATE]), ...over };
}

const SETTINGS: SettingsAnswer = {
  projectKey: 'SUP',
  mode: 'us-consumer',
  productType: 'supplement',
  timeZone: 'America/New_York',
  products: PRODUCTS,
  sampleDates: 'shifted',
  sampleCount: 40,
  canEdit: true,
};

const ref = reference as unknown as Omit<QualityView, 'site' | 'canRerun' | 'isAdmin'>;

const QUALITY: QualityView = {
  reference: { ...ref.reference, label: 'On Notice' },
  site: null,
  baseline: ref.baseline,
  careful: ref.careful,
  traps: ref.traps,
  labelsHash: ref.labelsHash,
  promptHash: ref.promptHash,
  canRerun: true,
  isAdmin: true,
};

/** A finished run on this site: the reference numbers with a later date, as a second run of the same set gives. */
const SITE_ROW: EvalRow = { ...ref.reference, label: 'On Notice', ranAt: '2026-12-16T15:40:00.000Z', status: 'done' };

// ---------------------------------------------------------------- scenes

/** `never` leaves the call unanswered (the skeleton stays), `fail` rejects it (the themed error). */
type Answer<K extends keyof HomeApi> = (payload: Parameters<HomeApi[K]>[0], call: number) => Awaited<ReturnType<HomeApi[K]>> | 'never' | 'fail';

interface Scene {
  tab: TabId;
  answers?: { [K in keyof HomeApi]?: Answer<K> };
  /** What `kit.getJob` says for any job. Default: done. */
  job?: JobStatus;
  /** What `kit.limits` says. Default: AI on, a little used. */
  limits?: typeof FAKE_LIMITS;
}

const DONE: JobStatus = { status: 'done', step: 2, total: 2, message: 'Done' };

const SCENES: Record<string, Scene> = {
  // Cases
  cases: { tab: 'cases' },
  'cases-empty': { tab: 'cases', answers: { listCases: () => [] } },
  'cases-loading': { tab: 'cases', answers: { listCases: () => 'never' } },
  'cases-error': { tab: 'cases', answers: { listCases: () => 'fail' } },

  // Sweep. screens.mjs clicks the button for every scene that needs a run.
  sweep: { tab: 'sweep' },
  'sweep-loading': { tab: 'sweep', answers: { getSettings: () => 'never' } },
  'sweep-error': { tab: 'sweep', answers: { getSettings: () => 'fail' } },
  'sweep-no-project': { tab: 'sweep', answers: { getSettings: () => ({ ...SETTINGS, projectKey: null }), startSweep: () => ({ refused: 'no-project' }) } },
  'sweep-refused': { tab: 'sweep', answers: { startSweep: () => ({ refused: 'hourly-limit' }) } },
  'sweep-queueing': { tab: 'sweep', job: { status: 'running', step: 2, total: 2, message: 'Starting the checks: 20 of 40 requests' } },
  'sweep-starting': { tab: 'sweep', answers: { sweepResult: () => 'never' } },
  'sweep-checking': {
    tab: 'sweep',
    answers: { sweepResult: () => sweepAnswer({ checked: 23, pending: 17, cases: [rowOf(LATE), rowOf(H1)], earliest: earliestOf([LATE, H1]) }) },
  },
  'sweep-result': { tab: 'sweep' },
  'sweep-nothing': { tab: 'sweep', answers: { sweepResult: () => sweepAnswer({ cases: [], earliest: undefined }) } },
  'sweep-waiting': {
    tab: 'sweep',
    answers: { sweepResult: () => sweepAnswer({ waiting: 3, failed: 1, cases: [rowOf(LATE), rowOf(H1)], earliest: earliestOf([LATE, H1]) }) },
  },
  // The first read answers, then the resolver stops answering: the page keeps what it has and says so.
  'sweep-stalled': {
    tab: 'sweep',
    answers: {
      sweepResult: (_p, call) => (call === 1 ? sweepAnswer({ checked: 23, pending: 17, cases: [rowOf(LATE), rowOf(H1)], earliest: earliestOf([LATE, H1]) }) : 'fail'),
    },
  },
  'sweep-unread': { tab: 'sweep', answers: { sweepResult: () => 'fail' } },
  'sweep-failed': { tab: 'sweep', job: { status: 'failed', step: 1, total: 2, message: 'This task did not finish.' } },

  // Check quality
  quality: { tab: 'quality' },
  'quality-loading': { tab: 'quality', answers: { getQuality: () => 'never' } },
  'quality-error': { tab: 'quality', answers: { getQuality: () => 'fail' } },
  'quality-site': { tab: 'quality', answers: { getQuality: () => ({ ...QUALITY, site: SITE_ROW, canRerun: false }) } },
  'quality-viewer': { tab: 'quality', answers: { getQuality: () => ({ ...QUALITY, isAdmin: false }) } },
  'quality-running': { tab: 'quality', job: { status: 'running', step: 37, total: 100, message: 'Checking ticket 37 of 100' } },

  // Settings
  settings: { tab: 'settings' },
  'settings-loading': { tab: 'settings', answers: { getSettings: () => 'never' } },
  'settings-error': { tab: 'settings', answers: { getSettings: () => 'fail' } },
  'settings-new': { tab: 'settings', answers: { getSettings: () => ({ ...SETTINGS, projectKey: null, products: [], sampleCount: 0 }) } },
  'settings-read-only': {
    tab: 'settings',
    answers: { getSettings: () => ({ ...SETTINGS, canEdit: false }) },
    limits: { ...FAKE_LIMITS, aiOn: false },
  },
};

const params = new URLSearchParams(window.location.search);
const colorMode = params.get('theme') === 'dark' ? 'dark' : 'light';
const sceneName = params.get('scene') ?? 'cases';
const scene = SCENES[sceneName];
if (!scene) throw new Error(`The home harness has no scene named ${sceneName}. It has: ${Object.keys(SCENES).join(', ')}`);

try {
  window.localStorage.clear();
  window.localStorage.setItem(TAB_STORAGE_KEY, scene.tab);
} catch {
  // Storage blocked: the page opens on its first tab.
}

const defaults: { [K in keyof HomeApi]: Answer<K> } = {
  listCases: (p) => CASES[p.filter],
  startSweep: () => ({ jobId: 'sweep-1' }),
  sweepResult: () => sweepAnswer(),
  getQuality: () => QUALITY,
  rerunEval: () => ({ jobId: 'eval-1' }),
  getSettings: () => SETTINGS,
  saveSettings: (p) => p,
  listProjects: () => [
    { key: 'SUP', name: 'Customer Support' },
    { key: 'RET', name: 'Returns and Refunds' },
  ],
  addSampleData: () => ({ jobId: 'seed-1' }),
  removeSampleData: () => ({ removed: 40, cases: 6 }),
};

let aiOn = (scene.limits ?? FAKE_LIMITS).aiOn;
const calls = new Map<string, number>();

configureBridge({
  invoke: async (functionKey, payload) => {
    if (functionKey === 'kit.limits') return { ...(scene.limits ?? FAKE_LIMITS), aiOn };
    if (functionKey === 'kit.getJob') return scene.job ?? DONE;
    if (functionKey === 'kit.setAiEnabled') {
      aiOn = payload?.enabled === true;
      return { ok: true, aiOn };
    }
    const answers = { ...defaults, ...scene.answers } as Record<string, ((payload: unknown, call: number) => unknown) | undefined>;
    const answer = answers[functionKey];
    if (!answer) throw new Error(`The home harness has no answer for ${functionKey}`);
    const call = (calls.get(functionKey) ?? 0) + 1;
    calls.set(functionKey, call);
    const value = answer(payload, call);
    if (value === 'never') return new Promise(() => undefined);
    if (value === 'fail') throw new Error(`The home harness failed ${functionKey} on purpose (scene ${sceneName})`);
    return value;
  },
  issueKey: '',
  accountId: 'me',
  timeZone: 'America/New_York',
  colorMode,
  people: {},
});

const root = document.getElementById('harness');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

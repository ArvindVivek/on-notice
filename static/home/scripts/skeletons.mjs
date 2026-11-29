// Measures each tab's loading skeleton against the loaded page, part by part, at a laptop and
// a phone width, on the production build of the harness. A part that starts somewhere else, or
// is another size, once the data lands is a jump the person sees; this finds it in pixels.
// Run: node static/home/scripts/skeletons.mjs                  (every tab, 1280 and 390 px)
//      node static/home/scripts/skeletons.mjs --only=settings  (tabs whose name contains "settings")
//      node static/home/scripts/skeletons.mjs --all            (prints every part, not only those that differ)
// Exits 1 if any part differs by more than 1 px, is missing on one side, or a page logs an error.
import { withHarness } from '../../panel/scripts/lib.mjs';
import { SCENES, openScene } from './lib.mjs';

/** The page's own maximum width, and a phone. */
const WIDTHS = [1280, 390];
/** A browser lays text out on half pixels; a person cannot see a move this small. */
const TOLERANCE = 1;

/**
 * The Cases tab before its own code has arrived: App shows CasesSkeleton in its place. The
 * harness loads the code at once, so this holds that one file back for as long as the page is open.
 */
const CASES_CODE_HELD = {
  name: 'cases-code-held',
  scene: 'cases',
  loading: true,
  prepare: (page) => page.route(/\/Cases-[^/]+\.js$/, () => undefined),
  steps: [
    async (page) => {
      // The page's own title is a heading; the skeleton has none. Without this, a build that names the file otherwise would pass by measuring the wrong thing.
      if ((await page.locator('[data-page] h2').count()) > 0) throw new Error('the Cases code arrived, so this is not the skeleton App shows before it');
    },
  ],
};

/**
 * loading and loaded: scenes in lib.mjs (a name, or a scene of this file's own). parts:
 * selectors that must find the same number of elements in both, each in the same place and
 * the same size. topOnly: parts whose height is the data's to decide (how many rows came
 * back), so only where they start is compared. endVaries: the page ends where such a part
 * ends, so its end is not compared.
 */
const TABS = [
  {
    name: 'cases, before its code arrives',
    loading: CASES_CODE_HELD,
    loaded: 'cases-loading',
    parts: ['.dz-page-head', '.dz-page-head > *', '.dz-page-head > div > *', '.dz-summary', '.dz-stat', '.dz-table-wrap'],
  },
  {
    name: 'cases',
    loading: 'cases-loading',
    loaded: 'cases',
    parts: ['.dz-page-head', '.dz-page-head > *', '.dz-summary', '.dz-stat', '.dz-stat > *', '.dz-table-wrap'],
    topOnly: ['.dz-table-wrap'],
    endVaries: true,
  },
  {
    name: 'sweep',
    loading: 'sweep-loading',
    loaded: 'sweep',
    parts: ['.dz-page-head', '.dz-page-head > *', '.dz-page-head > div > *', '.dz-steps', '.dz-step', '.dz-step > *'],
  },
  {
    name: 'quality',
    loading: 'quality-loading',
    loaded: 'quality',
    parts: [
      '.dz-page-head',
      '.dz-page-head > div > *',
      '.dz-proof',
      '.dz-proof-head > *',
      '.dz-stat',
      '.dz-stat > *',
      '.dz-block',
      '.dz-block > *',
      '.dz-numbers th',
      '.dz-numbers td',
      '.dz-evidence',
      '.dz-evidence > *',
    ],
  },
  {
    name: 'settings',
    loading: 'settings-loading',
    loaded: 'settings',
    parts: ['.dz-settings > *', '.dz-form > *', '.dz-field > *', '.dz-switch > *', '.dz-sent > *', '.dz-save-row > *', '.dz-buttons > *', '.dz-toggle'],
  },
];

const END = 'the end of the page';

/** Runs in the page: where each part is, measured from the top left of the tab's page. */
function measure({ selectors, END }) {
  const page = globalThis.document.querySelector('[data-page]');
  const origin = page.getBoundingClientRect();
  const round = (n) => Math.round(n * 2) / 2;
  const out = [];
  for (const selector of selectors) {
    const found = [...page.querySelectorAll(selector)];
    out.push({ part: `${selector} (how many)`, count: found.length });
    found.forEach((el, i) => {
      const r = el.getBoundingClientRect();
      out.push({ part: `${selector} #${i + 1}`, selector, top: round(r.top - origin.top), left: round(r.left - origin.left), width: round(r.width), height: round(r.height) });
    });
  }
  out.push({ part: END, top: round(origin.height), left: 0, width: round(origin.width), height: 0 });
  return out;
}

const argv = process.argv.slice(2);
const only = argv.find((a) => a.startsWith('--only='))?.slice('--only='.length).split(',');
const showAll = argv.includes('--all');
const tabs = only ? TABS.filter((t) => only.some((w) => t.name.includes(w))) : TABS;
const sceneNamed = (name) => {
  if (typeof name !== 'string') return name;
  const scene = SCENES.find((s) => s.name === name);
  if (!scene) throw new Error(`lib.mjs has no scene named ${name}`);
  return scene;
};

/** One measured part in words, for a part only one side has. */
const where = (m) => ('count' in m ? `${m.count}` : `top ${m.top}, left ${m.left}, width ${m.width}, height ${m.height}`);

let failed = 0;

await withHarness(async ({ base, browser }) => {
  for (const tab of tabs) {
    for (const width of WIDTHS) {
      const sides = {};
      for (const side of ['loading', 'loaded']) {
        const { page, context, problems } = await openScene(browser, base, sceneNamed(tab[side]), 'light', width);
        try {
          sides[side] = (await page.evaluate(measure, { selectors: tab.parts, END })).filter((m) => !(tab.endVaries && m.part === END));
          if (problems.length > 0) {
            failed += 1;
            console.error(`${tab.name} ${width} ${side}: ${problems.join(' | ')}`);
          }
        } finally {
          await context.close();
        }
      }
      const lines = [];
      let off = 0;
      const loaded = new Map(sides.loaded.map((b) => [b.part, b]));
      for (const a of sides.loading) {
        const b = loaded.get(a.part);
        loaded.delete(a.part);
        if (!b) {
          off += 1;
          lines.push(`  DIFFERS  ${a.part}: the loaded page has no such part (${where(a)} loading)`);
          continue;
        }
        if ('count' in a) {
          const same = a.count === b.count;
          if (!same) off += 1;
          if (!same || showAll) lines.push(`  ${same ? 'same   ' : 'DIFFERS'}  ${a.part}: ${a.count} loading, ${b.count} loaded`);
          continue;
        }
        const keys = tab.topOnly?.includes(a.selector) ? ['top', 'left', 'width'] : ['top', 'left', 'width', 'height'];
        const moved = keys.filter((k) => Math.abs(a[k] - b[k]) > TOLERANCE);
        if (moved.length > 0) off += 1;
        if (moved.length > 0 || showAll) {
          const said = (moved.length > 0 ? moved : keys).map((k) => `${k} ${a[k]} loading, ${b[k]} loaded`).join('; ');
          lines.push(`  ${moved.length > 0 ? 'DIFFERS' : 'same   '}  ${a.part}: ${said}`);
        }
      }
      for (const b of loaded.values()) {
        off += 1;
        lines.push(`  DIFFERS  ${b.part}: the skeleton has no such part (${where(b)} loaded)`);
      }
      console.log(`${tab.name} at ${width} px: ${off === 0 ? 'the skeleton matches the page' : `${off} part(s) differ`}`);
      for (const line of lines) console.log(line);
      if (off > 0) failed += 1;
    }
  }
}, 'home');

if (failed > 0) {
  console.error(`${failed} check(s) found a skeleton that does not match its page.`);
  process.exit(1);
}

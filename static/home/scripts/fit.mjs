// Checks that each tab fits the width Jira really gives the global page. In a 1280 px browser
// window, Jira's sidebar and margins leave the app's iframe about 835 CSS px (measured live on
// cg26-build, 2026-12-04); a table wider than that is clipped at the right edge.
// Run: node static/home/scripts/fit.mjs
// Exits 1 if any element in a tab is wider than its scrolling box at that width.
import { withHarness } from '../../panel/scripts/lib.mjs';
import { SCENES, openScene } from './lib.mjs';

/** The iframe width at a 1280 px window with Jira's sidebar open (see the header). */
const JIRA_FRAME_WIDTH = 835;
const TABS = ['cases', 'sweep', 'quality', 'settings'];

let failed = false;
await withHarness(async ({ base, browser }) => {
  for (const name of TABS) {
    const scene = SCENES.find((s) => s.name === name);
    const { page, context } = await openScene(browser, base, scene, 'light', JIRA_FRAME_WIDTH);
    const over = await page.evaluate(() => {
      const out = [];
      const { document } = globalThis;
      const doc = document.scrollingElement;
      if (doc.scrollWidth > doc.clientWidth + 1) out.push(`page ${doc.scrollWidth} > ${doc.clientWidth}`);
      for (const el of document.querySelectorAll('.dz-table-wrap')) {
        if (el.scrollWidth > el.clientWidth + 1) out.push(`${el.querySelector('table')?.dataset.testid ?? 'table'} ${el.scrollWidth} > ${el.clientWidth}`);
      }
      return out;
    });
    await context.close();
    if (over.length) failed = true;
    console.log(`${name} at ${JIRA_FRAME_WIDTH} px: ${over.length ? `too wide: ${over.join('; ')}` : 'fits'}`);
  }
}, 'home');
process.exit(failed ? 1 : 0);

// Measures text contrast on the rendered global page: every scene in lib.mjs, always in both
// light and dark (a scene captured in one theme is still read in both). The measure is the
// panel's (static/panel/scripts/measure.mjs): for each piece of visible text, the computed
// text color against the colors actually painted behind it. The bar is 4.5:1 for all text.
// Run: node static/home/scripts/contrast.mjs                (everything)
//      node static/home/scripts/contrast.mjs --only=cases   (scenes whose name contains "cases")
// Exits 1 if any text is under the bar. Text inside a disabled control is listed on its own:
// WCAG 1.4.3 does not apply to it. A read-only setting is not disabled text: its value is judged.
import { THEMES, withHarness } from '../../panel/scripts/lib.mjs';
import { measure, report, sceneLine } from '../../panel/scripts/measure.mjs';
import { openScene, pickScenes } from './lib.mjs';

const scenes = pickScenes(process.argv.slice(2));
const all = [];
let pageProblems = 0;

await withHarness(async ({ base, browser }) => {
  for (const scene of scenes) {
    for (const theme of THEMES) {
      const { page, context, problems } = await openScene(browser, base, scene, theme);
      try {
        const found = await page.evaluate(measure);
        for (const item of found) all.push({ ...item, scene: scene.name, theme });
        console.log(sceneLine(scene.name, theme, found));
        if (problems.length > 0) {
          pageProblems += 1;
          console.error(`  page errors: ${problems.join(' | ')}`);
        }
      } finally {
        await context.close();
      }
    }
  }
}, 'home');

process.exit(report(all, scenes.length, pageProblems, THEMES));

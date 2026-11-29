// Measures text contrast on the rendered issue panel: every scene in lib.mjs, in light and dark.
// The measure itself is in measure.mjs (shared with static/home/scripts/contrast.mjs): for each
// piece of visible text, the computed text color against the colors actually painted behind
// it. The bar is 4.5:1 for all text, large or small.
// Run: node static/panel/scripts/contrast.mjs            (everything)
//      node static/panel/scripts/contrast.mjs --only=h1  (scenes whose name contains "h1")
// Exits 1 if any text is under the bar. Text inside a disabled control is listed on its own:
// WCAG 1.4.3 does not apply to it, and the panel never puts facts there.
import { THEMES, openScene, pickScenes, withHarness } from './lib.mjs';
import { measure, report, sceneLine } from './measure.mjs';

const scenes = pickScenes(process.argv.slice(2));
const all = [];
let pageProblems = 0;

await withHarness(async ({ base, browser }) => {
  for (const scene of scenes) {
    for (const theme of scene.themes ?? THEMES) {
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
});

process.exit(report(all, scenes.length, pageProblems, THEMES));

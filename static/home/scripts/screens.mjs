// Captures the global page from its local harness, built for production (see withHarness in
// static/panel/scripts/lib.mjs): every scene in lib.mjs, in light and dark unless the scene
// says otherwise, at devicePixelRatio 2, into docs/screens/home-<scene>-<theme>.png.
// Exits 1 if any page throws (a React error included) or logs an error it was not meant to.
// Run: node static/home/scripts/screens.mjs                (every scene)
//      node static/home/scripts/screens.mjs --only=sweep   (scenes whose name contains "sweep")
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { THEMES, repoRoot, withHarness } from '../../panel/scripts/lib.mjs';
import { openScene, pickScenes } from './lib.mjs';

const scenes = pickScenes(process.argv.slice(2));
const outDir = path.join(repoRoot, 'docs', 'screens');
mkdirSync(outDir, { recursive: true });
let failed = 0;

await withHarness(async ({ base, browser }) => {
  for (const scene of scenes) {
    for (const theme of scene.themes ?? THEMES) {
      const { page, context, problems } = await openScene(browser, base, scene, theme);
      const file = path.join(outDir, `home-${scene.name}-${theme}.png`);
      try {
        await page.screenshot({ path: file, fullPage: true });
        console.log(`${path.relative(repoRoot, file)}`);
      } catch (err) {
        problems.push(`capture failed: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
      } finally {
        await context.close();
      }
      if (problems.length > 0) {
        failed += 1;
        console.error(`home ${scene.name} ${theme}: ${problems.join(' | ')}`);
      }
    }
  }
}, 'home');

if (failed > 0) {
  console.error(`${failed} capture(s) had page errors.`);
  process.exit(1);
}

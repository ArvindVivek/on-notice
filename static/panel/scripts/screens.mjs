// Captures the issue panel from the local harness: every scene in lib.mjs, in light and dark,
// at devicePixelRatio 2, into docs/screens/panel-<scene>-<theme>.png.
// Run: node static/panel/scripts/screens.mjs            (everything)
//      node static/panel/scripts/screens.mjs --only=h1  (scenes whose name contains "h1")
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { THEMES, openScene, pickScenes, repoRoot, withHarness } from './lib.mjs';

const outDir = path.join(repoRoot, 'docs', 'screens');
mkdirSync(outDir, { recursive: true });

const scenes = pickScenes(process.argv.slice(2));
let failed = 0;

await withHarness(async ({ base, browser }) => {
  for (const scene of scenes) {
    for (const theme of scene.themes ?? THEMES) {
      const file = path.join(outDir, `panel-${scene.name}-${theme}.png`);
      const { page, context, problems } = await openScene(browser, base, scene, theme);
      try {
        await page.screenshot({ path: file, fullPage: true });
        const size = await page.evaluate(() => ({
          width: globalThis.document.documentElement.scrollWidth,
          height: globalThis.document.documentElement.scrollHeight,
        }));
        console.log(`${path.relative(repoRoot, file)}  ${size.width}x${size.height} css px`);
        if (problems.length > 0) {
          failed += 1;
          console.error(`  page errors: ${problems.join(' | ')}`);
        }
      } finally {
        await context.close();
      }
    }
  }
});

if (failed > 0) {
  console.error(`${failed} capture(s) had page errors.`);
  process.exit(1);
}

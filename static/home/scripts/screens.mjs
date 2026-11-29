// Captures the global page from its local harness, built for production (see withHarness in
// static/panel/scripts/lib.mjs): every tab in light and dark, at devicePixelRatio 2, into
// docs/screens/home-<tab>-<theme>.png. Exits 1 if any page throws (a React error included).
// Run: node static/home/scripts/screens.mjs              (every tab)
//      node static/home/scripts/screens.mjs --only=quality
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { THEMES, repoRoot, withHarness } from '../../panel/scripts/lib.mjs';

// A Jira global page is the full content width; 1200 is a common laptop layout.
const PAGE_WIDTH = 1200;
const TABS = ['cases', 'sweep', 'quality', 'settings'];

const only = process.argv.find((a) => a.startsWith('--only='))?.slice('--only='.length);
const tabs = only ? TABS.filter((t) => only.split(',').includes(t)) : TABS;
const outDir = path.join(repoRoot, 'docs', 'screens');
mkdirSync(outDir, { recursive: true });
let failed = 0;

await withHarness(async ({ base, browser }) => {
  for (const tab of tabs) {
    for (const theme of THEMES) {
      const context = await browser.newContext({
        viewport: { width: PAGE_WIDTH, height: 600 },
        deviceScaleFactor: 2,
        colorScheme: theme,
        locale: 'en-US',
        timezoneId: 'America/New_York',
        reducedMotion: 'reduce',
      });
      const page = await context.newPage();
      const problems = [];
      page.on('pageerror', (err) => problems.push(String(err)));
      page.on('console', (msg) => {
        if (msg.type() === 'error') problems.push(msg.text());
      });
      const file = path.join(outDir, `home-${tab}-${theme}.png`);
      try {
        await page.goto(`${base}/dev.html?tab=${tab}&theme=${theme}`);
        // The tab's page is mounted and no skeleton is left (or the page threw, which is reported).
        await page.locator(`[data-page="${tab}"]`).waitFor({ timeout: 10_000 });
        await page.waitForFunction(() => !globalThis.document.querySelector('[data-testid="kit-loading"]'), null, { timeout: 10_000 });
        await page.evaluate(() => globalThis.document.fonts.ready);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`${path.relative(repoRoot, file)}`);
      } catch (err) {
        problems.push(`capture failed: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
      } finally {
        await context.close();
      }
      if (problems.length > 0) {
        failed += 1;
        console.error(`home ${tab} ${theme}: ${problems.join(' | ')}`);
      }
    }
  }
}, 'home');

if (failed > 0) {
  console.error(`${failed} capture(s) had page errors.`);
  process.exit(1);
}

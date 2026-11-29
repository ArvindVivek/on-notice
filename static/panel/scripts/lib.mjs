// Shared by screens.mjs and contrast.mjs: builds the panel harness (static/panel/dev.html),
// serves it on localhost, opens it in headless Chromium, and lists the scenes worth looking at.
// Nothing here talks to the network beyond localhost.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
export const repoRoot = path.resolve(here, '..', '..', '..');

// A Jira issue view gives an issue panel roughly 700 to 800 px. 760 is the middle of that.
export const PANEL_WIDTH = 760;
// Shorter than the shortest state (about 130 px), so a full-page capture ends where the panel ends, as the frame does in Jira.
const VIEWPORT_HEIGHT = 100;
export const THEMES = ['light', 'dark'];

const openMessages = async (page) => {
  await page.getByTestId('dz-toggle-messages').click();
  await page.getByTestId('dz-messages').waitFor();
};

/**
 * name: the file name part. s: the scenario id in src/dev/fixtures.ts. wait: the selector that
 * means the scene is ready. steps: what to do before the capture. themes: defaults to both.
 */
export const SCENES = [
  // The three hero requests, as a person first sees them.
  { name: 'h1', s: 'h1' },
  { name: 'h2', s: 'h2' },
  { name: 'h3', s: 'h3' },
  // The same three with the Messages drawer open: the quotes highlighted where they were written.
  { name: 'h1-messages', s: 'h1', steps: [openMessages] },
  { name: 'h2-messages', s: 'h2', steps: [openMessages] },
  { name: 'h3-messages', s: 'h3', steps: [openMessages] },
  // Every other panel state.
  { name: 'state-not-checked', s: 'not-checked' },
  { name: 'state-checking', s: 'checking' },
  { name: 'state-clear', s: 'clear' },
  { name: 'state-limit', s: 'limit' },
  { name: 'state-ai-off', s: 'ai-off' },
  { name: 'state-error', s: 'error' },
  // Later moments of a case.
  { name: 'more-h1-decided', s: 'h1-decided', themes: ['light'] },
  { name: 'more-h1-confirmed', s: 'h1-confirmed', themes: ['light'] },
  { name: 'more-h2-closed', s: 'h2-closed', themes: ['light'] },
  { name: 'more-h3-asked', s: 'h3-asked', themes: ['light'] },
  { name: 'more-h3-missing', s: 'h3-missing', themes: ['light'] },
  { name: 'more-late', s: 'late' },
  { name: 'more-eu', s: 'eu', themes: ['light'] },
  // Things a person opens.
  {
    name: 'do-locked-tooltip',
    s: 'h3',
    steps: [
      async (page) => {
        await page.getByTestId('dz-mark-missing-why-reaction').hover();
        // Atlaskit marks its tooltip with this class name (it has no tooltip role by default).
        await page.locator('.Tooltip').waitFor();
      },
    ],
  },
  {
    name: 'do-draft-reply',
    s: 'h3',
    steps: [
      async (page) => {
        await page.getByTestId('dz-draft-reaction').click();
        await page.getByTestId('dz-reply-text').waitFor();
      },
    ],
  },
  {
    name: 'do-not-a-case',
    s: 'h2',
    steps: [
      async (page) => {
        await page.getByTestId('dz-not-a-case').click();
        // Exact, or "Duplicate of another request" matches too.
        await page.getByRole('radio', { name: 'Other', exact: true }).check({ force: true });
        await page.getByLabel('Reason, in your own words').fill('Sent to');
      },
    ],
  },
  {
    name: 'do-handoff-summary',
    s: 'h1',
    themes: ['light'],
    steps: [
      async (page) => {
        await page.getByTestId('dz-copy-summary').click();
        await page.getByTestId('dz-summary').waitFor();
      },
    ],
  },
];

export function pickScenes(argv) {
  const only = argv.find((a) => a.startsWith('--only='))?.slice('--only='.length);
  if (!only) return SCENES;
  const wanted = only.split(',');
  return SCENES.filter((scene) => wanted.some((w) => scene.name.includes(w)));
}

/**
 * Builds `app`'s harness (static/<app>/dev.html; 'panel' or 'home') the way it ships (a
 * production React build), serves it with Vite
 * preview, runs `work`, and always shuts everything down.
 *
 * Why not the dev server: React's StrictMode runs every effect twice in development, and the
 * Atlaskit portal removes its container in that extra cleanup (@atlaskit/portal
 * internal-portal.js), so no tooltip ever shows in dev. The production build has no such pass.
 */
export async function withHarness(work, app = 'panel') {
  const configFile = path.join(repoRoot, 'static', app, 'vite.dev.config.ts');
  const outDir = mkdtempSync(path.join(tmpdir(), `dz-${app}-harness-`));
  let server;
  let browser;
  try {
    await build({
      configFile,
      logLevel: 'error',
      build: { outDir, emptyOutDir: true, rollupOptions: { input: path.join(repoRoot, 'static', app, 'dev.html') } },
    });
    server = await preview({ configFile, logLevel: 'error', build: { outDir }, preview: { port: 0, host: '127.0.0.1' } });
    const address = server.httpServer.address();
    if (typeof address !== 'object' || !address) throw new Error('The preview server has no port.');
    browser = await chromium.launch();
    return await work({ base: `http://127.0.0.1:${address.port}`, browser });
  } finally {
    await browser?.close();
    if (server) await new Promise((resolve) => server.httpServer.close(resolve));
    rmSync(outDir, { recursive: true, force: true });
  }
}

/** Opens one scene in one theme and waits until nothing on it is still loading. */
export async function openScene(browser, base, scene, theme) {
  const context = await browser.newContext({
    viewport: { width: PANEL_WIDTH, height: VIEWPORT_HEIGHT },
    deviceScaleFactor: 2,
    colorScheme: theme,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    // Freezes the skeleton shimmer and the tooltip fade, so a capture is the same every run.
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (err) => problems.push(String(err)));
  await page.goto(`${base}/dev.html?bare=1&s=${scene.s}&theme=${theme}`);
  await page.locator(`html[data-color-mode="${theme}"]`).waitFor();
  await page.locator('[data-testid="dz-panel"]:not([data-state="loading"])').waitFor();
  await page.getByTestId('dz-usage-line').waitFor();
  for (const step of scene.steps ?? []) await step(page);
  // Names of people are looked up after the first paint; wait for their placeholders to go.
  await page.locator('.dz-wait').first().waitFor({ state: 'detached' });
  await page.evaluate(async () => {
    await globalThis.document.fonts.ready;
    // Let short transitions end (a radio fills over 0.2 s), so a capture never shows a half-way color.
    // Endless ones (a spinner) are skipped, and one second is the most this waits.
    const finite = globalThis.document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime));
    await Promise.race([Promise.allSettled(finite.map((a) => a.finished)), new Promise((resolve) => globalThis.setTimeout(resolve, 1000))]);
  });
  return { page, context, problems };
}

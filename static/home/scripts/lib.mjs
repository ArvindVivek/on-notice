// Shared by the global page's screens.mjs and contrast.mjs: the scenes worth looking at and how
// to open one. The harness itself (static/home/src/dev/harness.tsx) answers the resolver calls;
// a scene here names one of its scenes and adds what a person would click to get there.
// The build and the browser come from static/panel/scripts/lib.mjs (withHarness).

// A Jira global page is the full content width; 1200 is a common laptop layout.
export const PAGE_WIDTH = 1200;
// Shorter than the shortest state, so a full-page capture ends where the page ends.
const VIEWPORT_HEIGHT = 200;

const click = (name) => async (page) => {
  await page.getByRole('button', { name, exact: true }).click();
};
const see = (selector, timeout = 10_000) => async (page) => {
  await page.locator(selector).first().waitFor({ timeout });
};
const startSweep = click('Check the last 30 days');
const sweepIs = (watch, timeout) => see(`[data-testid="dz-sweep-run"][data-watch="${watch}"]`, timeout);

/**
 * name: the file name part (docs/screens/home-<name>-<theme>.png). scene: the scene in the
 * harness (defaults to the name). steps: what to do before the capture. themes: defaults to
 * both. loading: the skeleton is the point, so the capture does not wait for it to go.
 * errors: the scene fails a resolver call on purpose, so the app's own console line about it
 * is expected.
 */
export const SCENES = [
  // The four tabs as a person first sees them on a site with the sample data.
  { name: 'cases' },
  { name: 'sweep' },
  { name: 'quality' },
  { name: 'settings' },

  // Cases
  { name: 'cases-all', scene: 'cases', steps: [click('All'), see('[data-testid="dz-cases-table"] tbody tr:nth-child(6)')], themes: ['light'] },
  { name: 'cases-empty' },
  { name: 'cases-loading', loading: true, themes: ['light'] },
  { name: 'cases-error', errors: true },

  // Sweep: the run, start to finish, then the ways it can go wrong.
  { name: 'sweep-queueing', steps: [startSweep, sweepIs('queueing'), see('[data-testid="dz-sweep-headline"]:has-text("Starting the checks")')] },
  { name: 'sweep-starting', steps: [startSweep, sweepIs('polling')], themes: ['light'] },
  { name: 'sweep-checking', steps: [startSweep, see('[data-testid="dz-sweep-top-card"]')] },
  { name: 'sweep-result', steps: [startSweep, sweepIs('done')] },
  { name: 'sweep-nothing', steps: [startSweep, sweepIs('done')], themes: ['light'] },
  { name: 'sweep-waiting', steps: [startSweep, sweepIs('done')] },
  // Three failed reads, 3 seconds apart, before the page stops reading.
  { name: 'sweep-stalled', steps: [startSweep, sweepIs('stalled', 20_000)], errors: true, themes: ['light'] },
  { name: 'sweep-unread', steps: [startSweep, see('[role="alert"]', 20_000)], errors: true, themes: ['light'] },
  { name: 'sweep-failed', steps: [startSweep, see('[role="alert"]')], themes: ['light'] },
  { name: 'sweep-refused', steps: [startSweep, see('[data-testid="dz-sweep-refusal"]')] },
  // No project is picked, so the page offers Settings; the refusal sentence itself is in sweep-refused.
  { name: 'sweep-no-project', steps: [see('button:has-text("Open Settings")')], themes: ['light'] },
  { name: 'sweep-loading', loading: true, themes: ['light'] },
  { name: 'sweep-error', errors: true, themes: ['light'] },

  // Check quality
  { name: 'quality-open', scene: 'quality', steps: [click('Show prompt'), click('Trap tickets'), see('[data-testid="trap-list"]')] },
  { name: 'quality-site' },
  { name: 'quality-viewer', themes: ['light'] },
  { name: 'quality-running', steps: [click('Run it on this site'), see('[data-testid="kit-job-progress"] [role="progressbar"]')], themes: ['light'] },
  { name: 'quality-loading', loading: true, themes: ['light'] },
  { name: 'quality-error', errors: true, themes: ['light'] },

  // Settings
  { name: 'settings-read-only' },
  { name: 'settings-new', themes: ['light'] },
  {
    name: 'settings-open',
    scene: 'settings',
    steps: [click('Advanced'), click('Remove sample data'), see('[role="alertdialog"]')],
  },
  {
    name: 'settings-saved',
    scene: 'settings',
    steps: [
      async (page) => {
        await page.getByLabel('Product type').selectOption('otc-drug');
      },
      click('Save settings'),
      see('[role="status"]:has-text("Saved.")'),
    ],
    themes: ['light'],
  },
  { name: 'settings-loading', loading: true, themes: ['light'] },
  { name: 'settings-error', errors: true, themes: ['light'] },
];

export function pickScenes(argv) {
  const only = argv.find((a) => a.startsWith('--only='))?.slice('--only='.length);
  if (!only) return SCENES;
  const wanted = only.split(',');
  return SCENES.filter((scene) => wanted.some((w) => scene.name.includes(w)));
}

/** The app logs a failed resolver call with this prefix (static/home/src/api.ts). */
const OWN_LOG = 'On Notice: ';

/** Opens one scene in one theme, `width` CSS pixels wide, and waits until it is the screen the scene is about. */
export async function openScene(browser, base, scene, theme, width = PAGE_WIDTH) {
  const context = await browser.newContext({
    viewport: { width, height: VIEWPORT_HEIGHT },
    deviceScaleFactor: 2,
    colorScheme: theme,
    locale: 'en-US',
    timezoneId: 'America/New_York',
    // Freezes the skeleton shimmer and the bar's glide, so a capture is the same every run.
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (err) => problems.push(String(err)));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    if (scene.errors && msg.text().startsWith(OWN_LOG)) return;
    problems.push(msg.text());
  });
  try {
    // A scene may set the page up before it opens (skeletons.mjs holds one file back this way).
    if (scene.prepare) await scene.prepare(page);
    await page.goto(`${base}/dev.html?scene=${scene.scene ?? scene.name}&theme=${theme}`);
    await page.locator(`html[data-color-mode="${theme}"]`).waitFor({ timeout: 10_000 });
    await page.locator('[data-page]').waitFor({ timeout: 10_000 });
    await page.getByTestId('dz-usage-line').waitFor({ timeout: 10_000 });
    if (scene.loading) await page.locator('[data-layout]').first().waitFor({ timeout: 10_000 });
    else await page.waitForFunction(() => !globalThis.document.querySelector('[data-layout]'), null, { timeout: 10_000 });
    for (const step of scene.steps ?? []) await step(page);
    await page.evaluate(async () => {
      await globalThis.document.fonts.ready;
      // Let short transitions end, so a capture never shows a half-way color. Endless ones
      // (an indeterminate bar) are skipped, and one second is the most this waits.
      const finite = globalThis.document.getAnimations().filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime));
      await Promise.race([Promise.allSettled(finite.map((a) => a.finished)), new Promise((resolve) => globalThis.setTimeout(resolve, 1000))]);
    });
  } catch (err) {
    problems.push(`could not open the scene: ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`);
  }
  return { page, context, problems };
}

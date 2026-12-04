// Live helper: drives the signed-in Chrome profile against the build site.
// Usage: node scripts/live/browse.mjs <steps.json>
// steps.json: { "url": "...", "shots": "/abs/dir", "steps": [ { "do": "wait", "ms": 5000 },
//   { "do": "click", "text": "Settings" }, { "do": "shot", "name": "x" }, { "do": "text" },
//   { "do": "fill", "label": "...", "value": "..." }, { "do": "goto", "url": "..." } ] }
// Clicks and fills search every frame (Forge Custom UI runs in iframes). Text dumps print every frame.
import { readFileSync } from 'node:fs';
import { openCopy } from '/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/tools/browser/profile.mjs';

const plan = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const ctx = await openCopy({ headless: true, colorScheme: plan.theme ?? 'light' });
const page = await ctx.newPage();
// Optional "viewport": { "width": 1280, "height": 800 } checks a layout at a given window size.
if (plan.viewport) await page.setViewportSize(plan.viewport);
page.on('console', (m) => {
  if (m.type() === 'error' && plan.consoleErrors) console.log('[console error]', m.text().slice(0, 300));
});

async function inFrames(fn) {
  for (const f of page.frames()) {
    try {
      const r = await fn(f);
      if (r) return r;
    } catch {
      /* try the next frame */
    }
  }
  return false;
}

async function frameText() {
  for (const f of page.frames()) {
    if (plan.frameFilter && !f.url().includes(plan.frameFilter)) continue;
    try {
      const t = (await f.locator('body').innerText({ timeout: 3000 })).trim();
      if (t) console.log(`--- frame ${f.url().slice(0, 90)}\n${t.slice(0, plan.maxText ?? 3000)}`);
    } catch {
      /* detached */
    }
  }
}

try {
  await page.goto(plan.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  for (const s of plan.steps) {
    if (s.do === 'wait') await page.waitForTimeout(s.ms);
    else if (s.do === 'goto') await page.goto(s.url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    else if (s.do === 'shot') await page.screenshot({ path: `${plan.shots}/${s.name}.png`, fullPage: !!s.full });
    else if (s.do === 'text') await frameText();
    else if (s.do === 'click') {
      const ok = await inFrames(async (f) => {
        const loc = s.selector
          ? f.locator(s.selector)
          : s.role
            ? f.getByRole(s.role, { name: s.text, exact: !!s.exact })
            : f.getByText(s.text, { exact: !!s.exact });
        if ((await loc.count()) === 0) return false;
        await loc.nth(s.nth ?? 0).click({ timeout: 5000 });
        return true;
      });
      console.log(`click ${s.text ?? s.selector}: ${ok ? 'ok' : 'NOT FOUND'}`);
    } else if (s.do === 'fill') {
      const ok = await inFrames(async (f) => {
        const loc = s.label ? f.getByLabel(s.label) : f.locator(s.selector);
        if ((await loc.count()) === 0) return false;
        await loc.first().fill(s.value, { timeout: 5000 });
        return true;
      });
      console.log(`fill ${s.label ?? s.selector}: ${ok ? 'ok' : 'NOT FOUND'}`);
    } else if (s.do === 'select') {
      const ok = await inFrames(async (f) => {
        const loc = f.getByLabel(s.label);
        if ((await loc.count()) === 0) return false;
        await loc.first().selectOption({ label: s.option }, { timeout: 5000 });
        return true;
      });
      console.log(`select ${s.label}: ${ok ? 'ok' : 'NOT FOUND'}`);
    } else if (s.do === 'press') await page.keyboard.press(s.key);
    else if (s.do === 'buttons') {
      // Names of the top page's buttons and links, to find an entry point by its label.
      const names = await page.locator('button, a[role=button], [role=button]').evaluateAll((els) =>
        els.map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()).filter(Boolean),
      );
      console.log([...new Set(names)].slice(0, s.max ?? 80).join(' | '));
    }
  }
} finally {
  await ctx.close();
}

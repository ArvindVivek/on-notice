// Measures text contrast on the rendered issue panel: every scene in lib.mjs, in light and dark.
// For each piece of visible text it reads the computed text color, finds the colors actually
// painted behind it (every see-through layer up to the first solid one), and computes the WCAG
// contrast ratio. The bar is 4.5:1 for all text, large or small.
// Run: node static/panel/scripts/contrast.mjs            (everything)
//      node static/panel/scripts/contrast.mjs --only=h1  (scenes whose name contains "h1")
// Exits 1 if any text is under the bar. Text inside a disabled control is listed on its own:
// WCAG 1.4.3 does not apply to it, and the panel never puts facts there.
import { THEMES, openScene, pickScenes, withHarness } from './lib.mjs';

const BAR = 4.5;

/** Runs in the page. Returns one entry per visible text run. */
function measure() {
  const doc = globalThis.document;
  const styleOf = (el) => globalThis.getComputedStyle(el);

  const canvas = doc.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const parsed = new Map();
  /** Any CSS color to [r, g, b, a] with r, g and b in 0 to 255. */
  const parse = (value) => {
    const known = parsed.get(value);
    if (known) return known;
    let out;
    const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(value);
    const srgb = /^color\(srgb\s+([\d.e-]+)\s+([\d.e-]+)\s+([\d.e-]+)(?:\s*\/\s*([\d.e-]+%?))?\s*\)$/.exec(value);
    const alpha = (a) => (a === undefined ? 1 : a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a));
    if (rgb) out = [parseFloat(rgb[1]), parseFloat(rgb[2]), parseFloat(rgb[3]), alpha(rgb[4])];
    else if (srgb) out = [parseFloat(srgb[1]) * 255, parseFloat(srgb[2]) * 255, parseFloat(srgb[3]) * 255, alpha(srgb[4])];
    else {
      // Anything else (a named color, lab(), color-mix()): let the browser paint it and read the pixel.
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = value;
      ctx.fillRect(0, 0, 1, 1);
      const d = ctx.getImageData(0, 0, 1, 1).data;
      out = [d[0], d[1], d[2], d[3] / 255];
    }
    parsed.set(value, out);
    return out;
  };

  const over = (top, bottom) => [0, 1, 2].map((i) => top[i] * top[3] + bottom[i] * (1 - top[3]));
  const luminance = (c) => {
    const f = (v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
  };
  const ratio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;

  /** The solid color behind an element: its see-through layers painted over the first solid one. */
  const backgroundOf = (el) => {
    const layers = [];
    let image = false;
    let solid = null;
    for (let node = el; node; node = node.parentElement) {
      const cs = styleOf(node);
      if (cs.backgroundImage !== 'none') image = true;
      const c = parse(cs.backgroundColor);
      if (c[3] >= 0.999) {
        solid = c;
        break;
      }
      if (c[3] > 0) layers.push(c);
    }
    // No solid layer at all: the browser's own page color. White is the harder case for light text and is flagged.
    let color = solid ? [solid[0], solid[1], solid[2]] : [255, 255, 255];
    for (const layer of layers.reverse()) color = over(layer, color);
    return { color, image, assumed: !solid };
  };

  /** Text for screen readers only: clipped to nothing on screen. */
  const clipped = (el) => {
    for (let node = el; node; node = node.parentElement) {
      const cs = styleOf(node);
      if (cs.clipPath !== 'none' || (cs.clip !== 'auto' && cs.position === 'absolute')) return true;
      const box = node.getBoundingClientRect();
      if (cs.overflow !== 'visible' && box.width <= 1 && box.height <= 1) return true;
    }
    return false;
  };

  const where = (el) => {
    const tagged = el.closest('[data-testid]');
    const cls = typeof el.className === 'string' && el.className ? `.${el.className.split(/\s+/).find((c) => c.startsWith('dz-') || c.startsWith('kit-')) ?? el.className.split(/\s+/)[0]}` : '';
    return `${el.tagName.toLowerCase()}${cls}${tagged ? ` in ${tagged.getAttribute('data-testid')}` : ''}`;
  };

  const entry = (el, text) => {
    const cs = styleOf(el);
    let opacity = 1;
    for (let node = el; node; node = node.parentElement) opacity *= parseFloat(styleOf(node).opacity);
    // A form control can paint its text with -webkit-text-fill-color instead of color.
    const fill = cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color ? cs.webkitTextFillColor : cs.color;
    const fg = parse(fill);
    const bg = backgroundOf(el);
    const painted = over([fg[0], fg[1], fg[2], fg[3] * opacity], bg.color);
    const label = el.closest('label');
    const disabled = Boolean(
      el.closest('button:disabled, input:disabled, textarea:disabled, fieldset:disabled, [aria-disabled="true"]') ||
        (label && label.querySelector('input:disabled, textarea:disabled')),
    );
    return {
      text: text.slice(0, 48),
      ratio: ratio(painted, bg.color),
      fg: hex(painted),
      bg: hex(bg.color),
      size: Math.round(parseFloat(cs.fontSize) * 10) / 10,
      weight: cs.fontWeight,
      where: where(el),
      disabled,
      onImage: bg.image,
      assumed: bg.assumed,
    };
  };

  const out = [];
  const visible = (el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !clipped(el);
  const walker = doc.createTreeWalker(doc.body, globalThis.NodeFilter.SHOW_TEXT);
  const range = doc.createRange();
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.nodeValue.replace(/\s+/g, ' ').trim();
    const el = node.parentElement;
    if (!text || !el || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA'].includes(el.tagName)) continue;
    if (!visible(el)) continue;
    range.selectNodeContents(node);
    if (![...range.getClientRects()].some((r) => r.width > 1 && r.height > 1)) continue;
    out.push(entry(el, text));
  }
  // What a person typed, or what the panel put in a box, is text too, but it is not a text node.
  for (const field of doc.querySelectorAll('textarea, input:not([type="checkbox"]):not([type="radio"]):not([type="hidden"])')) {
    const text = field.value.replace(/\s+/g, ' ').trim();
    if (text && visible(field)) out.push(entry(field, text));
  }
  return out;
}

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
        const judged = found.filter((i) => !i.disabled);
        const low = judged.reduce((a, b) => (a && a.ratio <= b.ratio ? a : b), null);
        console.log(
          `${`${scene.name} (${theme})`.padEnd(34)} ${String(judged.length).padStart(3)} text runs  min ${low ? low.ratio.toFixed(2) : 'n/a'}:1` +
            (low ? `  "${low.text}"` : ''),
        );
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

const line = (i) => `  ${i.ratio.toFixed(2)}:1  ${i.fg} on ${i.bg}  ${i.size}px/${i.weight}  ${i.scene} (${i.theme})  ${i.where}  "${i.text}"`;
/** The lowest entry for each distinct pair of colors, lowest first. */
const lowestPairs = (items) => {
  const byPair = new Map();
  for (const i of items) {
    const key = `${i.theme}|${i.fg}|${i.bg}`;
    const seen = byPair.get(key);
    if (!seen || i.ratio < seen.ratio) byPair.set(key, i);
  }
  return [...byPair.values()].sort((a, b) => a.ratio - b.ratio);
};

const judged = all.filter((i) => !i.disabled);
const disabled = all.filter((i) => i.disabled);
const failing = lowestPairs(judged.filter((i) => i.ratio < BAR));
const lowest = lowestPairs(judged);

console.log(`\nMeasured ${judged.length} text runs in ${scenes.length} scenes. The ${Math.min(8, lowest.length)} lowest color pairs:`);
for (const i of lowest.slice(0, 8)) console.log(line(i));

for (const theme of THEMES) {
  const inTheme = judged.filter((i) => i.theme === theme);
  if (inTheme.length > 0) console.log(`Minimum in ${theme}: ${Math.min(...inTheme.map((i) => i.ratio)).toFixed(2)}:1`);
}

const onImage = judged.filter((i) => i.onImage).length;
const assumed = judged.filter((i) => i.assumed).length;
if (onImage > 0) console.log(`${onImage} text runs sit on a background image; the ratio uses the color under the image.`);
if (assumed > 0) console.log(`${assumed} text runs have no solid color behind them; white was assumed.`);

if (disabled.length > 0) {
  const low = lowestPairs(disabled);
  console.log(`\nNot judged (WCAG 1.4.3 leaves out disabled controls): ${disabled.length} text runs, lowest ${low[0].ratio.toFixed(2)}:1.`);
  for (const i of low.slice(0, 4)) console.log(line(i));
}

if (failing.length > 0) {
  console.error(`\nUnder ${BAR}:1 (${failing.length} color pairs):`);
  for (const i of failing) console.error(line(i));
}
if (pageProblems > 0) console.error(`\n${pageProblems} scene(s) had page errors.`);

const minimum = judged.length > 0 ? Math.min(...judged.map((i) => i.ratio)) : 0;
console.log(`\nMinimum text contrast: ${minimum.toFixed(2)}:1 (bar ${BAR}:1) ${failing.length === 0 ? 'PASS' : 'FAIL'}`);
process.exit(failing.length > 0 || pageProblems > 0 || judged.length === 0 ? 1 : 0);

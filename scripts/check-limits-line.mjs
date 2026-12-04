// Checks that the limits line (LIMITS_LINE in src/brand.ts) appears on every screen
// and every Rovo handler. The home shell footer covers its four lazy tabs, so each
// lazy page import counts as a screen too. Run: node scripts/check-limits-line.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (file) => path.relative(root, file).split(path.sep).join('/');

// Step 1: the brand source must define the exact sentence. The product name is
// interpolated (${BRAND.name}), so substitute the parsed name before comparing.
const brandSource = readFileSync(path.join(root, 'src', 'brand.ts'), 'utf8');
const brandName = brandSource.match(/\bname:\s*'([^']+)'/)?.[1];
const limitsBody = brandSource.match(/export const LIMITS_LINE =\s*`([^`]*)`/)?.[1];
const expected =
  `Triage aid, not a validated system of record. Sample data is made up. A person confirms every case. ${brandName} never files a report.`;
const brandOk = Boolean(brandName && limitsBody && limitsBody.replace(/\$\{BRAND\.name\}/g, brandName).includes(expected));

function walk(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// A screen passes if it holds the literal sentence, or imports LIMITS_LINE from a
// .../brand module and uses it at least once in an expression or JSX. A Rovo action may
// instead use MUST_SAY or toAnswerText from ./shared, which carry LIMITS_LINE as mustSay.
const LIMITS_IMPORT = /import\s*\{[^}]*\bLIMITS_LINE\b[^}]*\}\s*from\s*['"][^'"]*\/brand['"]/;
const usedAfterImport = (source, name) => (source.match(new RegExp(`\\b${name}\\b`, 'g')) ?? []).length >= 2;
function importsFromShared(source, name) {
  return new RegExp(`import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"]\\./shared['"]`).test(source);
}
function passes(source) {
  if (source.includes(expected)) return true;
  if (LIMITS_IMPORT.test(source) && usedAfterImport(source, 'LIMITS_LINE')) return true;
  return ['MUST_SAY', 'toAnswerText'].some((name) => importsFromShared(source, name) && usedAfterImport(source, name));
}

function checkScreens() {
  const staticDir = path.join(root, 'static');
  const appFiles = existsSync(staticDir)
    ? readdirSync(staticDir, { withFileTypes: true })
        .filter((d) => d.isDirectory() && d.name !== 'shared')
        .map((d) => path.join(staticDir, d.name, 'src', 'App.tsx'))
        .filter((file) => existsSync(file))
    : [];
  const rovoFiles = walk(path.join(root, 'src', 'rovo')).filter(
    (file) => file.endsWith('.ts') && !file.endsWith('.test.ts'),
  );

  // Each lazy tab in the home shell is one screen, covered by the shell footer.
  const homeApp = path.join(root, 'static', 'home', 'src', 'App.tsx');
  const lazyTabs = existsSync(homeApp)
    ? (readFileSync(homeApp, 'utf8').match(/lazy\(\s*\(\)\s*=>\s*import\(\s*['"]\.\/pages\/[^'"]+['"]\s*\)\s*\)/g) ?? []).length
    : 0;

  const screens = [...appFiles, ...rovoFiles];
  const missing = screens.filter((file) => !passes(readFileSync(file, 'utf8'))).map(rel);
  if (missing.length > 0) {
    console.log('limits line: missing on');
    for (const file of missing) console.log(file);
    process.exitCode = 1;
    return;
  }
  console.log(`limits line: all ${screens.length + lazyTabs} screens`);
}

// Runs last: the constants above must be initialized before any screen is checked.
if (brandOk) {
  checkScreens();
} else {
  console.error('limits line: src/brand.ts does not define the exact limits sentence');
  process.exitCode = 1;
}

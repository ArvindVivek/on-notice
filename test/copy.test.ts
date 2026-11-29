// Copy audit for the UI and the Rovo answers: US spelling, the side-effect wording,
// no emoji, and the limits line check script. Every failure lists file:line.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (file: string) => path.relative(root, file).split(path.sep).join('/');

function walk(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

// Static UI sources (any src folder under static/), the domain copy, brand, and Rovo handlers.
const uiFiles = walk(path.join(root, 'static')).filter(
  (file) => /\.tsx?$/.test(file) && file.split(path.sep).includes('src'),
);
const namedFiles = ['src/domain/summary.ts', 'src/domain/followup.ts', 'src/brand.ts'].map((p) =>
  path.join(root, p),
);
const rovoFiles = walk(path.join(root, 'src', 'rovo')).filter((file) => file.endsWith('.ts'));
const sources = [...uiFiles, ...namedFiles, ...rovoFiles].filter((file) => existsSync(file));

const SUMMARY = 'src/domain/summary.ts';

// Each line of each source file, with its file:line label.
function lines(): { where: string; file: string; text: string }[] {
  return sources.flatMap((file) =>
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .map((text, i) => ({ where: `${rel(file)}:${i + 1}`, file: rel(file), text })),
  );
}

function assertNone(rule: string, violations: string[]): void {
  if (violations.length > 0) {
    throw new Error(`${rule}: ${violations.length} found\n${violations.join('\n')}`);
  }
}

describe('copy audit', () => {
  it('uses US spelling in UI strings, domain copy and Rovo answers', () => {
    const british = /\b(colour|behaviour|organis|centre|favourite|honour|catalogue|grey)/i;
    const violations = lines()
      .filter((line) => british.test(line.text))
      .map((line) => line.where);
    assertNone('British spelling', violations);
  });

  it('says "side effect", not "adverse event", outside the handoff summary', () => {
    const phrase = /adverse\s+event/i;
    const violations: string[] = [];
    for (const line of lines()) {
      if (line.file !== SUMMARY && phrase.test(line.text)) violations.push(line.where);
    }
    const summary = sources.find((file) => rel(file) === SUMMARY);
    if (summary) {
      const count = (readFileSync(summary, 'utf8').match(new RegExp(phrase.source, 'gi')) ?? []).length;
      if (count > 1) violations.push(`${SUMMARY} has ${count} occurrences (max 1)`);
    }
    assertNone('"adverse event"', violations);
  });

  it('has no emoji in any UI or copy line', () => {
    const emoji = /\p{Extended_Pictographic}/u;
    const violations = lines()
      .filter((line) => emoji.test(line.text))
      .map((line) => line.where);
    assertNone('emoji', violations);
  });

  it('passes scripts/check-limits-line.mjs', () => {
    const out = execFileSync(process.execPath, [path.join(root, 'scripts', 'check-limits-line.mjs')], {
      encoding: 'utf8',
    });
    expect(out).toMatch(/^limits line: all \d+ screens/);
  });
});

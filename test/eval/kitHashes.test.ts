// How the kit's eval fingerprints relate to the bundled reference file's (docs/STATUS.md,
// "Kit rc1 findings"). They use different formulas, so they never match as strings:
// - reference labelsHash: sha256 of the bytes of eval/golden.json (eval/LABELS.sha256);
// - kit labelsHash: sha256 of the labels in order as canonical JSON (kit C12).
// What must hold is that both fingerprint the same frozen labels. This runs the real kit
// `runEval` (Forge SQL and KVS faked) on the items the eval job builds.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { emptyRun } from '../../eval/score';
import type { EvalSet } from '../../src/domain/types';
import { evalItems } from '../../src/jobs/evalJob';
import { runEval } from '../../src/kit/evals';

vi.mock('@forge/kvs', async () => (await import('../../src/kit/testing/kvs')).kvsModule());
vi.mock('@forge/sql', async () => (await import('../../src/kit/testing/sql')).sqlModule());

const goldenBytes = readFileSync(new URL('../../eval/golden.json', import.meta.url));
const golden = JSON.parse(goldenBytes.toString('utf8')) as EvalSet;
const sha256 = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');

/** Canonical JSON written here without the kit: object keys sorted, no spaces. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .filter((k) => o[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v);
}

describe('the kit eval hashes for the golden set', () => {
  it('fingerprint the frozen labels themselves, not just the ticket ids', async () => {
    const result = await runEval('golden', evalItems(golden), async (t) => emptyRun(t.id), () => ({}));
    expect(result.n).toBe(100);
    expect(result.labelsHash).toBe(sha256(canonical(golden.tickets.map((t) => t.label))));
    // The old items (an empty run per ticket as the "label") hashed only the ids.
    expect(result.labelsHash).not.toBe(sha256(canonical(golden.tickets.map((t) => emptyRun(t.id)))));
  });

  it('use a different formula from the reference file, which hashes the file bytes', async () => {
    const lockLine = readFileSync(new URL('../../eval/LABELS.sha256', import.meta.url), 'utf8');
    const fileHash = lockLine.split(/\s+/)[0];
    expect(fileHash).toBe(sha256(goldenBytes));
    const result = await runEval('golden', evalItems(golden), async (t) => emptyRun(t.id), () => ({}));
    expect(result.labelsHash).not.toBe(fileHash);
    // No model call ran, so the kit's prompt fingerprint is the hash of an empty list.
    expect(result.promptHash).toBe(sha256('[]'));
  });
});

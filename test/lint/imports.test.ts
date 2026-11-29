/** Proves the adapter import boundaries: app code uses src/platform, domain code uses neither. */
import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const cwd = fileURLToPath(new URL('../..', import.meta.url));
const eslint = new ESLint({ cwd });

async function restricted(code: string, file: string): Promise<number> {
  const [result] = await eslint.lintText(code, { filePath: `${cwd}${file}` });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports').length;
}

describe('import boundaries', () => {
  it('lets app code import the platform kit adapter', async () => {
    expect(await restricted("import { getLlm } from '../platform/kit';\nexport const f = getLlm;\n", 'src/store/probe.ts')).toBe(0);
  }, 20_000);

  it.each([
    "import { getLlm } from '../kit';\nexport const f = getLlm;\n",
    "import { sql } from '@forge/sql';\nexport const f = sql;\n",
  ])('blocks app code from %s', async (code) => {
    expect(await restricted(code, 'src/store/probe.ts')).toBe(1);
  }, 20_000);

  it('blocks domain code from the platform adapters', async () => {
    expect(await restricted("import { now } from '../platform/time';\nexport const f = now;\n", 'src/domain/probe.ts')).toBe(1);
  }, 20_000);
});

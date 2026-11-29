/** Proves the dz_audit INSERT-only lint rule fires on every write form, and not on INSERT or SELECT. */
import { ESLint } from 'eslint';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const cwd = fileURLToPath(new URL('../..', import.meta.url));
const eslint = new ESLint({ cwd });

/** The probes say @T for the table name so this file does not trip the rule itself. */
const TABLE = ['dz', 'audit'].join('_');

async function messages(code: string): Promise<string[]> {
  const [result] = await eslint.lintText(code.replaceAll('@T', TABLE), { filePath: `${cwd}src/store/probe.ts` });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-syntax').map((m) => m.message);
}

describe('dz_audit lint rule', () => {
  it.each([
    "export const q = 'UPDATE @T SET actor = ? WHERE id = ?';",
    "export const q = 'delete from @T where id = ?';",
    'export const q = `DELETE FROM @T WHERE issue_key = ?`;',
    "export const q = 'TRUNCATE TABLE @T';",
    "export const q = 'DROP TABLE IF EXISTS @T';",
  ])('rejects %s', async (code) => {
    expect(await messages(code)).toEqual([expect.stringContaining('INSERT-only')]);
  }, 20_000);

  it.each([
    "export const q = 'INSERT INTO @T (id) VALUES (?)';",
    "export const q = 'SELECT * FROM @T WHERE issue_key = ?';",
    "export const q = 'UPDATE dz_case SET status = ? WHERE id = ?';",
  ])('allows %s', async (code) => {
    expect(await messages(code)).toEqual([]);
  }, 20_000);
});

import { describe, expect, it } from 'vitest';
import type { JsonSchema } from '../../src/platform/kit';
import { BASELINE_SCHEMA, CAREFUL_SCHEMA, EXTRACT_SCHEMA, SCREEN_SCHEMA, matchesSchema } from '../../src/ai/schemas';
import { SERIOUSNESS } from '../../src/domain/types';
import { strictSchemaProblems, toClaudeSchema } from '../../src/kit/llm/schema';

const ALLOWED_KEYWORDS = new Set(['type', 'properties', 'required', 'additionalProperties', 'items', 'enum']);

/** Walks a schema and returns every problem with strictness or keyword use. */
function strictProblems(schema: JsonSchema, path = '$'): string[] {
  const out: string[] = [];
  for (const k of Object.keys(schema)) if (!ALLOWED_KEYWORDS.has(k)) out.push(`${path}: keyword ${k}`);
  if (schema.type === 'object') {
    const props = (schema.properties ?? {}) as Record<string, JsonSchema>;
    if (schema.additionalProperties !== false) out.push(`${path}: additionalProperties is not false`);
    const req = [...((schema.required ?? []) as string[])].sort();
    if (JSON.stringify(req) !== JSON.stringify(Object.keys(props).sort())) out.push(`${path}: not every property is required`);
    for (const [k, s] of Object.entries(props)) out.push(...strictProblems(s, `${path}.${k}`));
  }
  if (schema.type === 'array') out.push(...strictProblems(schema.items as JsonSchema, `${path}[]`));
  return out;
}

describe('schemas', () => {
  it.each([
    ['screen', SCREEN_SCHEMA],
    ['extract', EXTRACT_SCHEMA],
    ['baseline', BASELINE_SCHEMA],
    ['careful', CAREFUL_SCHEMA],
  ])('%s is strict: additionalProperties false and every property required, at every level', (_n, schema) => {
    expect(strictProblems(schema)).toEqual([]);
  });

  // The synced kit's own check (rc1 refuses maxItems; On Notice's schemas use none), and its
  // Claude form leaves them unchanged, so the schema sent is the one PROMPT_HASH covers.
  it.each([
    ['screen', SCREEN_SCHEMA],
    ['extract', EXTRACT_SCHEMA],
    ['baseline', BASELINE_SCHEMA],
    ['careful', CAREFUL_SCHEMA],
  ])('%s passes the kit strict check and is sent as written', (_n, schema) => {
    expect(strictSchemaProblems(schema)).toEqual([]);
    expect(toClaudeSchema(schema)).toEqual(schema);
  });

  it('screen has the design 2.7 fields', () => {
    expect(Object.keys(SCREEN_SCHEMA.properties as object)).toEqual(['possibleSideEffect', 'quotes', 'reason']);
  });

  it('extract has the ExtractOutput fields and the seriousness enum', () => {
    const props = EXTRACT_SCHEMA.properties as Record<string, JsonSchema>;
    expect(Object.keys(props).sort()).toEqual(
      ['hearsay', 'outcomeOnly', 'patient', 'product', 'reactions', 'reporter', 'reporterView', 'seriousnessHints'].sort(),
    );
    const hint = (props.seriousnessHints!.items as JsonSchema).properties as Record<string, JsonSchema>;
    expect(hint.criterion!.enum).toEqual([...SERIOUSNESS]);
  });

  it('baseline answers yes or no only', () => {
    expect(matchesSchema(BASELINE_SCHEMA, { answer: 'yes' })).toBe(true);
    expect(matchesSchema(BASELINE_SCHEMA, { answer: 'maybe' })).toBe(false);
  });

  it('matchesSchema rejects missing, extra and wrongly typed fields', () => {
    const ok = { possibleSideEffect: true, quotes: [{ segmentId: 'desc', text: 'x' }], reason: 'r' };
    expect(matchesSchema(SCREEN_SCHEMA, ok)).toBe(true);
    expect(matchesSchema(SCREEN_SCHEMA, { ...ok, extra: 1 })).toBe(false);
    expect(matchesSchema(SCREEN_SCHEMA, { possibleSideEffect: true, quotes: [] })).toBe(false);
    expect(matchesSchema(SCREEN_SCHEMA, { ...ok, possibleSideEffect: 'true' })).toBe(false);
    expect(matchesSchema(SCREEN_SCHEMA, { ...ok, quotes: [{ segmentId: 'desc' }] })).toBe(false);
    expect(matchesSchema(SCREEN_SCHEMA, null)).toBe(false);
  });
});

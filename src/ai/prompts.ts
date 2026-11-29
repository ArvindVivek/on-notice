/**
 * The four prompts (design 2.7). The texts live in `promptText.ts` (no imports, so Check quality
 * can show them in the browser). `PROMPT_HASH` covers every system text and schema and is shown on
 * Check quality, so a changed prompt is visible next to its scores.
 */
import { createHash } from 'node:crypto';
import type { JsonSchema } from '../platform/kit';
import { BASELINE_SCHEMA, CAREFUL_SCHEMA, EXTRACT_SCHEMA, SCREEN_SCHEMA } from './schemas';
import { BASELINE_USER, CAREFUL_SYSTEM, EXTRACT_SYSTEM, SCREEN_SYSTEM } from './promptText';

export {
  BASELINE_USER,
  CAREFUL_PROMPT_TEXT,
  CAREFUL_SYSTEM,
  EXTRACT_SYSTEM,
  PLAIN_PROMPT_TEXT,
  SCREEN_SYSTEM,
} from './promptText';

export interface PromptPart {
  name: string;
  system: string;
  schema: JsonSchema;
}

/** Every prompt the app sends, in a fixed order. The baseline has no system text, so its user line stands in. */
export const PROMPT_PARTS: readonly PromptPart[] = [
  { name: 'dz.screen', system: SCREEN_SYSTEM, schema: SCREEN_SCHEMA },
  { name: 'dz.extract', system: EXTRACT_SYSTEM, schema: EXTRACT_SCHEMA },
  { name: 'dz.baseline', system: BASELINE_USER, schema: BASELINE_SCHEMA },
  { name: 'dz.careful', system: CAREFUL_SYSTEM, schema: CAREFUL_SCHEMA },
];

/** sha256 (hex) over the parts. Pure and stable: the same parts always give the same hash. */
export function hashPrompts(parts: readonly PromptPart[]): string {
  const h = createHash('sha256');
  for (const p of parts) h.update(JSON.stringify([p.name, p.system, p.schema]) + '\n');
  return h.digest('hex');
}

export const PROMPT_HASH: string = hashPrompts(PROMPT_PARTS);

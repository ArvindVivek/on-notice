/**
 * JSON schemas for the four AI calls (design 2.7). The kit needs strict schemas: every
 * object has `additionalProperties: false` and lists every property in `required`.
 * Only basic keywords (type, properties, required, additionalProperties, items, enum) are
 * used, so structured output accepts them (spike S6). Length limits are enforced in code,
 * never in the schema.
 */
import type { JsonSchema } from '../platform/kit';
import { SERIOUSNESS } from '../domain/types';

const str = { type: 'string' } as const;
const bool = { type: 'boolean' } as const;

function obj(properties: Record<string, JsonSchema>): JsonSchema {
  return { type: 'object', additionalProperties: false, required: Object.keys(properties), properties };
}

const quote = obj({ segmentId: str, text: str });
const detail = obj({ found: bool, quote: str, segmentId: str });

export const SCREEN_SCHEMA: JsonSchema = obj({
  possibleSideEffect: bool,
  quotes: { type: 'array', items: quote },
  reason: str,
});

export const EXTRACT_SCHEMA: JsonSchema = obj({
  patient: detail,
  reporter: detail,
  product: detail,
  reactions: { type: 'array', items: obj({ term: str, quote: str, segmentId: str }) },
  seriousnessHints: {
    type: 'array',
    items: obj({ criterion: { type: 'string', enum: [...SERIOUSNESS] }, quote: str, segmentId: str }),
  },
  reporterView: obj({ present: bool, quote: str, segmentId: str }),
  hearsay: bool,
  outcomeOnly: bool,
});

export const BASELINE_SCHEMA: JsonSchema = obj({ answer: { type: 'string', enum: ['yes', 'no'] } });

/** `startDate` and `startMessageId` are "" when the model gives none (strict schemas have no optional fields). */
export const CAREFUL_SCHEMA: JsonSchema = obj({
  possibleSideEffect: bool,
  startDate: str,
  startMessageId: str,
  quotes: { type: 'array', items: quote },
});

/**
 * Checks a value against the small schema subset above. The kit adapter validates too;
 * this second check keeps a malformed answer from reaching the rules (it fails toward
 * flagging on screen). Also used by scripts/local-llm.ts.
 */
export function matchesSchema(schema: JsonSchema, value: unknown): boolean {
  const en = schema.enum as unknown[] | undefined;
  if (en && !en.includes(value)) return false;
  switch (schema.type) {
    case 'string':
      return typeof value === 'string';
    case 'boolean':
      return typeof value === 'boolean';
    case 'array': {
      if (!Array.isArray(value)) return false;
      const items = schema.items as JsonSchema | undefined;
      return items ? value.every((v) => matchesSchema(items, v)) : true;
    }
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
      const props = (schema.properties ?? {}) as Record<string, JsonSchema>;
      const rec = value as Record<string, unknown>;
      const required = (schema.required ?? []) as string[];
      if (!required.every((k) => k in rec)) return false;
      if (schema.additionalProperties === false && Object.keys(rec).some((k) => !(k in props))) return false;
      return Object.entries(props).every(([k, s]) => !(k in rec) || matchesSchema(s, rec[k]));
    }
    default:
      return false;
  }
}

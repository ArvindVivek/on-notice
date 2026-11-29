/**
 * A minimal local `LlmProvider` for scripts (prompt tuning in WP5, `eval:local` in WP14).
 * It calls the Messages API with fetch and structured output, never forces tool_choice,
 * sets `output_config.effort` on every call, maps a refusal to `refused`, validates the
 * JSON again in code and retries once on an invalid answer.
 *
 * Safety:
 * - The key comes from ANTHROPIC_API_KEY, or else from the hackathon kit's .env file. It is
 *   never printed, logged or written anywhere.
 * - Token caps: a call that could push the running totals past `maxTokensIn` or
 *   `maxTokensOut` is not sent and returns `cap_reached`.
 * - After `maxRejects` HTTP 4xx rejections (a wrong model id or request shape), every
 *   later call returns `provider_error` without a request, so a bad shape is not retried.
 */
import { readFileSync } from 'node:fs';
import type { LlmProvider } from '../src/kit';
import type { LlmRequest, LlmResult } from '../src/platform/kit';
import { matchesSchema } from '../src/ai/schemas';

const API_URL = 'https://api.anthropic.com/v1/messages';
const API_VERSION = '2026-10-21';
const ENV_FILE = '/Users/arvind/Documents/Hackathons/hackathon-kit/.env';

export const LOCAL_MODELS = { fast: 'claude-haiku-5-5', smart: 'claude-sonnet-5-5' } as const;

/** USD per million tokens [input, output]. */
const PRICES: Record<string, [number, number]> = {
  'claude-haiku-5-5': [0.1, 0.5],
  'claude-sonnet-5-5': [2, 10],
};

export interface LocalLlmOptions {
  maxTokensIn?: number;
  maxTokensOut?: number;
  /** Stop sending after this many HTTP 4xx rejections. */
  maxRejects?: number;
  timeoutMs?: number;
  models?: { fast: string; smart: string };
}

export interface LocalLlmTotals {
  calls: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  rejects: number;
  errors: string[];
}

export interface LocalLlm extends LlmProvider {
  readonly totals: LocalLlmTotals;
}

function loadKey(): string {
  const fromEnv = process.env.ANTHROPIC_API_KEY;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  let text = '';
  try {
    text = readFileSync(ENV_FILE, 'utf8');
  } catch {
    throw new Error('No ANTHROPIC_API_KEY in the environment and the kit .env file could not be read.');
  }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.*)$/.exec(line);
    if (m) {
      const v = m[1]!.trim().replace(/^(['"])(.*)\1$/, '$2');
      if (v) return v;
    }
  }
  throw new Error('ANTHROPIC_API_KEY was not found in the environment or the kit .env file.');
}

/** A rough, high estimate of input tokens, used only to stop before a cap. */
function estimateIn(req: LlmRequest): number {
  return Math.ceil((req.system.length + req.user.length + JSON.stringify(req.schema).length) / 3) + 50;
}

interface ApiResponse {
  model?: string;
  stop_reason?: string;
  content?: { type: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number; cache_creation_input_tokens?: number; cache_read_input_tokens?: number };
  error?: { type?: string; message?: string };
}

export function createLocalLlm(opts: LocalLlmOptions = {}): LocalLlm {
  const key = loadKey();
  const models = opts.models ?? LOCAL_MODELS;
  const maxIn = opts.maxTokensIn ?? Infinity;
  const maxOut = opts.maxTokensOut ?? Infinity;
  const maxRejects = opts.maxRejects ?? 2;
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const totals: LocalLlmTotals = { calls: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, rejects: 0, errors: [] };
  // Tokens held by calls in flight, so parallel calls cannot jointly overshoot a cap.
  let heldIn = 0;
  let heldOut = 0;

  async function attempt(req: LlmRequest, model: string): Promise<
    | { kind: 'ok'; data: unknown; model: string; tokensIn: number; tokensOut: number }
    | { kind: 'invalid' | 'refused'; tokensIn: number; tokensOut: number }
    | { kind: 'fail'; reason: 'timeout' | 'provider_error' }
  > {
    const body: Record<string, unknown> = {
      model,
      max_tokens: req.maxOutputTokens,
      messages: [{ role: 'user', content: req.user }],
      output_config: { format: { type: 'json_schema', schema: req.schema }, effort: req.tier === 'fast' ? 'low' : 'medium' },
      // Haiku allows thinking off at effort high or below; Sonnet rejects `disabled`, so it thinks only between tools (none here).
      thinking: req.tier === 'fast' ? { type: 'disabled' } : { type: 'between_tools' },
    };
    if (req.system) body.system = req.system;
    let res: Response;
    try {
      res = await fetch(API_URL, {
        method: 'POST',
        headers: { 'x-api-key': key, 'anthropic-version': API_VERSION, 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const name = (e as { name?: string }).name;
      if (name === 'TimeoutError' || name === 'AbortError') return { kind: 'fail', reason: 'timeout' };
      totals.errors.push(`network: ${(e as Error).message}`);
      return { kind: 'fail', reason: 'provider_error' };
    }
    totals.calls++;
    const json = (await res.json().catch(() => ({}))) as ApiResponse;
    if (!res.ok) {
      const msg = `HTTP ${res.status} ${json.error?.type ?? ''}: ${json.error?.message ?? ''}`.trim();
      totals.errors.push(msg);
      console.error(`[local-llm] ${req.job}: ${msg}`);
      if (res.status >= 400 && res.status < 500 && res.status !== 429) totals.rejects++;
      return { kind: 'fail', reason: 'provider_error' };
    }
    const u = json.usage ?? {};
    const tokensIn = (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0);
    const tokensOut = u.output_tokens ?? 0;
    const used = json.model ?? model;
    const price = PRICES[model] ?? [0, 0];
    totals.tokensIn += tokensIn;
    totals.tokensOut += tokensOut;
    totals.costUsd += (tokensIn * price[0] + tokensOut * price[1]) / 1e6;
    if (json.stop_reason === 'refusal') return { kind: 'refused', tokensIn, tokensOut };
    if (json.stop_reason === 'max_tokens') return { kind: 'invalid', tokensIn, tokensOut };
    const text = (json.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return { kind: 'invalid', tokensIn, tokensOut };
    }
    if (!matchesSchema(req.schema, data)) return { kind: 'invalid', tokensIn, tokensOut };
    return { kind: 'ok', data, model: used, tokensIn, tokensOut };
  }

  return {
    totals,
    async generateJSON<T>(req: LlmRequest): Promise<LlmResult<T>> {
      const model = models[req.tier];
      const started = Date.now();
      let tokensIn = 0;
      let tokensOut = 0;
      for (let i = 0; i < 2; i++) {
        if (totals.rejects >= maxRejects) return { ok: false, reason: 'provider_error' };
        const needIn = estimateIn(req);
        const needOut = req.maxOutputTokens;
        if (totals.tokensIn + heldIn + needIn > maxIn || totals.tokensOut + heldOut + needOut > maxOut) {
          return { ok: false, reason: 'cap_reached' };
        }
        heldIn += needIn;
        heldOut += needOut;
        let r: Awaited<ReturnType<typeof attempt>>;
        try {
          r = await attempt(req, model);
        } finally {
          heldIn -= needIn;
          heldOut -= needOut;
        }
        if (r.kind === 'fail') return { ok: false, reason: r.reason };
        tokensIn += r.tokensIn;
        tokensOut += r.tokensOut;
        if (r.kind === 'refused') return { ok: false, reason: 'refused' };
        if (r.kind === 'ok') {
          const price = PRICES[model] ?? [0, 0];
          return {
            ok: true,
            data: r.data as T,
            usage: {
              provider: 'claude',
              model: r.model,
              tokensIn,
              tokensOut,
              costUsd: (tokensIn * price[0] + tokensOut * price[1]) / 1e6,
              cached: false,
              ms: Date.now() - started,
            },
          };
        }
        // Invalid: retry once.
      }
      return { ok: false, reason: 'invalid_output' };
    },
  };
}

/**
 * Env reading and cap values. Every cap says why it has that value (CLAUDE.md rule).
 * Pure: reads `process.env` only when a getter is called, so tests can set it.
 */

/**
 * Daily token cap per install, read by the kit's caps inside generateJSON (C5). Set as
 * a Forge variable `LLM_DAILY_TOKENS_PER_INSTALL=400000` instead of the kit default of
 * 150,000, because a judge who clicks "Run it on this site" (about 220,000 tokens), runs
 * one 40-request sweep (about 60,000) and writes a few tickets of their own must still
 * fit in one day (design 2.8). Seeding spends none of it. The app never enforces this
 * itself: `applyKitEnvDefaults` (called by src/runtime.ts) puts it into the variable the
 * kit reads, so a missed `forge variables set` still gives 400,000. A Forge variable set
 * by the owner always wins.
 */
export const LLM_DAILY_TOKENS_PER_INSTALL = 400_000;

/** Fills in the kit variables On Notice sets differently from the kit, only where unset. */
export function applyKitEnvDefaults(env: Record<string, string | undefined> = process.env): void {
  if ((env.LLM_DAILY_TOKENS_PER_INSTALL ?? '').trim() === '') {
    env.LLM_DAILY_TOKENS_PER_INSTALL = String(LLM_DAILY_TOKENS_PER_INSTALL);
  }
}

/**
 * Global monthly spend cap (kit default). About 160 full judge sessions at the
 * smart-tier worst case; the Console workspace spend limit is the second stop.
 */
export const LLM_MONTHLY_USD_GLOBAL = 40;

/**
 * Most requests one sweep checks. 200 screens are about 240,000 tokens, which with the
 * extracts still fits one day's cap only if nothing else ran, so the sweep stops at 200
 * and says so rather than starving the panel (design 2.8).
 */
export const SWEEP_MAX_REQUESTS = 200;

/** One sweep per hour per site, so a double click or a curious judge cannot drain the day's cap. */
export const SWEEP_MIN_INTERVAL_MS = 60 * 60 * 1000;

/** Screen output budget: 3 short quotes plus a 200-character reason fit in about 250 tokens; 600 leaves headroom. */
export const SCREEN_MAX_OUTPUT_TOKENS = 600;

/** Extract output budget: four details, a few reactions and hints fit in about 400; 1,500 covers long threads. */
export const EXTRACT_MAX_OUTPUT_TOKENS = 1500;

/** Baseline answers one word in a one-field object. */
export const BASELINE_MAX_OUTPUT_TOKENS = 50;

/** Careful baseline: a date, a message id and up to a few quotes. */
export const CAREFUL_MAX_OUTPUT_TOKENS = 800;

/** Screen quotes shown at most (design 2.7: "1 to 3 short quotes"). Extra quotes are cut in code. */
export const SCREEN_MAX_QUOTES = 3;

/** Screen reason length shown at most (design 2.7). Longer reasons are cut in code. */
export const SCREEN_MAX_REASON_CHARS = 200;

/** On-site eval runs per set per UTC day; the kit's canRerun enforces it (first run plus one re-run). */
export const EVAL_RUNS_PER_DAY = 2;

/** The kit seed tag on every sample object and dz_case row, so Remove sample data deletes only what it made (design 2.6). */
export const SAMPLE_SEED_TAG = 'dz-sample';

/** The Jira label on sample requests. Triggers skip it; the Sweep finds it. */
export const SAMPLE_LABEL = 'dz-sample';

/**
 * The made-up Calder & Finch products (design 4), shared by the default settings (WP7),
 * the seed file (WP4) and the eval runner (WP14), so all three name products the same way.
 * "the purple gummies" is added beyond design 4: design 5.2's T7 example names it, and the
 * nickname list is what lets the product detail be found from it.
 */
export const SAMPLE_PRODUCTS: ReadonlyArray<{ name: string; nicknames: readonly string[] }> = [
  { name: 'Restwell Sleep Gummies', nicknames: ['Restwell', 'the gummies', 'sleep gummies', 'the purple gummies'] },
  { name: 'Pollenward Allergy 24', nicknames: ['Pollenward', 'the allergy pills'] },
  { name: 'Fernlight Retinol Night Serum', nicknames: ['Fernlight', 'the serum'] },
];

/** Which extract tier to use (env `LLM_TIER_EXTRACT`): 'fast' by default (cost, design 2.8); 'smart' only if the eval shows fast fails the traps. */
export function extractTier(): 'fast' | 'smart' {
  return process.env.LLM_TIER_EXTRACT === 'smart' ? 'smart' : 'fast';
}

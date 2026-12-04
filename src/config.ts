/**
 * Env reading and cap values. Every cap says why it has that value (CLAUDE.md rule).
 * Pure: reads `process.env` only when a getter is called, so tests can set it.
 */

/**
 * Daily token cap per install, read by the kit's caps inside generateJSON (C5). On Notice gives
 * the kit 400,000 through `init({ dailyTokens })` (src/runtime.ts) instead of the kit default of
 * 150,000, because a judge who clicks "Run it on this site" (about 220,000 tokens), runs
 * one 40-request sweep (about 60,000) and writes a few tickets of their own must still
 * fit in one day (design 2.8). Seeding spends none of it. The app never enforces this
 * itself. A Forge variable `LLM_DAILY_TOKENS_PER_INSTALL` set by the owner always wins.
 */
export const LLM_DAILY_TOKENS_PER_INSTALL = 400_000;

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

/**
 * The hourly recheck (src/triggers/recheck.ts) screens at most this many waiting requests
 * per run. 25 an hour clears a day's backlog of a small team in a few hours and keeps one
 * run far inside the 300 s job budget.
 */
export const RECHECK_MAX_PER_RUN = 25;

/**
 * What the recheck counts per request before it starts one: a screen is about 1,200
 * tokens (see SWEEP_MAX_REQUESTS), and a flagged one adds an extract. Rounded up so a run
 * stops early, never past the cap.
 */
export const RECHECK_TOKENS_PER_REQUEST = 3_000;

/**
 * Tokens the recheck never spends: a quarter of the daily cap stays for new messages and
 * Check now clicks that arrive after the reset, so a backlog cannot starve the panel.
 */
export const RECHECK_RESERVE_TOKENS = 100_000;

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

/**
 * On-site eval runs per set per UTC day, given to the kit's init() and enforced by its canRerun.
 * One, because one run is about 220,000 of the 400,000 daily tokens: a second would leave too
 * little for the judge's own tickets.
 */
export const EVAL_RUNS_PER_DAY = 1;

/**
 * Tries the kit gives one job step (its JOB_MAX_ATTEMPTS, retries 30 s then 120 s later). The kit
 * does not export it. A screen or extract that gets `provider_error` before the last try throws
 * so the kit tries again: since kit v0.2.0 the kit answers `provider_error` when its spend lock
 * stays busy (v0.1.x said `cap_reached`), and a Sweep's 40 parallel screens made a third of them
 * lose that race live (cg26-build, 2026-12-03; again 6 of them on 2026-12-04 09:15 UTC). Only the
 * last try records "not checked".
 */
export const KIT_JOB_ATTEMPTS = 3;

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

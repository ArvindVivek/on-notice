# On Notice: build status

Updated Sat, Nov 28, 2026. This is the offline core: every work package that needs neither the
shared kit runtime nor a live Atlassian site. The repo is local only (no remote, nothing pushed).

## Gate

`npm run gate:offline` (sync-kit check, test, smoke, typecheck, lint, build) after the kit rc1
integration, on `/opt/homebrew/bin/node` v23.6.1 (Sat, Nov 28, 2026). Exit code 0.

- Kit: "The vendored kit ... is clean" (`src/kit/KIT_VERSION` is `v0.1.0-rc1`, kit commit 8fc8a7f)
- Tests: 744 passed, 3 skipped (747); files 57 passed, 1 skipped (58), and 58 test files are on
  disk. The skipped file is the live check (`test/live/kitLive.test.ts`, needs `DZ_LIVE_CHECK=1`).
- Smoke: "smoke: 10/10 checks ok" (acceptance checks 1 to 6 and 8 to 11)
- Typecheck: backend and both UIs clean. Lint: 0 warnings. Build: panel and home bundles built.
- Screens: `node static/panel/scripts/screens.mjs` recaptured `docs/screens/`; the kit's limits
  line now ends "Resets at midnight UTC."

The full `npm run gate` still waits on its last step, `forge lint`, which needs the Forge CLI login.

## Live kit check (Sat, Nov 28, 2026)

`DZ_LIVE_CHECK=1 npx vitest run test/live`: 3/3, through `src/runtime.ts` (the real kit bound), the
caps and the kit's `claude.ts` adapter on `api.anthropic.com`. Only Forge KVS, SQL and fetch are faked.

- screen H1 (hospital stay): flagged, not fail-safe, 2 verified quotes, 0 dropped (claude-haiku-5-5).
- screen O1 (order question): not flagged.
- extract H1: patient "it's my husband, 64", product "the gummies", reaction "woke up with hives
  all over"; reporter not found by the model (the app fills it as "the customer who sent this request").
- The kit counted 6,188 tokens against `dailyLimit` 400,000; the key was in no log line. Cost about $0.01.

## Work packages done

| WP | What | Notes |
| --- | --- | --- |
| WP0 | Scaffold, frozen contracts, platform adapters, fakes | `src/platform/*` adapters over `src/kit.d.ts`; `test/fakes/` |
| WP1 | Clock and US federal holidays 2026 to 2027 | Throws `HolidayTableExpired` outside the table |
| WP2 | Quote verifier and rules engine | Pure, no AI |
| WP3s, WP3a, WP3b | Scenarios, golden (100) and tuning (30) sets, independent label review | Labels hash frozen before any prompt: `24c2880b...a0ce` |
| WP4 | 40 sample requests and the idempotent seeder | |
| WP5 | Screen, extract, plain and careful prompts with offline guards | Tuned on `eval/tuning.json` only; `PROMPT_HASH` `fb94650f...e117` (round 4, recall fix) is pinned in a test |
| WP6 | Jira adapters: segments, replies, issue properties | |
| WP7 | Store: cases, audit (INSERT-only), eval runs, settings | |
| WP8 | Screen, extract and sweep jobs; issue and comment triggers | Wired into `src/index.ts`; triggers use `ignoreSelf` |
| WP9 | Rovo actions and agent prompt | Both GET actions inside `runInRovoAction`; a cached case needs no AI call; a timeout or AI failure answers "not safe to close" |
| WP10 | Panel and home resolvers | `@forge/resolver` is wrapped in `src/platform/resolver.ts`; Check quality reads the bundled reference with no AI call |
| (fix) | Row ids fit `id VARCHAR(36)` | `rowId()` in `src/store/sqlValues.ts`; `${jobId}:action` would overflow with UUID job ids |
| WP12s, WP12 | Global page shell; Cases, Sweep and Settings pages | Tested against mocks; no screenshots yet |
| WP13 | Check quality page | Shows the real prompt texts from `src/ai/promptText.ts` |
| WP14 | Eval scorer, `dz.eval` job, local runner | |
| WP15 | Handoff summary and follow-up draft | |
| WP18 | Limits line check and copy audit | `node scripts/check-limits-line.mjs` |
| WP19s | Offline smoke test | `scripts/smoke-offline.ts`; the fake model fails on an unknown prompt hash |
| (fix) | Panel limit state | AI off or capped now shows `state: 'limit'` (a KVS mark from the screen job), not "Not checked yet" |
| (fix) | Days left before seriousness is decided | Counted from the "if serious" date, so a fresh sweep puts past-due cases first |

Stubs on purpose: WP11 (issue panel, the hero) and WP17 (final polish) are left to Main for the
Fable passes. `static/panel` is still the WP0 stub.

## The reference run (current: blind golden v2, after the recall fix)

After the recall fix, Main promoted the blind v2 set to `eval/golden.json` (100 tickets: 36 cases,
24 near-misses, 40 ordinary; written by a separate agent, never opened by the tuner). The v1 set
and its hash are kept as `eval/golden-v1.json` and `eval/LABELS-v1.sha256`. Only `setId` was
changed from "golden-v2" to "golden"; the new hash is in `eval/LABELS.sha256`. Run on Sat, Nov 28,
2026 with prompts `fb94650f`: 343 calls, 436,746 tokens in, 22,917 out, about $0.06.

| Golden v2, 100 tickets | Found | False alarms (64 negatives) | Start date right | Quotes in the text | Traps wrongly cleared |
| --- | --- | --- | --- | --- | --- |
| On Notice | 35/36 | 2 | 31/36 | 168/168 | 1/11 |
| Plain prompt | 34/36 | 5 | cannot give a date | no quotes | 2/11 |
| Careful prompt | 32/36 | 0 | 25/36 | 72/72 | 2/11 |

On Notice now finds more cases than the plain prompt, with fewer false alarms, and is the only
prompt that dates cases and verifies every quote. The trap table marks T1 (patient named only in a later message) and T3 (outcome only) as misses for On Notice; 1 of 11 traps was wrongly cleared. Full detail is in `eval/reference-result.json`.

## The first reference run (golden v1, old prompts; history)

`npm run eval:local -- --set golden --write-reference` on Sat, Nov 28, 2026, with the labels hash
matched and the fast model for every prompt. 317 calls, 340,110 tokens in, 15,292 out, about
$0.04 (about $0.06 in total with WP5's tuning).

| | Found | False alarms | Start date right | Quotes in the text | Traps wrongly cleared |
| --- | --- | --- | --- | --- | --- |
| On Notice | 16/20 | 0 | 14/20 | 72/72 | 2/11 |
| Plain prompt | 19/20 | 0 | cannot give a date | no quotes | 1/11 |
| Careful prompt | 13/20 | 0 | 8/20 | 22/22 | 5/11 |

On Notice misses T3 (outcome only, no reaction described) and T7 (product named only by its
nickname). **The plain prompt finds more cases (19 against 16).** On Notice's edge is the start
date, verified quotes and the traps, not recall. Retuning on the golden set is not allowed, so
any recall fix must be tuned on `eval/tuning.json` (or a new tuning set), and then needs a fresh
golden set or a stated note that the reference was rerun after tuning.

## The recall fix (round 4, tuning set only)

Tuned on `eval/tuning.json`, grown from 30 to 44 tickets (t-031 to t-044, listed in
`eval/REVIEW.md` under "Tuning additions"). The golden files were not opened or run. The
reference result above is from the old prompts (`30c42dc2`) and is now stale: Main reruns it on
golden-v2.

| Tuning set, 44 tickets | Found | False alarms (31 negatives) | Start date right | Quotes in the text | Traps wrongly cleared |
| --- | --- | --- | --- | --- | --- |
| On Notice before (`30c42dc2`) | 10/13 | 0 | 10/13 | 49/49 | 1/11 |
| On Notice after (`fb94650f`, three runs with the product fallback, the last on the final code) | 13/13 | 0 | 13/13 | 60/60 to 61/61 | 0/11 |
| Plain prompt (each run) | 12/13 | 0 | cannot give a date | no quotes | 1/11 |

Root causes, each seen in a per-ticket run before the fix:
- t-031 (outcome only): the screen said "no health effect is described"; it had no outcome-only rule.
- t-032 (outcome only): the screen flagged it, but the eval's flag rule needed a verified reaction,
  and an outcome-only report has none by definition.
- t-037 (agent call note): the prompts and the code (`keepVerifiedQuotes`, `cleanExtract`) treated
  agent messages as never evidence, although `rules.ts` and design 2.6 accept them.
- t-034 in round 4a (nickname; two runs before the product fallback, start date 12/13): the product quote did not verify, so the product detail and the
  start date were lost.

What changed:
1. Screen prompt: an outcome-only rule (a death, a hospital, ER or ICU stay, or a pregnancy or birth
   problem in someone who used a product counts), misspellings count, and a death or hospital stay
   not linked to a product does not. Extract prompt: health words used as a figure of speech are not
   reactions, and an unlinked death or hospital stay is not outcome only.
2. Agent call notes are evidence in the prompts and in code (app messages never are).
3. `src/ai/aliases.ts` (code, no AI): the product alias table (brand words with a spelling allowance,
   split brands, form words such as "tabs"), and the recall net. The net turns a screen "no" into a
   flag when a customer or agent message names a body outcome and a message names a product.
   `withProductFallback` (`src/ai/extract.ts`) uses the first product mention code finds when the
   model's product quote is missing or not in the text.
4. Eval flag rule (`summarizeDayZero`): an outcome-only request with a verified seriousness quote is
   flagged without a reaction, and a failed extract after a flag stays flagged, as in the app.

Spend: about $0.10 in total for this fix (seven tuning runs at about $0.013 to $0.015 each, plus two per-ticket
runs).

## Kit rc1 findings (every way the real kit differed from contract.md or from our stand-ins)

The kit `v0.1.0-rc1` is synced into `src/kit/` and bound in `src/runtime.ts`; every "Waiting on
the kit" item is resolved below. Nothing in the kit was edited.

1. **Daily cap default is 150,000** (contract), not On Notice's 400,000. Fix: `applyKitEnvDefaults()`
   (`src/config.ts`) sets `LLM_DAILY_TOKENS_PER_INSTALL=400000` at load when the Forge variable is
   unset or blank, and never overrides a value the owner set. Test: `test/index.test.ts`.
2. **No Use AI setter.** rc1 has no `getAiEnabled`/`setAiEnabled`; AI is off only through the
   `LLM_PROVIDER=off` Forge variable and a redeploy. Settings now shows the switch read-only from
   `kit.limits` (`aiOn`) with "Only the person who installed On Notice can change this."
3. **No backend `limits()` export.** Only the `kit.limits` resolver (and internal `readLimits`).
4. **`strictSchemaProblems` refuses `maxItems`, `schemaMismatches` enforces `maxLength`/`maxItems`.**
   On Notice's four schemas use neither; a test runs the kit's own check and `toClaudeSchema` on each
   (no change, so the schema sent is the one `PROMPT_HASH` covers). No stripped copies needed.
5. **`@forge/llm` is imported by the barrel** and cannot load outside Forge: vitest aliases it to
   `test/fakes/kit/forgeLlmModule.ts`. sync-kit does not vendor the kit's test fakes; they are
   copied into `test/fakes/kit/`.
6. **The kit UI calls `@forge/bridge` directly**, not our `invoke`. Tests alias `@forge/bridge` to
   `test/fakes/forgeBridge.ts`, which answers through `setInvoke`. Per-file bridge mocks without
   `invoke` crashed the kit LimitsLine (80 React errors) and were removed.
7. **`ensureComment` options** are `{ visibility?: 'public' | 'internal'; as?: 'app' | 'user' }`.
   Our `{ visibility: 'public' }` matches; tsc checks it against the real kit types.
8. **`kit_seed_object`** has `id, seed_tag, product, type, external_key, object_id, parent_key, seq,
   created_at`. Our queries use only columns that exist; the fakes now use the kit's exact DDL,
   and a test fails if it drifts.
9. **LimitsLine copy** is "AI used today: X of Y sample tokens. Resets at midnight UTC." The panel
   uses the kit component; On Notice's own "Triage aid ..." line stays above it.
10. **LoadingState** uses `@atlaskit/skeleton` (no `.kit-skeleton-bar`); **JobProgress** shows the
    job's own `ctx.progress` message, "Getting started" before the first poll, and "Step N of M"
    only from step 1. Pinned in `test/home/job-progress.test.tsx`.
11. **Eval hashes use different formulas from the reference file.** Kit `labelsHash` = sha256 of
    the labels as canonical JSON; reference = sha256 of the `golden.json` bytes (`eval/LABELS.sha256`).
    Kit `promptHash` = sha256 of the sorted set of per-call `sha256(model + system + schema)`;
    reference = `PROMPT_HASH`. They never match as strings; both fingerprint the same frozen files.
    The Quality page shows only the reference hashes. **Defect fixed:** the eval job passed an empty
    run per ticket as the kit "label", so on-site `labelsHash` hashed only the ticket ids; it now
    passes the real labels (`evalItems`, `src/jobs/evalJob.ts`), pinned in `test/eval/kitHashes.test.ts`.

## Waiting on a site or account

- Spikes S0 to S6 (S0 agent deploy, S2, S3 timeline, S5 Automation calling `screen-request`).
- `forge lint`, deploy, install, Rovo, and Forge variables (owner commands, build-plan section 10).
- Service desk request type ids (`servicedeskapi`), and issue-link navigation out of the iframe.
- Confirm the sentence about Anthropic not training on API data before it ships in copy.
- UI screenshots, light and dark, of every screen (none taken; nothing has run in Jira).

## Contract and plan notes found during the build

- `loadSegments` returns no issue key, so the `dz.screen` payload carries `{ issueId, issueKey }`.
- Forge events may lack labels: the trigger then makes one GET `?fields=project,labels`. The
  app-comment skip relies on `author.accountType`.
- `HolidayTableExpired` fails the extract job and the case stays "possible" (fails toward flagging).
- A new case stores an empty segments hash, so a capped extract is retried.
- `provider_error` and `cap_reached` leave a request "Not checked yet"; a timeout retries.
- The trap table leaves out T5. T7 and T8 are n/a for both baselines; T1 is n/a for the plain prompt.
- The eval and the app count "flagged" differently. The eval needs a verified reaction (or, for
  outcome only, a verified seriousness quote). The app makes a case on every screen flag and shows
  `needs-details` when no reaction verifies. So the recall net can add in-app `needs-details` cases
  that the eval never counts as false alarms: offline, the net alone fires on 2 of 31 tuning
  negatives (t-038 planned surgery, t-044 an unrelated death) and on 0 of 34 seed negatives.
- A not-a-case request whose thread names a body outcome and a product is flagged again by the net
  on every new message, so it re-runs the extract each time (rules rule 5 keeps it not-a-case unless
  a new verified reaction arrives). The real screen model would usually flag such a thread anyway.
- `src/ai/promptText.ts` holds the prompt texts with no imports, so the browser bundle can show
  them; `src/ai/prompts.ts` uses `node:crypto` and cannot be imported there.
- Design 3.3 gives a shorter limits text for the Rovo output; the code uses the full limits line.
  The Rovo output also adds `reason` and `checkedAt` keys.
- Rovo `reviewLink` is relative (no site base URL offline). The caller comes from
  `context.principal.accountId`; spike S5 must confirm that path.
- `loadSegments` returns no issue id, so a fresh Rovo flag makes one extra read.
- The kit's job id format is unknown. If it is a UUID, the old `${jobId}:flagged` audit id is 44
  characters and the `VARCHAR(36)` column rejects it (inferred, not seen: the fake uses `job-N`).
  Row ids are now hashed to 36 characters and checked on insert.
- `src/index.ts` cannot load offline (it imports `./runtime`), so the smoke test calls the
  handlers directly; the export wiring itself is covered only by typecheck until the kit syncs.
- Smoke check 8: the fake `canRerun` allows two runs a day, so the smoke runs the eval twice
  (a minute apart) before the refusal. The limit mark uses the UTC day as the cap's window;
  confirm the kit's reset time.
- The panel's "checking" state shows only for a manual check (KVS `dz:checking:<issueKey>`).
  `confirmCase` refuses a case already closed as not a case. On demo-timeline data, days in
  review count from the shifted date.
- Earlier plan problems: "the purple gummies" missing from the design, the summary column missing
  from `dz_case`, `sampleDates` missing from settings, `render: native` on a Custom UI panel, the
  agent prompt resource name differs between documents, the egress `category: ai` question,
  design 2.5's `addBusinessDays` signature, g-044's review time cannot be shown in its text, the
  key path differs between CLAUDE.md and the brief, and `npm audit` reports 11 vulnerabilities.

## Next

1. WP11 (Fable): the issue panel, against `PanelApi` and `panelHandlers`, including the
   `limit` state and the "Due ... if serious" line.
2. WP16: judge guide draft.
3. Kit synced (rc1). Re-sync at `v0.1.0`, then the full `npm run gate` (needs `forge lint`) and the owner unlock list.
4. WP17 (Fable): final polish, then WP19 screenshots once a site exists.

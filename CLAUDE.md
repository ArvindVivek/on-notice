# On Notice: operating manual

**docs/build-plan.md is the source of truth** for scope, order, work packages, acceptance checks and cuts. `docs/design.md` explains behavior. `docs/research.md` holds every source. If this file and the build plan disagree, the build plan wins; fix this file in the same change.

## What it is

On Notice is a Forge app for Jira Service Management. It reads support requests, flags possible side-effect reports, and shows a verified quote for each of the four details a valid report needs: patient, reporter, reaction and product. It starts the legal clock at the message where the last detail arrived. It never lets "the customer thinks it's unrelated" clear a case, and it allows "confirmed missing" only after a logged follow-up. A Rovo agent plus two GET actions give other agents and Automation a pre-close check. The entry is Codegeist 2026: Specialized Industries, plus the Best Rovo Agent bonus.

## Stack

- Forge (Node.js 22 runtime) with TypeScript. Custom UI uses React, Vite and Atlaskit in `static/panel` and `static/home`.
- Storage:
  - Forge SQL for the `dz_` tables (the `kit_` tables are the kit's);
  - Forge KVS for settings and rate-limit keys;
  - issue properties for JQL.
- AI goes through the shared kit's `LlmProvider` (`src/kit/`). The defaults are `claude-haiku-5-5` (fast) and `claude-sonnet-5-5` (smart), called on `api.anthropic.com` with structured output. `LLM_PROVIDER=forge-llm` switches the provider; it is off by default.
- Tests use Vitest and React Testing Library. Lint uses ESLint flat config.

## Commands

| Command | What it does |
| --- | --- |
| `npm test` | Vitest, all tests |
| `npm run typecheck` | tsc for the backend and both UIs |
| `npm run lint` | ESLint |
| `npm run build` | Vite builds `static/panel/dist` and `static/home/dist` |
| `npm run smoke` | Offline smoke test: acceptance checks 1 to 6 and 8 to 11 through the real handlers with fakes, no network (WP19s) |
| `forge lint` | Checks the manifest and permissions (whether it needs a login is unverified; kit contract C16) |
| `npm run gate` | `node scripts/sync-kit.mjs --check`, then test, smoke, typecheck, lint, build and `forge lint`, in order. **Must pass with real counts before any milestone is called done** |
| `npm run gate:offline` | The same gate without `forge lint` (no login needed) |
| `DZ_LIVE_CHECK=1 npx vitest run test/live` | One live kit check: screen and extract on two sample requests (about $0.01) |
| `npm run eval:local -- --set tuning` | Prompt tuning against the real API (needs `ANTHROPIC_API_KEY` in the shell environment; owner unlock) |
| `npm run eval:local -- --set golden --write-reference` | The one reference run. Refuses unless `eval/LABELS.sha256` matches |
| `node "/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit/scripts/sync-kit.mjs" --to "/Users/arvind/Documents/Hackathons/Codegeist 2026/on-notice" --tag v0.1.0-rc1` | First kit sync; also copies the kit's script into `scripts/sync-kit.mjs` (never write our own) |
| `node scripts/sync-kit.mjs --from "/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit" --tag v0.2.2` | Later syncs into `src/kit/`; writes `src/kit/KIT_VERSION` |
| `node scripts/sync-kit.mjs --check` | Exits 1 if anything in `src/kit/` changed since the sync (first gate step) |
| `node scripts/check-limits-line.mjs` | Proves the limits line is on every screen and Rovo answer |

**Cloud commands** run only through the planning repo's wrapper: `"/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/scripts/forge.sh" "<repo dir>" deploy -e development --non-interactive` (also `lint`, `logs`, `install`, `variables`). Never call `forge` directly and never run `forge login`. Deploy, install and variables were unlocked by the owner on Dec 3, 2026. Live helpers: `node scripts/live/jira.mjs` (REST calls on cg26-build) and `node scripts/live/browse.mjs <steps.json>` (the signed-in Chrome profile, headless; clicks by role, text or `selector`).

## Layout

- `manifest.yml`: modules. Run `forge lint` after every change.
- `src/index.ts`: handler exports only.
- `src/config.ts`: env reading and cap values. Every cap carries a comment saying why.
- `src/domain/`: pure logic, no I/O.
  - `types.ts` and `api.ts`: **frozen contracts**.
  - `clock.ts` and `holidays.ts`.
  - `quotes.ts` and `rules.ts`.
  - `summary.ts` and `followup.ts`.
- `src/ai/`: prompts, schemas, and the screen, extract and baseline calls.
- `src/jira/`: segments, comments, properties and fields.
- `src/store/`: migrations, cases, the audit (append-only), eval runs and settings.
- `src/jobs/`, `src/triggers/`, `src/resolvers/` and `src/rovo/`.
- `src/kit/`: **synced from the shared kit; never edit**.
- `seed/requests.json`: 40 made-up requests for "Calder & Finch Consumer Health".
- `eval/`: golden (100), tuning (44; t-031 to t-044 added for the recall fix), the label hash, the scorer and the reference result.
- `static/panel`: the issue panel (the hero screen).
- `static/home`: the global page with Cases, Sweep, Check quality and Settings.
- `test/`: mirrors `src/`.

The ownership of each file per work package is in build-plan section 4.

## Shared kit contract

The frozen kit contract (types, function signatures, tables, env vars and adapter rules) is in the planning repo: `/Users/arvind/Documents/Hackathons/Codegeist 2026/codegeist-2026/docs/10-final-ideas.md`, section 5. In short:

- Prefixes are `kit_` and `dz_`.
- No Realtime.
- The manifest declares `llm`, `api.anthropic.com` egress, `sql` and `app.rovo` from day one, plus the kit block: consumer `kit-jobs-consumer` on queue `kit-jobs` (function `kit-job`, 300 s), scheduled `kit-reaper` every five minutes, and trigger `kit-install` on app installed and upgraded (it runs `runMigrations`).
- The app never calls `checkAndReserve`, `record` or `release` and never passes an `installId`; the caps live inside `generateJSON` (C5).
- Rovo action handlers are wrapped in `runInRovoAction` (C7). Seeded comments use `ensureComment` (C13).
- The kit repo's own copy is `/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit/docs/contract.md`. After `v0.1.0`, Main pastes its Part 3 here.
- The adapter uses `output_config.format` and never forces `tool_choice`. It sets `output_config.effort` on every call, maps a refusal to `refused`, validates again in code, and retries once.

## Conventions

- **No AI in the clock, the rules, status changes, follow-up drafts or dialogs.** The model only proposes quotes, and code checks every quote verbatim.
- **Failures fail toward flagging.** A refused or invalid screen becomes "flagged: a person should look". A Rovo timeout returns "not safe to close".
- **On Notice never says a request is or is not a case.** A person does.
- **The limits line** appears on every screen and in every Rovo answer: "Triage aid, not a validated system of record. Sample data is made up. A person confirms every case. On Notice never files a report."
- **UI words:** say "side effect", not "adverse event", except once in the handoff summary. Dates are written out ("Thu, Dec 3, 2026"). Counts are computed ("5 business days left").
- **Accent:** teal `#0F766E` (dark `#2DD4BF`). The four detail colors are tokens with light and dark values; text contrast is at least 4.5:1, measured.
- **No stale-then-swap:** skeletons appear in the final layout, and themed states cover empty, loading, limit and error. Raw errors go to the console only.
- **Copy:** US English and no emojis. Icons come from `@atlaskit/icon`.
- **The `dz_audit` table is INSERT-only.** A lint rule and a test enforce this.

## Gotchas (keep this list current, with root causes)

- **Jira `created` cannot be set over REST** (JRACLOUD-38572; spike S3). The sample data on judges' sites uses the `dayzero.demoTimeline` issue property, and the UI shows an amber "Demo timeline" badge. Real requests are never shifted.
- **The owner's video site is seeded once, on Thu Dec 3, 2026, with real dates, and must never be re-seeded.** The video line "Received 14 days ago ... Due in 5 business days" is true only when recorded on Thu Dec 17. If seeding slips to Dec 4, the due date becomes Mon Dec 28 and the line becomes "6 business days left".
- **Triggers skip requests tagged `dz-sample`.** The sample set acts as a backlog from before install, so the Sweep finds it. A request the judge writes is screened by its trigger, which fires about 1 to 3 minutes later (live, 2026-12-04).
- **The holiday table covers 2026-01-01 to 2027-12-31.** The clock throws `HolidayTableExpired` outside it; it never guesses. The statute does not define "business days"; we skip weekends and US federal holidays and say so in a tooltip.
- **Rovo actions run within 55 s.** UI resolvers have 25 s. The kit's `kit-job` consumer step gets 300 s. Outside a job the kit allows 18 s per model attempt and no smart tier; inside `runInRovoAction` a fast attempt gets up to 40 s and the whole call ends by 45 s (C7). An unwrapped Rovo handler silently drops to 18 s. Long AI work belongs in the queue.
- **Seeding never starts the eval.** One on-site eval is about 220,000 of the 400,000 daily tokens. The reference result ships in the bundle; only the **Run it on this site** button (`rerunEval`) enqueues `dz.eval`.
- **Migrations run in the kit's install trigger** (`runMigrations`, C11), never lazily on first use. The Forge SQL DDL connection times out at 20 s.
- **The JSM comment API makes the app the author** of a seeded comment (kit C13). The segment reader takes the author role for seeded comments from `seed/requests.json`, or H1's message 2 would not count as the customer's.
- **Automation-triggered agents can call GET actions only**, which is why both actions are GET.
- **Read `accountId` from the invocation context**, never from action inputs.
- **`forge variables set --encrypt` prompts for the value** (use `--read-secret-value` in scripts). Variables are per environment, and a redeploy is needed after a change.
- **The Claude Console spend limit returns HTTP 400** at the limit. The adapter maps it to `provider_error`, and the UI shows the themed limit state.
- **CounterSign's agent was blocked at deploy** with "Agent not allowed". Keep `src/rovo/agent-prompt.md` short and neutral, with no medical-advice wording. Spike S0 deploys the agent on the first unlock day, together with S5 (Automation and agent-to-action calls), which is required.
- **Row ids must fit `id VARCHAR(36)`.** Build audit and eval-run ids with `rowId()` (`src/store/sqlValues.ts`), never `${jobId}:action`: a UUID job id makes that 44 characters, and the fake's short `job-N` ids hide it. `appendAudit` and `insertEvalRun` refuse longer ids.
- **Every resolver that returns issue data filters by user visibility.** `dz_case` rows are read as the app, so a list from the store holds requests the caller may not be allowed to browse (security review, 2026-11-28). Multi-request answers (`listCases`, `sweepResult`) pass their keys through `visibleIssueKeys` (`src/jira/access.ts`, run as the user) before building rows, counts, the earliest entry or quotes, and fail closed with a themed error if the check fails. Single-request handlers (panel, Rovo) use `canUserView`. The check uses `POST /rest/api/3/issue/bulkfetch` (100 keys per call), not JQL `issueKey in (...)`: JQL rejects the whole query when any key is missing or hidden, which would blank every row. Settings and sample data changes, and the quality re-run (`rerunEval`, about 220,000 of the 400,000 daily tokens), need a Jira admin or a project admin on the configured project (`canAdministerOnNotice`). The Sweep stays open to anyone who can browse the configured project (`canBrowseProject`): it is the core triage flow and the kit's caps bound its cost.
- **Forge SQL errors hide the MySQL detail in `e.context.debug`** (`code` is just `SQL_EXECUTION_ERROR`, message "Unknown SQL execution error"; live 2026-12-04). Kit v0.1.1's `isDuplicateKeyError` misses it, so kit `enqueue` threw on a repeated key and every Sweep after the first in a UTC hour failed. Kit v0.2.x reads `context.debug` and returns the existing job, so the app's `dupSafeEnqueue` shim was removed when it synced v0.2.2.
- **Forge SQL refuses `LIMIT ?`** (ER_WRONG_ARGUMENTS 1210). Write the limit as a whole number in the statement; the SQL fake rejects `LIMIT ?` so tests catch it.
- **Kit idempotency keys never expire.** The same key returns the same old job forever, even a failed one. The extract key is the thread's hash, so a failed extract is redone only under a key with the recheck mark's time (`ScreenJobInput.recheckAt`). Live, SUP-1, SUP-4 and SUP-5 sat at `possible` with no details until this.
- **The kit's spend lock reports contention as `provider_error`** (kit v0.2.0 on; v0.1.x said `cap_reached`). A Sweep's 40 parallel screens hit it at 16% of the day's limit. Screens and extracts retry `provider_error` until the kit's last try and record `cap_reached` at once (`src/jobs/retry.ts`, `KIT_JOB_ATTEMPTS`). After the v0.2.2 sync the old rule left six Sweep requests (SUP-5 among them) "not checked" until the hourly recheck: re-read this rule at every kit sync.
- **JSM refuses `labels` on the request form** (400 "The field 'labels' is not valid for this request type"): `src/seed/seeder.ts` adds `dz-sample` with `PUT /rest/api/3/issue/{key}` right after the create. The created trigger's skip relies on the event arriving after that edit; live, it did every time (0 of 40 sample requests screened by the trigger).
- **The created and commented triggers take about 1 to 3 minutes live** on a busy queue (S1); never promise "at once" in copy or the judge guide.
- **A plain Jira site has no Rovo chat.** cg26-build has none, so S0's chat half and S5 need a Rovo-enabled site.
- **Tooling:** run vitest from outside the repo with `--root "<repo>"`; in zsh scripts compare times numerically (`date -u +%H%M` with `-ge`), not with `[ a \> b ]`. The forge wrapper prints an `ERR_INVALID_ARG_TYPE` line after kit retries; it is harmless.
- **The hourly `dz-recheck` is the only scheduled AI path** (`src/triggers/recheck.ts`, design 2.6 "The recheck"). A screen or an extract that finds the AI unavailable writes a `dz_recheck` row (SQL, not KVS: the line needs `ORDER BY marked_at`). A screen that ends without an extract deletes it; a screen that starts an extract leaves it to the extract, which deletes it once it has run (or got a bad answer). A re-screen that gets back an old finished extract for an unsaved thread marks the request. The panel's limit copy ("checked by itself after the limit resets, oldest requests first") is true only because of this trigger: change both together. It never runs while `aiOn` is false, takes 25 a run, and stops before the last 100,000 tokens of the day. Its job key includes the mark's latest time, so a re-failed request gets a fresh job next hour while a still-queued one is not doubled.
- **The kit's daily cap default is 150,000, not 400,000.** `src/runtime.ts` calls `kit.init({ dailyTokens: 400000, evalRerunsPerDay: 1, appName })` before binding the kit. A `LLM_DAILY_TOKENS_PER_INSTALL` Forge variable the owner sets still wins.
- **The kit only shows a job's saved state and step messages to its owner** (v0.1.0 `kit.getJob`); anyone else gets status words ("Working on it."). Every `enqueue*` takes an `owner`: resolvers pass `ctx.accountId`, triggers, jobs and the recheck pass null. `src/resolvers/kitAccess.ts` lets any On Notice admin follow eval and seed runs (`canViewJob`) and gates `kit.setAiEnabled` with `canAdministerOnNotice`, the Settings rule (the kit default is Jira admins only).
- **No app `getJob` resolver, and job state never holds issue data read as the app.** The old home `getJob` skipped the kit's owner check (security review, 2026-11-28); pages poll `kit.getJob` only. `kit.getJob` returns a finished job's state to its owner, so `dz.sweep` keeps counts only in its state; the found list goes to KVS (`sweepFoundKey`, then `sweepRunKey`) and `sweepResult` filters it with `visibleIssueKeys` for the caller.
- **Use AI is the kit's switch** (`kit.setAiEnabled`, KVS `kit:ai-enabled`). Admins flip it in Settings; everyone else sees it read-only. `LLM_PROVIDER=off` still turns AI off whatever the switch says.
- **The kit UI calls `@forge/bridge` directly.** vitest aliases `@forge/bridge` to `test/fakes/forgeBridge.ts`, which is just the kit's `bridgeModule()` (`src/kit/testing/bridge.ts`, v0.1.1: `setInvoke`, `router`, `requestJira`). A test sets its one resolver mock with `fakeBridge.setInvoke(fn)`; `test/setup.ts` resets the fake after each test. Import the fake from `src/kit/testing/bridge`, not the `src/kit/testing` index, in `test/setup.ts` and the alias file: the index loads the SQL and KVS fakes before a test's `vi.mock('@forge/sql')` can apply, and the real `@forge/sql` then fails with `__forge_fetch__ is not a function`. Never add a per-file `vi.mock('@forge/bridge')` without `invoke`: a kit component that calls the bridge (JobProgress, LimitsLine) throws and React floods "Should not already be working".
- **Kit v0.1.0 `JobProgress` hands `onDone` the whole `JobStatus`**, not 'done' or 'failed', and says nothing before the first answer.
- **The panel uses one kit UI component, `LoadingState`** (`static/panel/src/kit.ts`; `test/panel/kit-ui.test.tsx` pins the list). The frame, the AI usage line (`static/shared/UsageLine.tsx`, on both screens), the limit message and the error state are drawn by the app: the kit's v0.1.1 options (`AppShell compact`, `LimitsLine atLimit="line"`, `ErrorState align="left"`) were read against it and kept out (docs/STATUS.md, "Kit v0.1.1 sync"): `AppShell compact` draws a 16px heading where the panel pins its small-font name row (`test/panel/states.test.tsx`), `ErrorState` has one title where the panel says two short parts, and `UsageLine` also uses the Jira profile time zone and "less than 1%". Do not put the kit ones back at a kit sync without reading that section and "Kit findings from the panel polish".
- **Panel mocks must quote the sample requests word for word.** The mock once showed "my cheek" as the H2 patient, which the real extract never returned (it found no patient until the request gave an age). `test/panel/fixtures.test.ts` fails when a mock quote is not in `seed/requests.json`. After changing a seed text, confirm the real quote with the live check before putting it in a mock.
- **Judge panel changes in the harness, not from the code.** `node static/panel/scripts/screens.mjs` retakes `docs/screens/panel-*.png` (760px, 2x, light and dark; `--only=<name part>` for some), and `node static/panel/scripts/contrast.mjs` measures every text run on the rendered panel and exits 1 under 4.5:1. Neither is in the gate. Retake the screenshots after any panel change. `node static/home/scripts/screens.mjs` does the same for the global page (`docs/screens/home-*.png`, 1200px; exits 1 on any page or console error), and `node static/home/scripts/contrast.mjs` measures it. The home scenes (the name, the harness scene and the clicks that get there) are in `static/home/scripts/lib.mjs`; the harness address is `dev.html?scene=<name>&theme=<light|dark>`. Both contrast scripts share `static/panel/scripts/measure.mjs`. All of them build for production (`vite build` then `preview`), never the dev server.
- **The home page uses one kit UI component, `JobProgress`, on Check quality and Settings only.** It draws its own frame (Jira already titles the page), skeletons (`static/home/src/components/Skeletons.tsx`) and empty, limit and error states (`components/States.tsx`), for the reasons the panel does. Sweep draws its own box and bar (`RunBox`, `RunBar` in `pages/Sweep.tsx`): a Sweep goes on after its job ends, and the kit bar followed by the page's count changed kind twice in one run. While the job runs, the headline is the job's step line read with `kit.getJob`, so `src/jobs/sweepJob.ts` writes that line in the page's plain words ("Starting the checks: 20 of 40 requests"): change both together.
- **A home skeleton lays out the page's own words, unseen** (`.dz-ghost::before { content: attr(data-text); visibility: hidden }`, in the class the page shows them in), and draws one bar per line the browser wraps them to (`Lines` in `Skeletons.tsx`), so it is as tall as its page at every width. The words are CSS content with no text node, so a test, a screen reader or a search finds none of them. Every fixed word of a page lives in `static/home/src/pageText.ts`, which the page and its skeleton both read: put new copy there, never in a page file alone, or the skeleton goes out of step. Words that depend on data use a stand-in of the same length. `node static/home/scripts/skeletons.mjs` measures every part of each skeleton against its loaded page at 1280 px and 390 px and exits 1 above 1 px (not in the gate; `--only=<tab>`, `--all` to print every part). Run it after any change to a home page's layout or copy. A selector with the same weight as a later page rule loses to it: the ghost of a `code` needed `.dz-home .dz-evidence code.dz-ghost` to drop its chip.
- **A sentence that can replace another reserves the room of both.** The Sweep refusal takes the subtitle's place in `.dz-sub-stack`, a one-cell grid that holds the subtitle and every refusal sentence (the unseen ones `aria-hidden`), so nothing below it moves at any width. A note added above or below content shifts the page: use the slot.
- **The Product column shows a name from the Settings list, never a guess.** `productNamed` (`src/ai/aliases.ts`, code only) matches the customer's words to one product (name or nickname, then a brand word, then a form word; two fits leave the next try to pick, and no single answer is no match). `productShown` then sets `CaseRow.product` and `productMatched`; with no match the table shows the words in quotes over "Not on your product list". The verified quote on the case never changes, and neither the panel nor Rovo reads `CaseRow.product`.
- **`sweepResult` is polled; a finished `dz.sweep` job is not a finished sweep.** The job only queues one `dz.screen` per request, so the page that read the result at `onDone` showed "0 found" (fixed 2026-11-28). The resolver returns counts (`total`, `checked`, `pending`, `waiting`, `failed`) and the cases so far, works out completion from the kit status of the run's `screenJobIds` plus the `extractJobId` a screen records, and remembers finished ones in KVS (`sweepMarksKey`, one letter per request, no issue data). The page reads every 3 s while `pending > 0`, stops after 10 minutes, and keeps the run in `localStorage` (`dz:home:sweep`) so a reload picks it up.
- **Home table cell classes need the `.dz-home .dz-table` prefix.** The cell rule `.dz-home .dz-table td` sets `font` and `color`, and it beats a bare class: `.dz-days[data-tone='danger']` alone left "Past due" plain and gray.
- **A long block inside a table cell sizes its column.** The careful prompt in the first cell of the Quality table squeezed every number to three lines; it now opens in a row of its own (`tr[data-detail]`, full `colSpan`). The panel's full-row seriousness options use `contain: inline-size` for the same reason.
- **Atlaskit icons need `cjsInterop` in the production build.** The icon files are CommonJS only; without `kitUiVitePreset({ cjsInterop: true })` (used in `static/vite.shared.ts`) a production Vite build hands back `{ default: Icon }` for a default import and React throws minified error #130. The dev server and Vitest resolve it cleanly, so it hid until the home page got a production harness (Quality and Settings crashed; 2026-11-28). With the option on (kit v0.1.1) the plain default imports in `static/shared/icons.ts` render in the built Settings and Quality pages; the old unwrap and its lint rule are gone. `test/panel/icons.test.ts` pins that both bundles keep the option. If a build ever shows error #130 again, check that option first.
- **Kit fakes ship with the kit since v0.1.0, in `src/kit/testing/`** (kvs, sql, api, events, bridge, llm). `src/index.ts` loads under them (`test/index.test.ts`). `test/fakes/kit.ts` is the app's own fake of the `KitApi` surface; its `kit_seed_object` DDL must equal the kit's, and a test checks it.
- **Kit eval hashes are not the reference hashes.** The kit hashes the labels as canonical JSON and the set of per-call prompt hashes; the reference uses the `golden.json` bytes and `PROMPT_HASH`. Pass the real labels to `runEval` (`evalItems`), never a placeholder, or `labelsHash` covers only ticket ids.
- **Live kit check:** `DZ_LIVE_CHECK=1 npx vitest run test/live` (reads the key from the hackathon-kit `.env`, never prints it; about $0.01).
- **The smoke fixture is keyed by `PROMPT_HASH`.** Any prompt change fails `npm run smoke` until `test/fixtures/smoke-llm.json` is refreshed.
- **Labels are frozen before prompts exist.** Never read or tune on `eval/golden.json` in WP5. Tune on `eval/tuning.json` only.
- **Agent call notes are evidence; app messages never are.** Design 2.6 and `rules.ts` always accepted agent quotes, but until the recall fix the prompts and `keepVerifiedQuotes`/`cleanExtract` dropped them, so "Customer called, says the gummies gave her a rash" was missed (tuning t-037). Keep all three in step.
- **The recall net (`src/ai/aliases.ts`) overrules a screen "no"** when a customer or agent message names a body outcome and a message names a product (alias table: brand words with a spelling allowance, split brands, form words like "tabs"). It never clears anything and proposes no quotes. Its regex stems must not over-match: `numb\w*` matched "lot number" and flipped seed O13 in the smoke test. Run the smoke and the offline seed check after any change to it.
- **The eval flags an outcome-only request without a reaction** (a verified seriousness quote plus `outcomeOnly`), and a failed extract after a screen flag stays flagged, as in the app. The app still makes a case on every screen flag, so the net can add in-app `needs-details` cases the eval does not count (2 of 31 tuning negatives, 0 of 34 seed negatives).
- **A screen-clear test fake on a side-effect text is now unrealistic**: the net flags it. Tests that need a clear screen use a text with no health word or no product (`SHIPPING`, `NO_PRODUCT` in the job and Rovo tests).

## Status (update at every milestone)

- 2026-11-28: research, design and build plan written. Spikes S0 to S6 are pending the owner unlock.
- 2026-11-28: advisor review applied (13 changes; build-plan section 12). Docs only; nothing was run.
- Labels hash (frozen 2026-11-28 after the WP3b review, before any prompt exists): `24c2880b0df6e3ecdc17546857b7f600d98456eabcf6d423f9e9ceb05a19a0ce` (`eval/LABELS.sha256`).
- 2026-11-28: offline core built (WP0 to WP10, WP12 to WP15, WP18, WP19s; local commits only). WP11 and WP17 were stubs then; the panel (WP11) has since been built. Reference run done (`eval/reference-result.json`, about $0.06 spent). Details and blockers: `docs/STATUS.md`.
- 2026-11-28: recall fix (round 4, tuning only, `PROMPT_HASH` `fb94650f...e117`). Tuning set 44 tickets: On Notice 13/13 found, 0 false alarms, start date 13/13 (was 10/13, 0, 10/13); plain prompt 12/13, 0. `eval/reference-result.json` is from the old prompts and is stale until Main reruns it on golden-v2. About $0.10 spent. Details: `docs/STATUS.md`.
- 2026-11-28: kit `v0.1.0-rc1` synced and bound; the panel and home use the real kit UI. Live check 3/3 (screen H1 flagged, O1 clear, extract H1 ok; about $0.01). Findings: `docs/STATUS.md`, "Kit rc1 findings".
- 2026-11-28: renamed to On Notice ("day zero" stays as the domain word; `PROMPT_HASH` unchanged) and one polish pass on the issue panel: the H2 and H5 sample requests name the patient, plain AI usage line, one limit message, compact frame, block quotes, fuller skeleton, day zero explained in view. All 37 panel screenshots retaken; lowest text contrast 5.01:1. The panel now uses only `LoadingState` from the kit UI. Details, weak spots and open findings: `docs/STATUS.md`, "Rename and panel polish".
- 2026-11-28: kit `v0.1.0` synced; the hourly `dz-recheck` makes the limit copy true (a separate AI-off message); H2's mock-only "Significant disfigurement" removed; the H3 and EU clock lines tightened. Live check 8/8 (H1, H2, H5 flagged, O1 clear; 15,032 tokens, about $0.02). Details: `docs/STATUS.md`.
- 2026-11-28: one polish pass on the global page (compact frame, a "Due soonest" card on Cases, Sweep progress that counts requests, Check quality as proof against the one-line prompt, read-only Settings for non-admins) and the Sweep result fix (`sweepResult` returns counts and is polled until the per-request checks finish). Panel leftover: five plain seriousness options go three across. 48 home and 39 panel screenshots retaken; lowest text contrast 5.16:1 on the home page and 5.01:1 on the panel. Details, weak spots and findings: `docs/STATUS.md`, "Home page polish and the Sweep result fix".
- 2026-11-28: kit `v0.1.1` synced. Adopted the bridge fake, `cjsInterop` (icon unwrap and its lint rule deleted) and `stateFor`; kept the panel's own frame, error state and usage line. Details: `docs/STATUS.md`, "Kit v0.1.1 sync". Under heavy machine load use `npx vitest run --maxWorkers=2 --testTimeout=60000`; the default 5 s timeout flakes on Settings tests.
- 2026-11-29: second polish pass on the global page. The Cases Product column shows the Settings product name (or the customer's words marked "Not on your product list"); Sweep has one bar from the click to the end, and a refusal takes the subtitle's place so nothing moves; the four skeletons match their pages within 1 px at 1280 px and 390 px (measured by `static/home/scripts/skeletons.mjs`, 10 of 10 checks); all five Check quality tiles have four lines. 35 home screenshots changed; the panel was retaken and is unchanged. Details and what still looks weak: `docs/STATUS.md`, "Second home page polish".
- 2026-12-04: live bring-up on cg26-build (development; app `70377f22-3224-4c39-8036-825906520bd2`). Spikes: S2, S3, S4 (entity properties) and S6 pass; S1 passes for API requests; S0 deploys but the site has no Rovo chat, so S0's chat half and S5 are pending a Rovo-enabled site. Panel flows verified live (decide, confirm, draft and send a reply, mark missing, not a case). Four live bugs fixed: the recheck's `LIMIT ?`, the kit duplicate-key shim, failed extracts never redone, `cap_reached` from lock contention. Evals: tuning 13/13, 0 false alarms; golden 35/36, 2 false alarms (plain prompt 36/36, 4). Details: `docs/STATUS.md`, "Live bring-up".
- 2026-12-04: kit `v0.2.2` synced; the app's duplicate-key shim was removed because the kit now handles that error. Deployed to development (version 2.5.0). The next Sweep ran at 09:15 UTC; afterward SUP-4 and SUP-6 show all four details.
- Last gate: 2026-12-04, kit v0.2.2, `npm run gate:offline` exit 0: sync check clean, tests 886 passed + 8 skipped (63 files; the skipped file is the live check), smoke 10/10, typecheck clean, lint 0, build ok; wrapper `forge lint` "No issues found".

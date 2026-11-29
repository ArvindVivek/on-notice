# Day Zero: build status

Updated Sat, Nov 28, 2026. This is the offline core: every work package that needs neither the
shared kit runtime nor a live Atlassian site. The repo is local only (no remote, nothing pushed).

## Gate

`npm run gate:offline` (test, smoke, typecheck, lint, build) on the last commit:

- Tests: 509/509 passed (42 files)
- Smoke: "smoke: 10/10 checks ok" (acceptance checks 1 to 6 and 8 to 11)
- Typecheck: clean (backend and both UIs)
- Lint: clean (0 warnings)
- Build: panel and home bundles built
- Limits line: `node scripts/check-limits-line.mjs` prints "limits line: all 9 screens"

The full `npm run gate` cannot pass yet: its first step, `node scripts/sync-kit.mjs --check`, and its
last, `forge lint`, both need the kit and the Forge CLI login.

## Work packages done

| WP | What | Notes |
| --- | --- | --- |
| WP0 | Scaffold, frozen contracts, platform adapters, fakes | `src/platform/*` adapters over `src/kit.d.ts`; `test/fakes/` |
| WP1 | Clock and US federal holidays 2026 to 2027 | Throws `HolidayTableExpired` outside the table |
| WP2 | Quote verifier and rules engine | Pure, no AI |
| WP3s, WP3a, WP3b | Scenarios, golden (100) and tuning (30) sets, independent label review | Labels hash frozen before any prompt: `24c2880b...a0ce` |
| WP4 | 40 sample requests and the idempotent seeder | |
| WP5 | Screen, extract, plain and careful prompts with offline guards | Tuned on `eval/tuning.json` only; `PROMPT_HASH` `30c42dc2...3698` is pinned in a test |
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

## The reference run (done once)

`npm run eval:local -- --set golden --write-reference` on Sat, Nov 28, 2026, with the labels hash
matched and the fast model for every prompt. 317 calls, 340,110 tokens in, 15,292 out, about
$0.04 (about $0.06 in total with WP5's tuning). The result is `eval/reference-result.json`.

| | Found | False alarms | Start date right | Quotes in the text | Traps wrongly cleared |
| --- | --- | --- | --- | --- | --- |
| Day Zero | 16/20 | 0 | 14/20 | 72/72 | 2/11 |
| Plain prompt | 19/20 | 0 | cannot give a date | no quotes | 1/11 |
| Careful prompt | 13/20 | 0 | 8/20 | 22/22 | 5/11 |

Day Zero misses T3 (outcome only, no reaction described) and T7 (product named only by its
nickname). **The plain prompt finds more cases (19 against 16).** Day Zero's edge is the start
date, verified quotes and the traps, not recall. Retuning on the golden set is not allowed, so
any recall fix must be tuned on `eval/tuning.json` (or a new tuning set), and then needs a fresh
golden set or a stated note that the reference was rerun after tuning.

## Waiting on the kit (`src/kit/` not synced yet)

- `src/runtime.ts` binds `./kit`, which resolves to the type-only `src/kit.d.ts`, so the app cannot run.
- `node scripts/sync-kit.mjs --check` (first gate step) and `registerKitResolvers` (C14) need the kit.
- The Use AI switch on Settings calls `kit.getAiEnabled` and `kit.setAiEnabled`. The kit has no
  such API; no resolver defines them, so the switch shows its unavailable state.
- `ensureComment` takes `{ visibility: 'public' }` in our adapter, not `public: true`; confirm against the kit.
- The `kit_seed_object` columns are assumed by our fake only.
- The kit's own LimitsLine component has different text from Day Zero's limits line.
- JobProgress copy depends on the real kit component.
- On-site eval rows store the kit's `labelsHash` and `promptHash`; the reference file uses the
  sha256 of `golden.json` and `PROMPT_HASH`. Check that they agree once the kit runs.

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
3. After the kit sync: run the full `npm run gate`, then the owner unlock list.
4. WP17 (Fable): final polish, then WP19 screenshots once a site exists.

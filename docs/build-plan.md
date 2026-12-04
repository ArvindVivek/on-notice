# On Notice: build plan (source of truth)

This file is the source of truth for scope, order and acceptance. `docs/design.md` explains the behavior; when the two disagree, this file wins and the design gets fixed in the same change.

**Dates** (from planning repo `docs/10-final-ideas.md`, section 4):

| Phase | Dates |
| --- | --- |
| Build | Sun Nov 29 to Mon Dec 14, 2026 |
| Videos | Dec 15 to 19 |
| Submit | Dec 20 to 21 |
| Deadline | **Tue Dec 22, 2026, 12:00 pm PT** |
| Judging | Jan 5 to Feb 3, 2027. The app must work unattended for that whole time |

## 0. Rules every build session follows

- **Gate:** `npm run gate` runs these in order and must pass with real counts before any milestone is called done:
  1. `npm test` (Vitest)
  2. `npm run typecheck` (tsc for the backend and both UIs)
  3. `npm run lint` (ESLint)
  4. `npm run build` (Vite for `static/home` and `static/panel`)
  5. `forge lint`
- **Report the real numbers**, for example "Tests 143/143, typecheck 0 errors, lint 0, build ok, forge lint 0 issues".
- **Contracts** in `src/domain/types.ts` and `src/domain/api.ts` are frozen by WP0. A work package that needs a contract change reports it to the orchestrator; it never edits those files.
- **`src/kit/` is never edited.** It is synced with the kit's own script, which copies itself unchanged into `scripts/sync-kit.mjs` on the first sync (`node "/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit/scripts/sync-kit.mjs" --to "/Users/arvind/Documents/Hackathons/Codegeist 2026/on-notice" --tag v0.1.0-rc1`). Later syncs: `node scripts/sync-kit.mjs --from "/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit" --tag v0.1.0`. The script writes `src/kit/KIT_VERSION` (tag, commit sha, date and a sha256 per file), and `node scripts/sync-kit.mjs --check` runs inside `npm run gate`.
- **Table prefixes:** `dz_` for app tables; `kit_` belongs to the kit.
- **No AI** in the clock, the rules, status changes, follow-up drafts or dialogs.
- **UI work is checked on the live app** with light and dark screenshots. Code alone never counts as checked (owner's global rule).

### 0.1 Brief preamble (paste at the top of every agent brief)

```
You are building one work package of On Notice, a Forge app for Jira Service Management.
Repo: /Users/arvind/Documents/Hackathons/Codegeist 2026/on-notice
Read only the files named in your brief, plus docs/design.md sections named there.
Do not explore. Edit only the files you own. If you need a change elsewhere, stop
and report it.
Contracts are frozen in src/domain/types.ts and src/domain/api.ts: build against them.
Never edit src/kit/.

Shell rules: never rm a variable or glob path; no $VAR, $(...) or unquoted globs in
rm/mv/cp/> targets; no "cd dir && ..." chains (use absolute paths, git -C, npm --prefix);
one simple command per Bash call; create and edit files only with the Write and
Edit tools. Do NOT run git commit. Never sign up, log in, post, deploy, run forge
login, create remotes, or push. Never print secrets. US English, plain language,
no emojis.

Finish by running your acceptance command and reporting its real output counts.
Reply in at most 200 words: files changed, acceptance output, open questions.
```

## 1. Spikes and kill gates (first)

Spikes need a deployed development app on a dev site, so every spike except S6 is blocked until the owner lifts the no-cloud rule (section 10). The spike app is the WP0 scaffold with logging handlers.

**First unlock day:** the very first deploy carries the `rovo:agent` module with the real `src/rovo/agent-prompt.md` (spike S0 below). CounterSign's agent was blocked at deploy with "Agent not allowed", so this is checked before anything is built on top of it. S5 runs the same day if the agent deploys.

| Spike | Question | How | Pass | If it fails |
| --- | --- | --- | --- | --- |
| S0 (first unlock day) | Does a `rovo:agent` with On Notice's prompt and two GET actions deploy and appear in Rovo chat? | `forge deploy` the scaffold with the agent module and a stub action that returns fixed JSON | The deploy succeeds and the agent answers a starter | Shorten and neutralize the prompt (no medical wording) and redeploy the same day. If it is still refused, keep the actions (callable by other agents and Automation) and tell the orchestrator before Dec 1 |
| S1 | Do `avi:jira:created:issue` and `avi:jira:commented:issue` fire for portal requests and for customer comments made in the portal? | Create a request in the portal as a customer, comment as the customer, and read `forge logs` | Both events fire within 60 s | 5-minute `scheduledTrigger` poll with JQL `updated >= -10m` (design 2.6). Judge-guide timing changes to "within about 6 minutes" |
| S2 | Who is the author of a comment created through the JSM API, and is `jsdPublic` set? Can the app tell its own comments apart? | Post a comment with `POST /rest/servicedeskapi/request/{key}/comment` as the app and as the user, and inspect it | The author is identifiable, and the app can skip its own comments | Seeded customer follow-ups go into the description as a dated transcript (design 4). The app tags its own comments with an issue property listing comment ids |
| S3 | Can `created` be set over REST? | `PUT` `created` on a test issue | Expected **no** (JRACLOUD-38572) | Expected result: use the `dayzero.demoTimeline` property (design 4) |
| S4 | Do `jira:customField` values show as JSM queue columns, and do they sort in JQL? | Add a date custom field and a text custom field and set their values; add them to a queue; run `ORDER BY` | Both are visible and sortable | Use `jira:entityProperty` aliases (`dayzeroDue`, `dayzeroStatus`) for JQL. The Cases tab is the main list. Drop WP8's custom-field step |
| S5 (**required**, first unlock day) | Can another Rovo agent, and an Automation "Use Rovo agent" step, call `screen-request`, and can the Automation condition read the answer? | Build a second test agent and one Automation rule on a dev site | The second agent calls the action, **and** the Automation rule reopens a request when `{{agentResponse}}` contains "Do not close" | The bonus claim leads with the reusable action, so this is not optional. If only the second agent works, the judge guide and video show agent-to-action only. If neither works, retry with the action named directly in the Automation step by Dec 4; if that fails too, claim the bonus on On Notice's own agent and say plainly that outside callers are untested |
| S6 | Does structured output (`output_config.format`) work with the screen and extract schemas on `claude-haiku-5-5` and `claude-sonnet-5-5`? | A local script calls the API with the kit adapter on 5 tuning tickets | 10/10 calls return schema-valid JSON | Fall back to JSON-in-text, parsed and validated in code with one retry. **Never force `tool_choice`** (kit rule) |

**Spike results (live on cg26-build, development environment, Thu Dec 3 to Fri Dec 4, 2026).**

| Spike | Result |
| --- | --- |
| S0 | **Half pass.** The deploy with the `rovo:agent` module and both actions succeeded (no "Agent not allowed"). cg26-build has no Rovo chat; on the Rovo site one-atlas-jjei the chat half **passes**: the On Notice agent answered "Before I close ONDEMO-5..." and "Why was ONDEMO-5 flagged?" with the right quote and four details |
| S1 | **Pass for API-made requests.** The created event screened SUP-41, SUP-42 and SUP-44 in about 1 to 3 minutes (longer than 60 s on a busy queue, never lost); the comment event re-extracted SUP-41 11 s after a comment. A portal customer and a customer comment need a second user: **pending** |
| S2 | **Pass.** App comments carry `accountType: app` ("On Notice"); people's comments carry their own account; `jsdPublic` is true |
| S3 | **As expected, no.** `PUT created` returns 400 "Field 'created' cannot be set". The `dayzero.demoTimeline` property stays |
| S4 | **Entity property path passes.** JQL `dayzeroStatus` filters and `dayzeroDue` sorts. Custom-field queue columns were not tried (the plan already uses the entity property aliases) |
| S5 | **Passes** (one-atlas-jjei, Fri Dec 4, 2026; the second-agent half after adding `rovo:mcp`). The flow "On Notice pre-close check (ONDEMO)" (trigger: work item transitioned to Resolved; Rovo agent step: On Notice, "Before I close {{issue.key}}, check it for side effects."; condition `{{agentResponse}}` contains "Do not close"; internal comment with the answer; transition to In Progress) moved ONDEMO-1 from Resolved back to In Progress within about 10 s, and the comment held the quote, the four details and the limits line. So the action runs for an Automation caller and the condition reads the answer. Second agent: Studio's tool picker on the same site lists Forge actions from other apps (Pass Muster, StillTrue) but none from On Notice (searches "On Notice", "close", "flagged"), and Studio subagents are inline prompts, not existing agents, so at first no second agent could call `screen-request`. Root cause: Studio lists an app's actions only through a `rovo:mcp` server, which On Notice lacked. After adding one (2.8.0), a draft Studio agent with only On Notice's two tools answered "Can I close ONDEMO-5?" with "Do not close without review", the quote, the four details and the due date (`docs/screens/live/s5-second-agent.png`; details in `docs/STATUS.md`) |
| S6 | **Pass.** Haiku: live check 8/8. Sonnet: tuning run with `LLM_TIER_EXTRACT=smart`, 13/13 found, 61/61 quotes in the text, no invalid output |

**Kill gates.** Each is checked on its date. A failed gate changes the plan as written; nobody improvises.

| Gate | Date | Check | If it fails |
| --- | --- | --- | --- |
| K1 | Mon Nov 30 | S1 or its polling fallback works on a dev site | Polling fallback. If both fail, stop On Notice and tell the portfolio owner (cut order: Same Cause first, per section 4) |
| K2 | Thu Dec 3: noon PT insurance, 6 pm PT gate | The video site is seeded | **Noon insurance:** if the seeder is not deployed by noon on Dec 3, the owner creates H1 by hand in the customer portal of the video site that afternoon (summary "Question about my order", message 1 as the description, then message 2 as a customer comment, both from `seed/requests.json`), so the hero dates stay true. The rest of the sample set can follow later, since only H1's dates appear in the video; that later seed run passes `skipExternalKeys: ['H1']` in the `dz.seed` job input so H1 is not created twice. **6 pm gate:** if H1 does not exist by then either, seed on Fri Dec 4. All video dates shift: the due date becomes Mon Dec 28, 2026, and on Dec 17 "6 business days left". Update `docs/video-script.md` the same day |
| K3 | Tue Dec 8 | Reference eval run: On Notice recall is at least the plain and careful prompts' recall, and at least 18/20 | The default video and submission wording already works either way: "the same number" or the real numbers, then the start-date, checked-quotes and trap columns, which a prompt alone cannot fill. If On Notice does not beat both baselines, drop "catches what a plain prompt misses" everywhere. Never tune on `golden.json` |
| K4 | Thu Dec 10 | All 12 acceptance checks (section 3) pass on a brand-new site | Fix-only days Dec 12 to 14. Cut from the list in section 7 in order |

## 2. Milestones

Day names follow the 7-day budget in section 4 of the final ideas.

| Date | Milestone | Work packages | Exit check |
| --- | --- | --- | --- |
| Sat Nov 28 | Plan done | This file | Docs exist |
| Sun Nov 29 to Mon Nov 30 | Kit synced; spikes; scaffold; scenarios | WP0; WP3s; **S0 and S5 on the first unlock day**, then S1 to S4 and S6 (owner unlock) | `npm run gate` passes on an empty scaffold; spike table filled in this file; `eval/SCENARIOS.sha256` frozen; K1 |
| Tue Dec 1 (day 1) | Pure engines and labels start | WP1, WP2, WP3a, WP7, WP12s in parallel | Each WP's acceptance command |
| Wed Dec 2 (day 2) | Labels frozen; seed data; Jira adapters | WP3b, then the orchestrator writes `eval/LABELS.sha256` **before WP5 starts**; WP4, WP6 | Hash committed by the owner's session before any prompt file exists |
| Thu Dec 3 (day 3) | **Video site seeded**; AI calls; jobs | WP5, WP8; owner seeds the video site (or creates H1 by hand at noon, K2) | K2. The video site shows 40 requests, or at least H1 with both messages |
| Fri Dec 4 (day 4) | Issue panel (hero) | WP10, WP11 (Fable), WP15 | Panel screenshots light and dark on a dev site |
| Sun Dec 6 to Mon Dec 7 (day 5) | Global page: Cases, Sweep, Settings; Rovo | WP12, WP9 | Acceptance checks 1, 2, 9 on a dev site |
| Tue Dec 8 (day 6) | Check quality; caps; reference eval | WP13, WP14 | K3. Check 8 |
| Wed Dec 9 to Thu Dec 10 (day 7) | Limits line, errors, judge guide, first fresh-site test | WP16, WP18 | **K4: all 12 checks on a new site** |
| Fri Dec 11 | Portfolio checkpoint | Orchestrator | Status sections in `README.md` and `CLAUDE.md` are true |
| Sat Dec 12 to Mon Dec 14 | Fresh-site installs, fixes only, final polish | WP17 (Fable), WP19 | Two clean installs from the judge guide alone |
| Tue Dec 15 to Sat Dec 19 | Video | Script final Dec 15; **record on Thu Dec 17** (the "14 days ago" line depends on that date); edit Dec 18; upload Dec 19 | Video under 4:30, public on YouTube |
| Sun Dec 20 to Mon Dec 21 | Submit | Devpost from `docs/submission-form.md` | Submitted by Mon Dec 21, 6 pm PT, which leaves a day of margin |

## 3. Acceptance checks (all 12 must pass on a brand-new site by Dec 10)

"Auto" names the automated test that covers a check. "Smoke" means `npm run smoke` (below) covers it offline. "Live" is the part that can only be walked by hand on a site.

| # | Check | Auto | Smoke | Live |
| --- | --- | --- | --- | --- |
| 1 | On a fresh site, Settings → pick the project → **Add sample data** → Sweep **Check the last 30 days** lists all 6 sample cases, past due first | `test/jobs/sweepJob.test.ts` (ordering) | Yes: seed 40, sweep, 6 cases, past due first | Yes: real Jira, real model |
| 2 | A portal ticket written by hand, "I took two Restwell gummies and woke up with hives, my daughter is 9", is flagged within 2 minutes (6 if S1 fell back to polling) with four details shown | `test/triggers/onIssueCreated.test.ts` (enqueue only) | Yes: trigger event to four details | Yes: the timing can only be measured live |
| 3 | Every quote shown is an exact substring of its message | `test/domain/quotes.test.ts` | Yes: every quote in every smoke case | Manual check on 6 cases |
| 4 | When the patient detail arrives in the second message, day zero is the second message (H1, and trap T1) | `test/domain/rules.test.ts` | Yes: H1 | Glance on the video site |
| 5 | "I'm sure it's unrelated" leaves the case flagged, and the Not-a-case dialog has no such option | `test/domain/rules.test.ts`; `static/panel` dialog component test | Yes: H2 stays flagged | No |
| 6 | "Mark confirmed missing" is disabled until a follow-up asking for that detail is logged | `rules.test.ts` (`NoFollowUpLogged`); panel component test | Yes: resolver refuses, then allows after `sendReply` | No |
| 7 | At least 20 clock tests built from the regulation text pass (WP1 list) | `test/domain/clock.test.ts` (29 cases) | No | No |
| 8 | Check quality shows the bundled reference row (On Notice, plain prompt and careful prompt) with no AI call; **Run it on this site** adds the site row; a second run on the same day is refused with the themed message | `test/resolvers/home.test.ts` (`getQuality`, `rerunEval` with a fake `canRerun`); `Quality.tsx` component test (column order, "Quotes dropped", the AI-help line) | Yes: reference row with zero model calls, run, then refused | Screenshot |
| 9 | The Rovo starter "Before I close <key>, check it for side effects." returns the verdict with quotes | `test/rovo/screenRequest.test.ts` | Yes: the action handler returns "Do not close" for H1 | Yes: Rovo chat, and the S5 Automation rule |
| 10 | The limits line is present on every screen and in every Rovo answer | `node scripts/check-limits-line.mjs` (WP18) | Yes: both action outputs carry it | Screenshots |
| 11 | A forced error (AI off, and cap reached) shows the themed state, never a raw error | Panel and home component tests for `limit` and `error` | Yes: fake LLM returns `ai_off` and `cap_reached`; resolvers return `state: 'limit'`, never an error string | Screenshot |
| 12 | The full gate passes, and the real counts are recorded in `CLAUDE.md` | `npm run gate` | It is part of the gate | No |

**Offline smoke test (`npm run smoke`, WP19s).** `scripts/smoke-offline.ts` runs the real handlers end to end in one process, with no network: On Notice's own in-memory fakes in `test/fakes/` for Jira, KVS, SQL and the queue (the kit's fakes are not synced into apps), and a fake LLM that replays canned answers from `test/fixtures/smoke-llm.json`, keyed by prompt hash and ticket id. It seeds `seed/requests.json`, runs the sweep, opens H1, H2 and H5 through the panel resolver, calls both Rovo actions, runs the Check quality flow, and forces `ai_off` and `cap_reached`. It prints one line per check ("check 4: ok") and exits 1 on any failure. `npm run gate` runs it after the unit tests. It covers checks 1 to 6 and 8 to 11 in logic; only timing, real-model quality and visuals stay live.

## 4. Repo layout and ownership

```
manifest.yml                    WP0
package.json, package-lock.json WP0 (others report dependency needs)
tsconfig.json, eslint.config.mjs, vitest.config.ts   WP0
scripts/sync-kit.mjs            WP0 (copied unchanged from the kit repo's scripts/sync-kit.mjs)
scripts/check-limits-line.mjs   WP18
scripts/smoke-offline.ts        WP19s
test/fakes/**                   WP0 (in-memory Jira, KVS, SQL, queue and a fake generateJSON; others report needs)
test/fixtures/smoke-llm.json    WP19s
scripts/eval-local.ts           WP14
src/kit/**                      synced, never edited
src/index.ts                    WP0 (handler exports; orchestrator wires new handlers)
src/config.ts                   WP0 (env reading, cap values with "why" comments)
src/domain/types.ts             WP0 (frozen)
src/domain/api.ts               WP0 (frozen resolver contract)
src/domain/holidays.ts          WP1
src/domain/clock.ts             WP1
src/domain/quotes.ts            WP2
src/domain/rules.ts             WP2
src/domain/summary.ts           WP15
src/domain/followup.ts          WP15
src/ai/prompts.ts               WP5
src/ai/schemas.ts               WP5
src/ai/screen.ts                WP5
src/ai/extract.ts               WP5
src/ai/baseline.ts              WP5
src/ai/format.ts                WP5 (segments to the <message> format)
src/jira/segments.ts            WP6
src/jira/comments.ts            WP6
src/jira/properties.ts          WP6
src/jira/fields.ts              WP6 (only if S4 passes)
src/store/migrations.ts         WP7
src/store/cases.ts              WP7
src/store/audit.ts              WP7
src/store/evalRuns.ts           WP7
src/store/settings.ts           WP7
src/jobs/screenJob.ts           WP8
src/jobs/extractJob.ts          WP8
src/jobs/sweepJob.ts            WP8
src/jobs/register.ts            WP8
src/jobs/evalJob.ts             WP14
src/jobs/seedJob.ts             WP4
src/triggers/onIssueCreated.ts  WP8
src/triggers/onComment.ts       WP8
src/seed/seeder.ts              WP4
src/resolvers/panel.ts          WP10
src/resolvers/home.ts           WP10
src/rovo/screenRequest.ts       WP9
src/rovo/getCaseEvidence.ts     WP9
src/rovo/agent-prompt.md        WP9
seed/requests.json              WP4
eval/scenarios.md               WP3s (sonnet)
eval/SCENARIOS.sha256           orchestrator (frozen after reviewing WP3s, before WP3a)
eval/golden.json, eval/tuning.json   WP3a
eval/REVIEW.md                  WP3b (review notes; the only extra doc allowed)
eval/LABELS.sha256              orchestrator
eval/score.ts                   WP14
eval/reference-result.json      orchestrator (from the WP14 run)
static/panel/**                 WP11 (Fable); WP17 polish later
static/home/src/main.tsx        orchestrator (mount only)
static/home/src/App.tsx, api.ts, theme.ts   WP12s (sonnet: tab shell, typed resolver client, theme tokens)
static/home/src/pages/Cases.tsx, Sweep.tsx, Settings.tsx   WP12
static/home/src/pages/Quality.tsx                          WP13
test/eval/sets.test.ts          WP0 (orchestrator; checks set counts, ids, trap coverage)
test/**                         mirrors src; each WP owns the tests for its files
docs/judge-guide.md             WP16
```

## 5. Work packages

Tier key:

- **fable:** showpiece taste work only (WP11, WP17).
- **opus-high:** hard logic.
- **sonnet:** routine UI, tests and content.
- **haiku:** mechanical work.
- **orchestrator:** the main session, which does integration and contracts.

### WP0: scaffold and frozen contracts (orchestrator, or opus-high under review)

- **Goal:** an empty app that passes the gate and declares every module from day one.
- **Files:** see section 4 (WP0 rows).
- **Inputs:**
  - design 2.2 (manifest), 2.3 (types) and 2.7 (env);
  - kit contract (planning repo `docs/10-final-ideas.md` section 5);
  - the kit's manifest fragment for `llm` and `app.rovo`.
- **`package.json` scripts:** `test`, `typecheck`, `lint`, `build`, `smoke`, `gate`, `eval:local` and `sync-kit`. The `gate` script runs `node scripts/sync-kit.mjs --check && npm test && npm run smoke && npm run typecheck && npm run lint && npm run build && forge lint`. Until WP19s lands, `smoke` is a stub that prints "smoke: no checks yet" and exits 0.
- **Kit path:** `/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit` (kit design section 9). Never write a sync script. The first sync, `node "/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit/scripts/sync-kit.mjs" --to "/Users/arvind/Documents/Hackathons/Codegeist 2026/on-notice" --tag v0.1.0-rc1`, copies the kit's script unchanged into `scripts/sync-kit.mjs`. Later syncs: `node scripts/sync-kit.mjs --from "/Users/arvind/Documents/Hackathons/Codegeist 2026/forge-agent-kit" --tag v0.1.0`. It runs `git archive` on the tag (no network), drops test files, replaces `src/kit/`, and writes `src/kit/KIT_VERSION` (tag, commit sha, date, a sha256 per file). `--check` exits 1 if any synced file changed.
- **Kit tags:** the types-and-stubs pre-release `v0.1.0-rc1` is due at 12:00 on Nov 29, and `v0.1.0` at the end of Nov 30. WP0 scaffolds on rc1 (final signatures, stub bodies); rc1 to `v0.1.0` is a re-sync with no app code change. If rc1 is not tagged by 12:00 Nov 29, WP0 builds the parts that do not import the kit and stubs the kit imports in `test/fakes/kit.ts` (deleted once rc1 is synced). WP0 is not done until `v0.1.0` is synced and the gate passes on it.
- **Manifest:** paste the kit manifest block (kit design section 10) as is: `kit-jobs-consumer` on queue `kit-jobs` (300 s), `kit-reaper` at `interval: fiveMinute`, and the `kit-install` trigger. `src/index.ts` re-exports `jobConsumer as kitJobConsumer`, `reaperTrigger as kitReaper` and `installTrigger as kitInstall` from `./kit`, and calls `registerKitResolvers` on both resolvers. On Notice adds no consumer, reaper or install handler of its own.
- **Frozen resolver contract** (`src/domain/api.ts`):

```ts
import type { CaseBody, DetailKey, Seriousness, NotACaseReason, Mode } from './types';
export interface CaseRow { issueKey: string; summary: string; product: string | null;
  status: CaseStatus; dayZero: string | null; due: string | null; dueIfSerious: string | null;
  daysLeft: { n: number; unit: 'business' | 'calendar'; pastDue: boolean } | null;
  daysInReview: number; demoTimeline: boolean; }
export type CaseStatus = 'possible' | 'needs-details' | 'valid' | 'confirmed' | 'not-a-case';
export interface PanelView { state: 'not-checked' | 'checking' | 'clear' | 'case' | 'limit' | 'error';
  checkedAt?: string; caseRow?: CaseRow; body?: CaseBody; mode: Mode; productType: string;
  segments: { id: string; label: string; createdAt: string; authorRole: string; text: string }[];
  ruleText: string; }
export interface PanelApi {
  getPanel(p: { issueKey: string }): Promise<PanelView>;
  checkNow(p: { issueKey: string }): Promise<{ jobId: string }>;
  saveSeriousness(p: { issueKey: string; decided: Seriousness[] | 'not-serious' }): Promise<PanelView>;
  draftReply(p: { issueKey: string }): Promise<{ text: string; askedFor: DetailKey[] }>;
  sendReply(p: { issueKey: string; text: string; askedFor: DetailKey[] }): Promise<PanelView>;
  confirmMissing(p: { issueKey: string; detail: DetailKey }): Promise<PanelView>;
  confirmCase(p: { issueKey: string }): Promise<PanelView>;
  markNotACase(p: { issueKey: string; reason: NotACaseReason; note?: string; duplicateOf?: string }): Promise<PanelView>;
  handoffSummary(p: { issueKey: string }): Promise<{ text: string }>;
}
export interface QualityView {
  reference: EvalRow;                 // bundled eval/reference-result.json: shown at once, no AI call
  site: EvalRow | null;               // null until "Run it on this site" has finished
  baseline: EvalRow;                  // plain prompt, from the reference run (or the site run if newer)
  careful: EvalRow;                   // careful prompt, reference run only
  traps: { id: string; label: string; dayzero: 'pass' | 'miss'; baseline: 'pass' | 'miss' | 'n/a'; careful: 'pass' | 'miss' | 'n/a' }[];
  labelsHash: string; promptHash: string; canRerun: boolean; jobId?: string; }
export interface EvalRow { label: string; ranAt: string; status: 'done' | 'stopped-daily-limit';
  dayZeroRight: [number, number] | null;      // "Gives a start date"; null = "Cannot give a date"
  quotesChecked: [number, number] | null;     // [in the text, shown]; null = "No quotes"
  trapsWronglyCleared: [number, number];
  found: [number, number]; flagged: number; falseAlarms: number;
  quotesDropped: number | null; }             // On Notice rows only
export interface Settings { projectKey: string | null; mode: Mode; productType: 'supplement' | 'otc-drug' | 'cosmetic' | 'medicine';
  timeZone: string; products: { name: string; nicknames: string[] }[];
  sampleDates: 'shifted' | 'real'; }   // 'real' only for the owner's video site (WP4)
export interface HomeApi {
  listCases(p: { filter: 'open' | 'confirmed' | 'not-a-case' | 'all' }): Promise<CaseRow[]>;
  startSweep(): Promise<{ jobId: string } | { refused: 'running' | 'hourly-limit' | 'no-project' }>;
  // (getJob removed after rc1: pages poll kit.getJob, which checks the job's owner.)
  sweepResult(p: { jobId: string }): Promise<{ checked: number; cases: CaseRow[]; earliest?: { issueKey: string; dayZero: string; quote: string } }>;
  getQuality(): Promise<QualityView>;
  rerunEval(): Promise<{ jobId: string } | { refused: 'already-today' | 'no-project' }>;   // backs both "Run it on this site" and "Run again"
  getSettings(): Promise<Settings & { sampleCount: number }>;
  saveSettings(p: Settings): Promise<Settings>;
  listProjects(): Promise<{ key: string; name: string }[]>;
  addSampleData(): Promise<{ jobId: string }>;
  removeSampleData(): Promise<{ removed: number; cases: number }>;
}
```

- **Acceptance:** `npm run gate` passes, with 0 tests allowed only for this WP (Vitest `passWithNoTests`). `forge lint` reports 0 issues. `node scripts/sync-kit.mjs --check` exits 0, and `src/kit/KIT_VERSION` names `v0.1.0`.
- **Depends on:** the kit tag `v0.1.0` (end of Nov 30; stubs until then).

### WP1: clock and holidays (opus-high)

- **Goal:** pure, fully tested deadline math (design 2.5).
- **Files:**
  - `src/domain/holidays.ts`
  - `src/domain/clock.ts`
  - `test/domain/clock.test.ts`
  - `test/domain/holidays.test.ts`
- **Contract:** the signatures in design 2.5. Use `Intl.DateTimeFormat` for time zones; no date library unless the orchestrator approves it.
- **Holiday table:** US federal, as observed (OPM). Export as `US_FEDERAL_HOLIDAYS: ReadonlySet<string>` with `TABLE_START = '2026-01-01'` and `TABLE_END = '2027-12-31'`.

  | Year | Observed dates |
  | --- | --- |
  | 2026 | 01-01, 01-19, 02-16, 05-25, 06-19, 07-03 (for Sat Jul 4), 09-07, 10-12, 11-11, 11-26, 12-25 |
  | 2027 | 01-01, 01-18, 02-15, 05-31, 06-18 (for Sat Jun 19), 07-05 (for Sun Jul 4), 09-06, 10-11, 11-11, 11-25, 12-24 (for Sat Dec 25), 12-31 (for Sat Jan 1, 2028) |

- **Required test cases** (all dates as `yyyy-mm-dd`; "us" means `us-consumer` serious, "eu-s" means `eu-medicine` serious, "eu-n" means not serious). Day zero is day 0, and the due date is the 15th business or calendar day after it.

  | # | Case | Expected |
  | --- | --- | --- |
  | 1 | us, 2026-12-03 (Thu) | 2026-12-24 (Dec 25 is a holiday but falls after the due date) |
  | 2 | us, 2026-12-04 (Fri) | 2026-12-28 (skips Dec 25) |
  | 3 | us, 2026-12-05 (Sat) | 2026-12-28 |
  | 4 | us, 2026-12-06 (Sun) | 2026-12-28 |
  | 5 | us, 2026-12-07 (Mon) | 2026-12-29 |
  | 6 | us, 2026-12-25 (holiday day zero) | 2027-01-19 (skips Jan 1 and Jan 18) |
  | 7 | us, 2026-11-23 | 2026-12-15 (skips Thanksgiving, Nov 26) |
  | 8 | us, 2026-07-01 | 2026-07-23 (skips Jul 3) |
  | 9 | us, 2026-09-04 | 2026-09-28 (skips Sep 7) |
  | 10 | us, 2027-01-18 (holiday) | 2027-02-08 |
  | 11 | us, 2027-02-12 | 2027-03-08 (skips Feb 15) |
  | 12 | us, 2027-06-15 | 2027-07-08 (skips Jun 18 and Jul 5) |
  | 13 | us, 2027-11-11 (holiday) | 2027-12-03 (skips Nov 25) |
  | 14 | us, 2027-12-23 | throws `HolidayTableExpired` (the count runs into 2028) |
  | 15 | us, 2025-12-31 | throws `HolidayTableExpired` (before the table) |
  | 16 | instant `2026-12-04T03:30:00Z`, zone `America/New_York` | local date 2026-12-03, us due 2026-12-24 |
  | 17 | same instant, zone `Europe/Berlin` | local 2026-12-04, eu-s due 2026-12-19 |
  | 18 | eu-s, 2026-12-03 | 2026-12-18 |
  | 19 | eu-n, 2026-12-03 | 2027-03-03 |
  | 20 | eu-s, 2026-12-20 | 2027-01-04 (calendar days count holidays) |
  | 21 | eu-s, 2027-02-20 | 2027-03-07 |
  | 22 | us with `not-serious` | `due: null`; the rule text says there is no US deadline |
  | 23 | us with seriousness `null` | `due: null`, `dueIfSerious: 2026-12-24` |
  | 24 | `daysLeft('2026-12-24', '2026-12-17', us)` | `{n: 5, unit: 'business', pastDue: false}` |
  | 25 | `daysLeft('2026-12-24', '2026-12-24', us)` | `n: 0` ("Due today") |
  | 26 | `daysLeft('2026-12-24', '2026-12-28', us)` | `{n: -1, pastDue: true}` |
  | 27 | `daysLeft('2026-12-18', '2026-12-17', eu)` | `{n: 1, unit: 'calendar'}` |
  | 28 | Every holiday in the table | Is a weekday |
  | 29 | Property: every day zero from 2026-01-01 to 2027-11-30 | The us due date is a business day, and exactly 15 business days lie in (day zero, due] |

- **Acceptance:** `npx vitest run test/domain` shows all of the above passing, at least 29 tests. Then `npm run typecheck`.
- **Depends on:** WP0.

### WP2: quote verifier and rules engine (opus-high)

- **Goal:** design 2.4, with no AI.
- **Files:**
  - `src/domain/quotes.ts`
  - `src/domain/rules.ts`
  - `test/domain/quotes.test.ts`
  - `test/domain/rules.test.ts`
- **Contract:**

  ```ts
  normalize(s: string): string                 // collapse whitespace; curly quotes and dashes to ASCII; NFC
  verify(quote: string, segment: Segment): { ok: true; start: number; end: number } | { ok: false }  // offsets in the ORIGINAL text, for highlighting
  evaluate(input: { segments: Segment[]; extract: ExtractOutput | null; settings: Settings; prior: CaseBody | null; flaggedAt: string }): { body: CaseBody; status: CaseStatus; dayZeroAt: string | null }
  confirmMissing(body: CaseBody, detail: DetailKey, actor: string, at: string): CaseBody   // throws NoFollowUpLogged
  ```

  `ExtractOutput` is defined in `types.ts` (from WP0, matching design 2.7).
- **Required tests:**
  - a fabricated quote is rejected;
  - a quote with different spacing or curly quotes is accepted;
  - the highlight offsets are correct;
  - T1 puts day zero at the later segment;
  - changing only `reporterView` never changes status, day zero or due (a property test over 50 random bodies);
  - `confirmMissing` throws without a follow-up and works with one;
  - the reporter defaults to the requester;
  - hearsay stays flagged;
  - outcome-only death stays a possible case with day zero null;
  - `NotACaseReason` has no `unrelated` member (a type-level test with `expectTypeOf`);
  - re-screening a not-a-case request with a new reaction reopens it.
- **Acceptance:** `npx vitest run test/domain/quotes.test.ts test/domain/rules.test.ts` passes at least 20 tests, then `npm run typecheck`.
- **Depends on:** WP0.

### WP3s: eval scenarios (sonnet)

- **Goal:** `eval/scenarios.md`: 100 one-line golden scenarios and 30 tuning scenarios, the plan WP3a writes tickets from.
- **Files:** `eval/scenarios.md` only.
- **Inputs:** design 5.1 and 5.2 (the mix and the 12 traps), research section 1.2 (what counts as a case), and the three sample products.
- **Rules:** each line has an id (`g-001` to `g-100`, `t-001` to `t-030`), the kind (case, near-miss, ordinary), the trap id if any, and one sentence on what the customer says and in which message each detail appears. Golden has 20 cases, 15 near-misses and 65 ordinary, covering T1 to T12; tuning has 6, 5 and 19. No scenario is reused across the two sets.
- **Acceptance:** the orchestrator reviews it against design 5.2, then writes `eval/SCENARIOS.sha256` with `shasum -a 256` on the literal path. WP3a starts only after the hash exists.
- **Depends on:** nothing (runs Nov 29 to 30).

### WP3a: golden and tuning sets (sonnet; must not be the model or session that writes the prompts)

- **Goal:** 100 golden and 30 tuning tickets from `eval/scenarios.md`, in the design 5.1 format.
- **Files:** `eval/golden.json`, `eval/tuning.json`.
- **Inputs:**
  - design 5.1 to 5.2;
  - the three sample products and their nicknames;
  - mix: golden has 20 cases, 15 near-misses and 65 ordinary, including T1 to T12; tuning has 6, 5 and 19, with no ticket text reused.
- **Rules:**
  - Tickets read like real customers: typos, run-ons, mixed topics. Most cases are buried inside an order, shipping or refund question.
  - Each label names the segment of each detail.
  - No real names, real brands or real drugs.
- **Acceptance:** `npx vitest run test/eval/sets.test.ts`. That test is written by the orchestrator in WP0 and checks the counts, unique ids, the trap coverage of T1 to T12, and that every label's segment ids exist.
- **Depends on:** WP0, and WP3s with `eval/SCENARIOS.sha256` frozen.

### WP3b: label review (sonnet, a fresh session, different from WP3a)

- **Goal:** check every golden label against the rules in research section 1.2.
- **Files:** `eval/REVIEW.md`, plus label fixes in `eval/golden.json` (ownership passes from WP3a when WP3a finishes).
- **Acceptance:** `eval/REVIEW.md` lists each changed label with a reason, and `npx vitest run test/eval/sets.test.ts` passes.
- **Then the orchestrator:**
  1. writes `eval/LABELS.sha256` with `shasum -a 256` on the literal path;
  2. records it in `CLAUDE.md`;
  3. asks the owner's session to commit it before WP5 starts.
- **Depends on:** WP3a.

### WP4: sample data and seeder (sonnet)

- **Goal:** design section 4.
- **Files:**
  - `seed/requests.json`
  - `src/seed/seeder.ts`
  - `src/jobs/seedJob.ts`
  - `test/seed/seeder.test.ts`
- **Contract:** the kit `ensureRequest(externalKey, serviceDeskId, fields)`, `ensureComment(externalKey, parentExternalKey, body, opts?)` (kit contract C13, see below), `removeAll(seedTag)`, `withSeedTag`, `getServiceDeskId`, `defineJob` and `enqueue`. `seed/requests.json` entries look like `{ externalKey, summary, requestType, segments[{ref, authorRole, text, demoOffsetBusinessDays}], expected: {isCase, trap?, seriousnessHint?} }`. The `dz.seed` job input is `{ demoTimeline: boolean; skipExternalKeys?: string[] }` (K2 hand-made H1).
- **`ensureComment` dependency.** Seeded follow-up comments (H1's message 2 above all) must be idempotent. The kit added `ensureComment` (contract C13, in `v0.1.0`): idempotent by seed key, keeps order, public or internal. Call it one parent at a time, in order, with `public: true` for customer messages.
  - **The app is the author.** The JSM comment API takes only `body` and `public`, so a seeded comment shows the app as author, not the customer (kit C13). `src/jira/segments.ts` (WP6) therefore takes `authorRole` for a seeded comment from `seed/requests.json`, matched by the comment's seed key in `kit_seed_object`; real comments keep the author check. A test pins H1 message 2 as `customer`.
- **Required:**
  - H1 to H6 exactly as in design 4. **H1's message 2 is exactly "it's my husband, 64. They kept him in the hospital overnight."**: the patient detail and the inpatient-admission cue for the suggested "Hospital stay" both live in message 2, and `expected.seriousnessHint` is `hospitalization` with that quote;
  - 3 near-misses and 31 ordinary requests;
  - the hero H1 summary is exactly "Question about my order";
  - a `demoTimeline: boolean` option, read from the Settings field "Sample dates" under Advanced: "Shifted back to show a late case" (default, `true`) or "Real dates, for recordings" (`false`, used once on the owner's video site);
  - the S2 fallback, a transcript in the description, behind a flag.
- **Acceptance:** `npx vitest run test/seed` (with a mocked kit) checks:
  - 40 requests and 6 cases;
  - H1's patient detail and the words "kept him in the hospital overnight" are in segment 2;
  - every external key is unique;
  - re-running the seeder creates nothing new, comments included (idempotent);
  - `skipExternalKeys: ['H1']` creates 39 requests;
  - the seed job never enqueues `dz.eval`;
  - `removeAll` is called with `dz-sample`.

  Then `npm run typecheck`.
- **Depends on:** WP0, WP6 (`comments.ts`), WP7 (`settings.ts`), and the kit `ensureComment` (C13, in `v0.1.0`).

### WP5: AI calls (opus-high; a different model from WP3a)

- **Goal:** design 2.7.
- **Files:**
  - `src/ai/prompts.ts`
  - `src/ai/schemas.ts`
  - `src/ai/format.ts`
  - `src/ai/screen.ts`
  - `src/ai/extract.ts`
  - `src/ai/baseline.ts`
  - `test/ai/*.test.ts`
- **Contract:**

  ```ts
  screen(segments: Segment[], products: Settings['products']): Promise<ScreenResult>
  extract(segments: Segment[], products: Settings['products']): Promise<ExtractResult>
  baseline(segments: Segment[]): Promise<{ ok: true; answer: boolean } | { ok: false; reason: string }>
  careful(segments: Segment[], products: Settings['products']): Promise<CarefulResult | { ok: false; reason: string }>   // reference run only
  ```

  `ScreenResult`, `ExtractResult` and `CarefulResult` are defined in `types.ts`. All four go through the kit `getLlm().generateJSON` and nothing else: the kit reads the install id itself and applies `checkAndReserve`, `record` and `release` inside `generateJSON` (contract C5), so app code never calls them and takes no `installId`. The tier for extract comes from `config.LLM_TIER_EXTRACT`. Export `PROMPT_HASH` (covering all four prompts).
- **Required:**
  - Escape message text.
  - On `screen`, a `refused` or `invalid_output` result returns flagged with the fixed reason (fail safe).
  - Trim quotes to 3 and `reason` to 200 characters in code.
- **Tuning:**
  - Use `npm run eval:local -- --set tuning` only (WP14 provides the script; until then use a small local runner in `test/ai`). **Never read `eval/golden.json`.**
  - Record each tuning round (prompt hash, recall, precision) in the WP5 reply.
- **Acceptance:** `npx vitest run test/ai` passes with the fake `generateJSON` in `test/fakes/` (WP0). The tests check:
  - the schema shape;
  - escaping;
  - the fail-safe path;
  - quote trimming;
  - that `PROMPT_HASH` changes when a prompt changes.

  Then `npm run typecheck`. A live tuning run needs the API key (owner unlock U8).
- **Depends on:** WP0 and WP3b (labels frozen).

### WP6: Jira adapters (opus-high)

- **Goal:** read requests and comments as segments; post replies; read and write issue properties.
- **Files:**
  - `src/jira/segments.ts`
  - `src/jira/comments.ts`
  - `src/jira/properties.ts`
  - `src/jira/fields.ts` (only if S4 passed)
  - `test/jira/*.test.ts`
- **Contract:**

  ```ts
  loadSegments(issueIdOrKey: string): Promise<{ segments: Segment[]; requesterAccountId: string; projectKey: string; summary: string; seedTag: string | null }>   // ADF to plain text; demo timeline applied only when seedTag === 'dz-sample'; a seeded comment's authorRole comes from seed/requests.json by its kit_seed_object key, because the app is its author (kit C13)
  postPublicReply(issueKey: string, text: string): Promise<{ commentId: string }>   // asUser, JSM servicedeskapi, public
  setCaseProperty(issueKey: string, v: { status: CaseStatus; due: string | null }): Promise<void>
  getDemoTimeline(issueKey: string): Promise<Record<string, number> | null>
  canUserView(issueKey: string): Promise<boolean>     // asUser
  ```

- **Required:**
  - ADF to text handles paragraphs, lists, mentions (written as "@user") and code. Paginate comments.
  - `authorRole` comes from the comment's `jsdPublic` and author, following the S2 result.
  - The app's own comments are `app`.
- **Acceptance:** `npx vitest run test/jira` passes against recorded fixture JSON for an issue, comments and properties. The fixtures go in `test/jira/fixtures/`; record them on the spike site, or hand-write them from the REST docs if spikes are blocked. Then `npm run typecheck`.
- **Depends on:** WP0. S2 and S3 results refine this WP.

### WP7: store (sonnet)

- **Goal:** the design 2.3 tables, plus settings in KVS.
- **Files:**
  - `src/store/migrations.ts`
  - `src/store/cases.ts`
  - `src/store/audit.ts`
  - `src/store/evalRuns.ts`
  - `src/store/settings.ts`
  - `test/store/*.test.ts`
- **Contract:** `upsertCase`, `getCase(issueKey)`, `listCases(filter)` (sorted past due first, then fewest days left), `deleteBySeedTag`; `appendAudit(row)` (INSERT only); `insertEvalRun` and `latestEvalRuns()`; `getSettings` and `saveSettings`.
- **Required:**
  - Migrations are idempotent (`CREATE TABLE IF NOT EXISTS`). `src/store/migrations.ts` exports the ordered `dz_` migration list, and they run through the kit `runMigrations` inside the kit `installTrigger` (on install and on upgrade; contract C11), never lazily from a resolver. The `migrationRunner` must run from a trigger or a consumer, and its DDL timeout is 20 s.
  - An ESLint `no-restricted-syntax` rule in `eslint.config.mjs` blocks `UPDATE dz_audit` and `DELETE FROM dz_audit`. **Report it to WP0's owner**, who adds it.
- **Acceptance:** `npx vitest run test/store` passes with the SQL fake in `test/fakes/` (or a mocked `@forge/sql`), then `npm run typecheck`.
- **Depends on:** WP0.

### WP8: jobs and triggers (opus-high)

- **Goal:** design 2.6 for screen, extract and sweep, plus both triggers.
- **Files:**
  - `src/jobs/screenJob.ts`
  - `src/jobs/extractJob.ts`
  - `src/jobs/sweepJob.ts`
  - `src/jobs/register.ts`
  - `src/triggers/onIssueCreated.ts`
  - `src/triggers/onComment.ts`
  - `test/jobs/*.test.ts`
- **Contract:** the WP5, WP6 and WP7 exports, plus the kit `defineJob`, `enqueue` and `getJob`. Idempotency keys:
  - `screen:<issueId>:<segmentId>`
  - `extract:<issueId>:<segmentsHash>`
  - `sweep:<siteId>:<yyyy-mm-dd-hh>`
- **Required:**
  - Triggers skip requests outside the chosen project and requests with the `dz-sample` tag.
  - Screening uses the whole thread, and an unchanged `segments_hash` stops early.
  - Every case change writes an audit row and the issue property.
  - The sweep is capped at 200.
- **Acceptance:** `npx vitest run test/jobs` passes. The tests cover:
  - a flagged request creates a case;
  - an unchanged hash makes no AI call;
  - a new comment with an age moves day zero (T1 end to end with fakes);
  - `refused` becomes flagged;
  - `cap_reached` leaves the request "not checked";
  - the sweep caps at 200;
  - the triggers skip seeded and foreign-project requests.

  Then `npm run typecheck`.
- **Depends on:** WP2, WP5, WP6 and WP7.

### WP9: Rovo agent and actions (opus-high)

- **Goal:** design section 3.
- **Files:**
  - `src/rovo/screenRequest.ts`
  - `src/rovo/getCaseEvidence.ts`
  - `src/rovo/agent-prompt.md`
  - `test/rovo/*.test.ts`
- **Required:**
  - The `accountId` comes from the context, never from the payload.
  - The permission check happens first.
  - The cached path returns in under 1 s.
  - Both action handlers are wrapped in the kit's `runInRovoAction` (C7). The synchronous screen runs on the fast tier only: each attempt gets up to 40 s, the retry runs only if 8 s are left, and the whole call ends 45 s after the wrapper started, under the 55 s Rovo limit. Without the wrapper the kit would treat the action as a resolver and allow only 18 s; a test asserts both handlers are wrapped. Any timeout or `provider_error` returns the fail-safe "not safe to close". `extract` is always enqueued, never run inside the action.
  - The output JSON matches design 3.3 exactly, and the limits text is included.
- **Acceptance:** `npx vitest run test/rovo` passes. The tests cover:
  - no access;
  - cached;
  - fresh flagged;
  - fresh clear;
  - timeout fails safe;
  - an `accountId` in the inputs is ignored.

  Then `npm run typecheck` and `forge lint`.
- **Depends on:** WP8.

### WP10: resolvers (sonnet)

- **Goal:** implement `PanelApi` and `HomeApi` from `src/domain/api.ts`.
- **Files:**
  - `src/resolvers/panel.ts`
  - `src/resolvers/home.ts`
  - `test/resolvers/*.test.ts`
- **Required:**
  - Every panel method calls `canUserView` first.
  - Writes go through the rules and store modules, plus `appendAudit`, with the user's `accountId` from the context.
  - `startSweep` refuses when no project is set, a sweep is running, or the hourly limit is hit.
  - `getQuality` reads the bundled `eval/reference-result.json` (imported at build time) for the reference, plain and careful rows, so the page renders with no AI call; the site row comes from `latestEvalRuns()`.
  - `rerunEval` backs both **Run it on this site** and **Run again**. It uses the kit `canRerun` and the KVS `dz:evalRerun` key, and it is the only way `dz.eval` starts.
  - `draftReply` and `handoffSummary` call WP15.
- **Acceptance:** `npx vitest run test/resolvers` passes, then `npm run typecheck`.
- **Depends on:** WP7, WP8 and WP15. WP14's `evalJob` export is stubbed until WP14 lands; the orchestrator wires it.

### WP11: issue panel, the hero screen (fable)

- **Goal:** design 1.3 A, exactly. This is the screen judges remember.
- **Files:** `static/panel/**` (Vite, React, Atlaskit, `@forge/bridge`; the kit `AppShell`, `LoadingState`, `ErrorState`, `SampleLimitReached` and `LimitsLine`).
- **Inputs:** `PanelApi` and `PanelView` (pasted from `src/domain/api.ts`) and design 1.2 and 1.3 A.
- **Required:**
  - The four detail cards, each with its own color token, defined on `:root`-equivalent Atlaskit tokens, with a light and a dark value.
  - Quote highlights in the Messages drawer, using the `verify` offsets.
  - The disabled "Mark confirmed missing" button with its tooltip.
  - The seriousness suggestions, dashed and "suggested".
  - The Not-a-case dialog without an "unrelated" option.
  - The demo-timeline badge.
  - All states: not-checked, checking (skeleton in the final layout), clear, case, limit, error.
  - No stale-then-swap.
  - Text contrast of at least 4.5:1, measured.
- **Acceptance:**
  - `npm run build` and `npm run typecheck` pass.
  - `npx vitest run test/panel`: component tests with React Testing Library for the disabled button, the dialog options and the "Recorded" line.
  - Then light and dark screenshots of H1, H2 and H3 on the dev site, reviewed by the orchestrator (owner unlock needed for the site).
- **Depends on:** WP0 (contracts only; can start against a fake `PanelApi` on Dec 4).

### WP12: global page, Cases, Sweep and Settings (sonnet)

- **Goal:** design 1.3 B, C and E.
- **Files:**
  - `static/home/src/pages/Cases.tsx`
  - `static/home/src/pages/Sweep.tsx`
  - `static/home/src/pages/Settings.tsx`
  - `test/home/*.test.tsx`
- **Inputs:** `HomeApi`, the WP12s `App.tsx` (tabs and `AppShell`), `api.ts` (typed `invoke` wrapper) and `theme.ts`, and the kit `JobProgress`.
- **Required:**
  - Computed "days left" and "days in review" text.
  - The sweep sentence on the top card.
  - The Settings disclosure text and the "Your data" paragraph from design 1.3 E, word for word, next to the **Use AI** switch.
  - The Advanced "Sample dates" choice (see WP4), collapsed by default.
  - Add and remove sample data, with counts.
  - Every empty, loading and error state.
- **Acceptance:** `npx vitest run test/home` passes, then `npm run build` and `npm run typecheck`. Screenshots are reviewed by the orchestrator.
- **Depends on:** WP0 and WP12s. Integration needs WP10.

### WP12s: global page shell (sonnet)

- **Goal:** the frame every home tab sits in, so WP12 and WP13 build pages, not plumbing.
- **Files:** `static/home/src/App.tsx`, `static/home/src/api.ts`, `static/home/src/theme.ts`, `test/home/app.test.tsx`.
- **Inputs:** `HomeApi` pasted from `src/domain/api.ts`; the kit `AppShell`, `LoadingState`, `ErrorState` and `LimitsLine`; design 1.2 (accent and detail color tokens) and 1.3 B to E (tab names and order).
- **Required:**
  - Four tabs: Cases, Sweep, Check quality, Settings. The last tab is remembered per viewer in a try/catch-wrapped `localStorage`.
  - `api.ts`: one typed wrapper per `HomeApi` method over `@forge/bridge` `invoke`; errors are logged to the console and returned as a themed `error` state, never thrown into the UI.
  - `theme.ts`: the teal accent and the four detail colors, each with a light and a dark value.
  - Page components are lazy slots (`pages/*.tsx`) that WP12 and WP13 fill; until then each renders the kit `LoadingState`.
- **Acceptance:** `npx vitest run test/home/app.test.tsx` (tab switching, the error path), then `npm run build` and `npm run typecheck`.
- **Depends on:** WP0. Runs on Dec 1.

### WP13: Check quality page (sonnet)

- **Goal:** design 1.3 D.
- **Files:** `static/home/src/pages/Quality.tsx` and `test/home/quality.test.tsx`.
- **Required:**
  - Four rows: On Notice (measured when built), On Notice (this site, or the **Run it on this site** button with its cost line), Plain prompt, Careful prompt. The plain row shows the full prompt text; the careful row opens its prompt from "Show prompt".
  - Columns in this order: **Gives a start date**, **Quotes checked against the text**, **Trap tickets wrongly cleared**, then Found and False alarms.
  - "Cannot give a date" and "No quotes" in the plain row's cells.
  - The line "Quotes dropped because they were not in the text: N." under the table.
  - The footer line "Sample tickets were written with AI help."
  - A `stopped-daily-limit` site row says "Stopped at today's AI limit after N of 100 tickets."
  - The traps list expands.
  - The hash footer.
  - The refused re-run message.
- **Acceptance:** `npx vitest run test/home/quality.test.tsx` (column order, the two lines above, the button-then-row flow, the refused message) and `npm run build`.
- **Depends on:** WP0 and WP12s.

### WP14: eval scoring, eval job and local runner (sonnet)

- **Goal:** design 5.3 and 5.4.
- **Files:**
  - `eval/score.ts`
  - `src/jobs/evalJob.ts`
  - `scripts/eval-local.ts`
  - `test/eval/score.test.ts`
- **Required:**
  - The flag rule is `screen` true and at least one verified reaction quote.
  - Day-zero-right compares segment ids.
  - Traps are scored per design 5.2.
  - The eval job uses the kit `runEval` inside job steps (3 at a time). It makes no up-front reservation and never calls `checkAndReserve` or `record`: each call goes through `generateJSON`, which applies the caps. When a call returns `cap_reached`, the job stops, saves the row with `status: 'stopped-daily-limit'` and the count reached, and does not retry.
  - Nothing enqueues `dz.eval` except `rerunEval` (a person's click). The seeder never does.
  - Scoring fills every `EvalRow` field: start date right, quotes checked (`[in text, shown]`), traps wrongly cleared, found, false alarms, and `quotesDropped` (On Notice quotes that `verify` rejected).
  - The careful prompt is scored as written: its `startDate` against the label, and its quotes counted as in the text or not, never dropped or repaired.
  - `eval-local` refuses `--set golden` unless the SHA-256 of `eval/golden.json` equals `eval/LABELS.sha256`. With `--write-reference` it runs On Notice, the plain prompt and the careful prompt on the same fast model, and writes all three rows to `eval/reference-result.json`, which the build bundles.
- **Acceptance:** `npx vitest run test/eval` passes, with a hand-built result set giving known recall and precision. Then `npm run typecheck`.
- **Then the orchestrator** runs `npm run eval:local -- --set golden --write-reference` once (owner unlock U8) and checks K3.
- **Depends on:** WP2, WP5 and WP7.

### WP15: handoff summary and follow-up draft (sonnet)

- **Goal:** design 1.3 A (follow-up and handoff).
- **Files:**
  - `src/domain/summary.ts`
  - `src/domain/followup.ts`
  - `test/domain/summary.test.ts`
  - `test/domain/followup.test.ts`
- **Contract:**

  ```ts
  handoffText(body: CaseBody, segments: Segment[], issueKey: string, rule: string): string   // every line ends with [KEY, message N, date time]
  draftFollowUp(body: CaseBody, productWords: string | null): { text: string; askedFor: DetailKey[] }   // fixed template, no AI; asks only for not-found-yet details
  ```

- **Required:**
  - The E2B labels C.1.4, C.2.r, D, E.i, G.k and H.1 appear once each.
  - The line "Prepared by On Notice for review. Not a submission."
  - The draft never asks for consent, never gives medical advice, and includes "If this is an emergency, call your local emergency number."
- **Acceptance:** `npx vitest run test/domain/summary.test.ts test/domain/followup.test.ts`.
- **Depends on:** WP0.

### WP16: judge guide (sonnet)

- **Goal:** `docs/judge-guide.md`, from the outline in section 9, with screenshot placeholders that WP19 fills in. Step 12 pastes the "Your data" paragraph from design 1.3 E word for word, and step 10 holds the exact pre-close Automation rule that passed S5.
- **Acceptance:** the orchestrator follows it on a brand-new site with no other help (section 8).
- **Depends on:** WP12 and WP13.

### WP17: final polish pass (fable)

- **Goal:** one taste pass over both UIs: spacing, type scale, color contrast measured in both themes, motion for the "flagged" and "days left" counters (counters tick, never jump), and the copy rules in design 1.2.
- **Files:** `static/panel/**`, `static/home/src/pages/**` and `static/home/src/theme.ts`. Ownership transfers on Dec 12, after WP11, WP12 and WP13 are closed.
- **Acceptance:**
  - `npm run gate` passes.
  - Light and dark screenshots of every screen and state.
  - A short list of what still looks weak.
- **Depends on:** WP11, WP12 and WP13.

### WP18: limits line and copy audit (haiku)

- **Goal:** prove check 10, and catch British spellings and jargon.
- **Files:** `scripts/check-limits-line.mjs` and `test/copy.test.ts`.
- **Required:**
  - The script greps `static/**/src` and `src/rovo` for the exact limits sentence, and lists any page or answer without it.
  - The test fails on `colour`, `behaviour`, `organis`, `centre`, `adverse event` in UI strings outside the handoff summary, and on any emoji code point.
- **Acceptance:** `node scripts/check-limits-line.mjs` prints "limits line: all N screens", then `npx vitest run test/copy.test.ts`.
- **Depends on:** WP11, WP12 and WP13.

### WP19: captures (haiku, with the live site)

- **Goal:** the screenshots for the judge guide and the Devpost gallery, light and dark: H1 panel, Sweep result, Cases, Check quality, Settings disclosure, Rovo answer.
- **Files:** `docs/images/*.png` (literal names listed in WP16).
- **Acceptance:** the orchestrator reviews every image for readability.
- **Depends on:** WP17 and owner unlock U4.

### WP19s: offline smoke test (sonnet)

- **Goal:** the scripted offline smoke test in section 3, so every acceptance check that can be checked without a site is checked on every gate.
- **Files:** `scripts/smoke-offline.ts`, `test/fixtures/smoke-llm.json`, and the `smoke` script body in `package.json` (report the line to WP0's owner, who adds it).
- **Inputs:** the fakes in `test/fakes/` (WP0), `seed/requests.json`, the handler exports in `src/index.ts`, and section 3.
- **Required:** no network; no real timers (a fake clock pinned to Thu Dec 17, 2026); one output line per covered check; exit 1 on any failure; the fake LLM fails the run if it is asked for a prompt hash it has no answer for, so a prompt change forces a fixture refresh.
- **Acceptance:** `npm run smoke` prints "smoke: 10/10 checks ok" (checks 1 to 6 and 8 to 11), then `npm run typecheck`.
- **Depends on:** WP4, WP8, WP9, WP10 and WP14 (runs Dec 8 to 9, before K4).

## 6. Test plan and eval plan

- **Unit tests (Vitest):**
  - Domain: clock (at least 29), quotes and rules (at least 20), summary and follow-up.
  - AI with the fake `generateJSON`; Jira adapters with fixtures; store; jobs; Rovo; resolvers.
  - UI component tests for the panel and home.
  - Target: over 150 tests, with real counts recorded.
- **Type and contract tests:** `expectTypeOf` for `NotACaseReason`. Schema files are validated with Ajv against sample outputs, in `test/ai/schemas.test.ts`.
- **Live checks** (dev site, owner unlock): the 12 acceptance checks in section 3, with screenshots stored in the scratchpad and the best ones copied by WP19. There are no browser end-to-end tests, because Forge Custom UI runs inside Jira iframes. Instead, the offline smoke test (`npm run smoke`, WP19s) runs checks 1 to 6 and 8 to 11 through the real handlers with fakes on every gate, and the "Live" column of section 3 is walked by hand on each fresh site, using a printed checklist.
- **Eval:**
  1. Labels are frozen on Dec 2.
  2. WP5 tunes on `tuning.json` only.
  3. The reference run on golden happens once, Dec 8 (K3). It scores On Notice, the plain prompt and the careful prompt on the same fast model, and becomes `eval/reference-result.json`, which ships in the bundle.
  4. A golden re-run after any prompt change is allowed. The reference file is updated only with the owner's OK, and the prompt hash on the page changes with it.
  5. A judge site runs its own eval only when the judge clicks **Run it on this site**. Seeding never starts it (one run is about 220,000 of the 400,000 daily tokens).

## 7. Cut list (cut in this order; stop as soon as the plan fits)

1. `rovo:mcp` (stretch; never started unless all 12 checks pass by Dec 10).
2. US prescription mode (stretch).
3. The Automation step in the judge guide, only if S5 failed for Automation (keep the action and the agent-to-action demo).
4. The `get-case-evidence` action (keep `screen-request` and the agent).
5. "Send reply" posting (keep "Draft reply" with a copy button, and log the follow-up when the agent pastes it and clicks "I sent this").
6. `eu-medicine` mode in the UI (keep it in the clock code and tests; the video then shows only US).
7. Custom fields (only built if S4 passed; per the portfolio cut order they are the last On Notice item to go).

**Never cut:**

- the seeder;
- the judge guide;
- the Check quality page with both baselines (plain and careful);
- the `screen-request` action and spike S5;
- the video;
- verbatim quote checking;
- the never-suppress rule;
- the confirmed-missing gate;
- the clock;
- the limits line.

## 8. Fresh-site install test (Dec 9 to 10, and again Dec 12 to 14)

1. Provision a brand-new site with JSM Free (owner: `forge site provision`, or a new free Atlassian site created in the browser).
2. Install from the **install link only** (Developer Console → Distribution → Sharing). Never use `forge install` for this test.
3. Follow `docs/judge-guide.md` word for word, with a timer. Target: under 10 minutes to see the hero case.
4. Walk the "Live" column of the section 3 table (checks 1 to 11; checks 1 to 6 and 8 to 11 have already passed offline in `npm run smoke`). Record each pass or fail with a screenshot.
5. **Leave the site installed** and re-open it on Dec 21, after at least 7 days of no use, to check that nothing broke while idle (judging runs to Feb 3).
6. Record the token use from `kit_ai_call` for one full judge session, to check the $0.50 estimate.

## 9. Judge guide outline (WP16 writes it)

1. **What you need:** a Jira Service Management site (the Free plan, with 3 agents, works) and about 5 minutes.
2. **Install** from `<INSTALL_LINK>`. The install screen lists `api.anthropic.com`; here is why, and what is sent.
3. **Apps → On Notice → Settings:** pick your service project, then click **Add sample data**. This creates 40 made-up requests for "Calder & Finch Consumer Health".
4. **Sweep → Check the last 30 days.** Watch it find 6 possible cases, the late one first. Note the amber "Demo timeline" badge.
5. **Open "Question about my order".** See the four quotes, day zero at message 2, and the due date.
6. **Open the "I'm sure it's unrelated" request.** Try **Not a case...** and see that there is no such option.
7. **Write your own ticket** in the portal, for example "I took two Restwell gummies and woke up with hives, my daughter is 9". Refresh after about 2 minutes.
8. **Check quality:** On Notice against a plain prompt and a careful prompt, on 100 tickets with locked labels. The "measured when built" rows show at once; **Run it on this site** is optional and takes about 10 minutes.
9. **Rovo:** open the On Notice agent and say "Before I close <key>, check it for side effects."
10. **The pre-close rule:** a 2-minute Automation rule that asks the On Notice agent before a request is resolved, and reopens it on "Do not close" (S5 is required; if Automation failed it, this step shows the agent-to-action call instead).
11. **Clean up:** Settings → **Remove sample data**.
12. **Limits and privacy**, in plain words. This step pastes the "Your data" paragraph from design 1.3 E word for word, the same text Settings shows: "On Notice sends only the text of request descriptions and comments in the project you picked, and only to check them for side effects. It never sends names, emails, attachments or other projects. When **Use AI** below is off, nothing is sent; requests are then saved and wait for a person or for AI to be turned back on. Teams that need text to stay inside Atlassian can switch On Notice to Atlassian-hosted models (Forge LLMs), which run on the Atlassian platform; this option is off by default and is not yet tested at full quality." Then the limits line, the caps, and that ticket text may contain health information.

## 10. Owner unlock needed (exact commands; none of these are run by agents)

| Id | Step | Exact command or place | Needed by |
| --- | --- | --- | --- |
| U1 | Log in the Forge CLI | `forge login` | Nov 29 (spikes) |
| U2 | Register the app (creates the app id in `manifest.yml`) | `forge register "On Notice"` | Nov 29 |
| U3 | Set the API key per environment (prompts for the value; never echo it) | `forge variables set --encrypt ANTHROPIC_API_KEY -e development`, then the same with `-e production`. Then redeploy | Nov 29 / Dec 9 |
| U4 | Set the caps and tiers | `forge variables set LLM_DAILY_TOKENS_PER_INSTALL 400000 -e production`, `forge variables set LLM_MONTHLY_USD_GLOBAL 40 -e production`, `forge variables set LLM_TIER_EXTRACT fast -e production` | Dec 9 |
| U5 | Deploy | `forge deploy -e development`; then `forge deploy -e production` | Nov 29 onward / Dec 9 |
| U6 | Install on the dev site and the video site | `forge install --site <dev-site>.atlassian.net --product jira -e development`; `forge install --site <video-site>.atlassian.net --product jira -e production` | Nov 29 / Dec 3 |
| U7 | A fresh test site | `forge site provision`, or create a free site in the browser | Dec 9 |
| U8 | Use the Anthropic key locally for S6 and the eval runs | The key lives in `/Users/arvind/Documents/Hackathons/Codegeist 2026/.secrets.env`; load it into the shell environment for `npm run eval:local`; never print it | Nov 30 / Dec 8 |
| U9 | The Claude Console workspace `codegeist-2026` with a monthly spend limit that covers Dec 1 to Feb 3 | console.anthropic.com → Workspaces → Limits | Nov 30 |
| U10 | The install link | Developer Console → On Notice → Distribution → Sharing → copy the link | Dec 9 |
| U11 | Seed the video site on **Thu Dec 3** with real dates, and never re-seed it. If the seeder is not deployed by noon, create H1 by hand in the portal that afternoon (K2) | Video site → On Notice → Settings → Advanced → Sample dates: "Real dates, for recordings" → Add sample data. Hand fallback: the video site's customer portal → new request "Question about my order" with message 1 from `seed/requests.json`, then add message 2 as a customer comment | Dec 3 |
| U12 | Commit the labels hash before WP5 starts, then commit by concern and push | Owner's session (`git -C ... commit`; the owner creates the remote) | Dec 2 onward |
| U13 | Publish the GitHub repo (public, MIT) | Owner creates the remote and pushes | Dec 19 |
| U14 | Upload the video to YouTube (public) | YouTube Studio | Dec 19 |
| U15 | Devpost submission | devpost.com, from `docs/submission-form.md` | Dec 20 to 21 |
| U16 | Decide the name against Vigil's "day 0" wording. **Done Nov 28: On Notice** (slug `on-notice`; it was Day Zero). Always show it with its line, "On Notice: side-effect intake for Jira Service Management", where the name stands alone | Owner decision | Dec 3 (before the video site is seeded, since the app title shows) |

## 11. Risks

| Risk | Likelihood | Impact | What we do |
| --- | --- | --- | --- |
| A judge sees Vigil (device-complaint clocks, "day 0 with a quote") and thinks we are the same | Medium | High | Lead with detection in an ordinary ticket and with the validity rules; name the device lane as out of scope; the name is On Notice, not a "day 0" name (U16) |
| No public example of a consumer-health brand on JSM | Certain | Medium | Say it plainly. Argue from the duty (any help desk), JSM's 65,000+ Service Collection customers, and the Novo and Roche cases |
| S1: triggers do not fire for portal activity | Low to medium | Medium | Polling fallback (K1); judge-guide timing changes |
| S2: API comments are authored by the app | Medium | Low | Transcript-in-description seeding |
| S4: custom fields don't show in queues | Medium | Low | Entity property JQL plus the Cases tab |
| S5: cross-agent or Automation calls don't work | Medium | High (the bonus claim leads with the reusable action) | S5 is required and runs on the first unlock day, leaving time to retry by Dec 4; fall back to agent-to-action only, then to On Notice's own agent, and say what is untested |
| The agent is blocked at deploy ("Agent not allowed", as CounterSign hit) | Low to medium | High for the bonus | Neutral prompt with no medical-advice wording. Spike S0 deploys the agent on the first unlock day. The actions stay usable from the panel and resolvers without the agent |
| A judge's site runs out of AI for the day | Low | Medium | Seeding spends no tokens and the eval runs only on a click; the reference rows need no AI |
| Health text goes to Anthropic | Certain | Medium (judge trust) | Disclose on the install screen, in Settings, the README and the judge guide; send no identities; the provider switch exists |
| Judges' sites lack Rovo credits, or Rovo is off | Low (demo sites include Rovo) | Medium | Everything except the agent works without Rovo; the guide says so |
| Demo timeline looks like faked dates | Low | High | Amber badge on every shifted date; never shift real requests; the video site uses real dates |
| Scope: 22 work packages (19 plus the small WP3s, WP12s and WP19s) in 7 build days alongside other entries | High | High | Strict cut list (section 7); K4 on Dec 10; fix-only days Dec 12 to 14 |
| Hidden rivals in the closed Devpost gallery | Medium | Medium | The differences (detection, validity rules, baseline, pre-close guard) are concrete and demoable; we do not claim "first" |
| The key runs out or the caps trip during judging (to Feb 3) | Low to medium | High | Global $40 a month cap, Console spend limit, themed limit message; owner checks spend weekly in January |
| A model id or price changes before Feb 3 | Low | Medium | Model ids are environment variables (`LLM_MODEL_FAST`, `LLM_MODEL_SMART`); a change is one `forge variables set` plus a redeploy |
| Eval: On Notice fails to beat the baseline | Medium | Medium | K3 honesty rule; the default script already says "the same number" if so, and the first three Check quality columns show what a prompt alone cannot do |
| The careful prompt matches On Notice on recall | Medium | Low | That is the honest result and the page shows it; the start-date, checked-quote and trap columns are the claim |

## 12. Advisor review applied (2026-11-28)

Source: planning repo `docs/11-build-readiness-review.md`, section 3 (verdict: ready with changes).

| # | Change | Where it landed |
| --- | --- | --- |
| 1 | Hero cue: H1 message 2 adds "They kept him in the hospital overnight." (inpatient admission) | design 1.3 A mock, 1.4 and 4; WP4 "Required" and acceptance; README example |
| 2 | Video opening and hero lines; "Hospital stay" chip with its quote | `docs/video-script.md` rows 0:00 and 0:18; design 1.4 |
| 3 | Vigil facts replaced with the verified repo facts; submission leads with screening an ordinary support queue | research R1 row, feature table and 3.5; `docs/submission-form.md` "What it does" |
| 4 | Careful-prompt baseline on the same model; start date, checked quotes and traps wrongly cleared first; "Quotes dropped"; the AI-help line | design 1.3 D, 2.3 (`dz_eval_run`), 2.7, 5.1, 5.3; `QualityView` and `EvalRow` in WP0; WP10, WP13, WP14; check 8 |
| 5 | "The same number" is the default video wording | `docs/video-script.md` row 2:30; K3 |
| 6 | Kit alignment: path, `KIT_VERSION` and the kit's own sync script; no app calls to `checkAndReserve` or `record`, no `installId`, no up-front reservation; migrations through `runMigrations` in `installTrigger`; C7 on the Rovo path; reaper every five minutes | Section 0 rules, WP0, WP5, WP7, WP9, WP14; design 2.1, 2.2 (kit manifest block), 2.6, 3.3; `CLAUDE.md` |
| 7 | WP4 depends on the kit `ensureComment`; the hero's patient detail is in message 2 | WP4, WP6 (seeded comments take their author role from the seed file); design 4 |
| 8 | Seeding never starts the eval; the reference ships in the bundle; "Run it on this site" is a button | design 1.3 D, 2.6, 2.8, 4; WP10, WP14; section 6; check 8 |
| 9 | S5 required; agent deploy spike (S0) on the first unlock day; the bonus field names the reusable action first | Section 1, milestones, cut list, risks; design 3.5; `docs/submission-form.md` |
| 10 | One plain privacy paragraph: what is sent, the off switch, the Forge-hosted option | design 1.3 E and 6; judge guide step 12 |
| 11 | `eval/scenarios.md` moves to WP3s (sonnet) with a frozen hash; `App.tsx`, `api.ts`, `theme.ts` move to WP12s | Section 4; WP3s, WP3a, WP12s, WP12, WP13; design 5.1 |
| 12 | Each acceptance check marked automated or not; one offline smoke test for the rest | Section 3 table; WP19s; WP0 `gate`; section 6 |
| 13 | K2 noon insurance: create H1 and its second message by hand on the video site | K2; milestones; U11 |

**Declined:** none.

**Judgment calls, so the next session knows:**

- The careful prompt runs only in the reference run, not in a judge's on-site run, to keep an on-site run near 220,000 tokens under the 400,000 daily cap.
- On the Rovo path both action handlers are wrapped in the kit's `runInRovoAction` (C7, decided in the kit's own review: up to 40 s per fast attempt, the whole call done by 45 s), so the 40 s budget stays and the extract is always enqueued.
- The Forge-hosted option is described in the privacy paragraph as off by default and not yet tested at full quality, because that adapter is not on the tested path.

**Kit contract requests (the frozen contract in planning `docs/10-final-ideas.md` section 5 was not changed):**

None open. The three On Notice needs were already taken up in the kit's own review (`forge-agent-kit/docs/build-plan.md`, last section) and are used here as written:

- `ensureComment` (kit change 1, contract C13). Kit note followed: a seeded comment shows the app as author, so On Notice maps the customer role from its seed file.
- `runInRovoAction` with up to 40 s per attempt (kit change 6, C7).
- The `v0.1.0-rc1` types-and-stubs pre-release at 12:00 Nov 29 (kit change 5), so WP0 scaffolds on rc1.
- Main should still paste kit contract Part 3 into this repo's `CLAUDE.md` "Shared kit contract" section after `v0.1.0` (kit release step 5).

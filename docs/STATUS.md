# On Notice: build status

Updated Sat, Dec 5, 2026. Development is version 3.7.0 (kit v0.3.3), installed on cg26-build (Jira and JSM,
project SUP, service desk 1) and one-atlas-jjei (project ONDEMO). Production is 2.6.0, shared
with anyone through the Distribution page's install link (installed on cg26-clean by the judge
test below; the link is in the private planning repo,
`codegeist-2026/docs/install-links/on-notice.txt`, never in this repo). App id
`ari:cloud:ecosystem::app/70377f22-3224-4c39-8036-825906520bd2`. The repo is public on GitHub
(`origin`, branch `main`).

## Second-user checks on one-atlas-jjei (Sat, Dec 5, 2026)

These checks ran as the test user "Arvind Dev". This user is not an admin (Jira User, JSM agent,
Confluence User, no Jira administration). On ONDEMO they can browse the project but not administer
it. A JQL count shows 0 ONDEMO requests to them, so they see the project the way a portal
customer does: only their own requests. Nothing was reseeded or deployed. Captures are in
`docs/screens/live/second-user-*.png`.

1. **Portal request (S1): pass.** At 01:11 UTC the test user raised ONDEMO-41 ("Question about
   the sleep gummies", request type Other questions) in the ONDEMO help portal, using the judge
   guide's wording. At the first check, under 3 minutes later, the `dayzero` property was
   `{"status":"valid"}`. At the second check, the owner's panel showed "Possible case" with all
   four details quoted (patient "my wife", the reporter, reaction "my wife fainted", product "The
   sleep gummies"). Day zero is Sat, Dec 5, 2026, and due if serious is Mon, Dec 28, 2026.
   Captures: `second-user-portal-form.png`, `second-user-portal-sent.png`,
   `second-user-screened-panel.png`. S1 now passes for a real portal customer, not only for
   requests made through the API.
2. **Settings as a non-admin: pass.** The lock line "Only a Jira admin can change On Notice
   settings. You can still see them here." shows at the top. Every select, the text box, Save
   settings, the Use AI checkbox (with a "View only" tag) and Add/Remove sample data are disabled.
   The only controls that respond are the Cases filters, Open Sweep and the Advanced disclosure.
   Captures: `second-user-settings.png`, `second-user-settings-lower.png`.
3. **Rovo agent: pass.** The test user switched to the On Notice agent and sent one prompt: "Before
   I close ONDEMO-41 and ONDEMO-5, check them for side effects." The agent flagged ONDEMO-41 (the
   user's own request) with its quote. It said "Do not close this request until a person has
   reviewed it." For ONDEMO-5, which this user can't open, it said "I could not check ONDEMO-5
   because you don't have access to that request, or it doesn't exist." No ONDEMO-5 content
   appeared. The limits line closed the answer, and the reply took about 40 seconds. Capture:
   `second-user-rovo.png`.

Verified: everything quoted above, read from the live pages, the REST replies and the captures.
Inferred, not tested:
- The Advanced radios are disabled for non-admins. This is from code
  (`static/home/src/pages/Settings.tsx`); they were not clicked.
- The agent let ONDEMO-41 through because the test user reported it. `canUserView` asks
  `mypermissions` for BROWSE_PROJECTS on the issue. A plain `GET /rest/api/3/issue/ONDEMO-41` from
  the test user's browser returned 404, for both keys.
- Times on the panel show in the owner's profile time zone (5:11 pm for 01:11 UTC). This was not
  looked into further.
- The page shift from the lock line (see Sun, Nov 29) was not measured.

## Fresh-install judge test on cg26-clean (Fri Dec 4, 2026)

- Followed `docs/judge-guide.md` as a judge, from the production install link: Get app, choose
  cg26-clean, Install. The site had no service space, so "Support" (SUP) was made from the
  General service management template. Settings: picked Support (SUP), Save settings; Add sample
  data made 40 requests; Sweep found 6 (the seed's expected 6); SUP-1's panel showed a possible
  case, day zero Mon Nov 16, due Tue Dec 8, with the four details and quotes.
- Guide fixed where it disagreed with the app: create a space if there is none, pick and save
  the project in Settings before Add sample data, the Sweep is its own tab, the panel opens from
  the request toolbar's On Notice button, and every admin setting is listed.
- Bug found: Cases said "No possible cases yet" after the Sweep found 6, until a reload. Root
  cause: Atlaskit Tabs keeps a visited panel mounted, and Cases loads only on mount
  (`static/home/src/pages/Cases.tsx`). `App.tsx` now remounts Cases each time it is selected and
  the usage line on every tab change; `test/home/app.test.tsx` pins it.
- Gate (HEAD 84c49fc): tests 896 passed + 8 skipped (64 files), smoke 10/10, typecheck, lint 0,
  build ok, forge lint "No issues found". Deployed once: development 3.7.0, production 2.6.0.
  Live after the deploy: Sweep then Cases shows 6 open, SUP-5 past due
  (`docs/screens/live/clean-install-cases.png`, `clean-install-panel.png`).
- Not run on cg26-clean, to save quota: the portal request (step 4), Rovo (step 5; the site has
  no Rovo chat checked) and the on-site quality run (step 6).

## The limits line in other agents' answers, and the cg26-build restore (Fri Dec 4, 2026)

- Gate (kit v0.3.1, HEAD 8d82a4d): tests 894 passed + 8 skipped (64 files), smoke 10/10, typecheck,
  lint, build and `forge lint` clean. Deployed with verification on: development 3.2.0, production
  2.1.0. Both development installs show "Up-to-date" (minor versions roll out by themselves).
- S5 again on one-atlas-jjei: the draft Studio agent "Close-check helper (demo)", with only On
  Notice's two tools and no instructions, answered "Can I close ONDEMO-5?" with "No, you should not
  close ONDEMO-5", the verdict, the quote, "2 business days past due" and, now, the limits line word
  for word as its last paragraph (`docs/screens/live/s5-second-agent-limits.png`). The `mustSay`
  field from 8d82a4d fixed the paraphrase that dropped it. The agent stays a draft, never published
  (`docs/screens/live/s5-draft-agent.png`).
- Studio saves an empty "Untitled Agent" draft every time Create > Agents opens the editor; the
  Unpublished tab held 16 of them (some from earlier S5 runs, five from this one). They were left
  alone: the account is shared with the other entries' sessions, and an empty draft shows nowhere.
- cg26-build: the uninstall test emptied Forge storage, so the kit's seed index is gone while the 40
  sample requests (SUP-1 to SUP-40, label `dz-sample`, demo timeline properties) are still in Jira.
  "Add sample data" would have made 40 duplicates and left the old ones orphaned (Remove only knows
  the index). Instead Settings was saved again (project SUP) and a Sweep rebuilt the cases from the
  existing requests (44 read, 10 open cases; 17% of the day's AI limit). Settings therefore says
  "No sample data on this site", and Remove sample data will not remove SUP-1 to SUP-40.
- **That restore is not a working demo.** `src/jira/segments.ts:251-254` treats a request as sample
  data only when the kit's seed index knows it (`lookupSeed`), so SUP-1 to SUP-40 now read as real
  requests: no demo timeline, no seed author roles. Every case shows day zero Fri, Dec 4, 2026 and
  "15 business days left"; nothing is past due. SUP-43 (fish oil, screened clear on Dec 3) is now
  flagged with Pollenward Allergy 24 as its product, which needs a look.

## Kit v0.3.3 and the cg26-build reseed (Fri Dec 4, 2026)

- Kit v0.3.3 synced (fb13e48; supersedes v0.3.2's privacy patch). `JobProgress` now says "Waiting
  to start…" before the first answer, so `test/home/job-progress.test.tsx` was changed to expect it.
  Gate exit 0: tests 894 passed + 8 skipped (64 files), smoke 10/10, typecheck, lint, build and
  `forge lint` clean. Deployed once with verification on: development 3.3.0, production 2.2.0; both
  development installs "Up-to-date".
- Adopting existing sample requests in "Add sample data" (the lead's preferred fix) was dropped.
  The kit exports no way to record an existing object in `kit_seed_object`, and the comments are
  seeded too (the transcript fallback is off), so adoption meant the app writing the kit's own table
  for 40 requests and every comment (order numbers, matched by body text) around kit rule 6. The
  right home is a kit export (for example `adoptSeedObject`); that is a kit request, not done here.
- Fallback A instead: JQL found exactly 40 `dz-sample` issues, all in SUP-1 to SUP-40; each was
  deleted only after its label was read again (40 of 40, 204). SUP-41 to SUP-44 were not touched.
  Add sample data then made SUP-45 to SUP-84 with their demo timelines; a Sweep at 21:0x UTC
  checked 44 and found 10. Cases shows 10 open, SUP-49 "Past due by 2 business days" first (day
  zero Mon, Nov 9), each sample row with its Demo timeline badge (`docs/screens/live/reseed-cases.png`).
  The old dz_case rows for SUP-1 to SUP-40 remain but never show: `listCases` drops keys the user
  cannot see.
- **Fixed in dev 3.5.0 / prod 2.4.0:** Settings' sample line counted sample *cases* (dz_case), so it
  said "No sample data" right after Add and "6 sample requests" after the Sweep while 40 existed. It
  now counts the kit's seed index (`src/store/seedIndex.ts`); live on cg26-build it says "40 sample
  requests on this site." (`docs/screens/live/fit-settings-1280.png`).
- **Fixed in the same deploy:** at a 1280 px window Jira gives the page about 835 px, and the Cases
  table clipped its last column. "Days in review" now sits under the status, dates break after the
  weekday, and `static/home/scripts/fit.mjs` checks every tab at 835 px. Live:
  `docs/screens/live/fit-cases-1280.png`.
- **SUP-43 stays flagged; a person decides.** "Felt queasy after the fish oil"
  ends "I think it was the food"; the recall net did not fire and the screen flagged it, which follows
  the rule that "the customer thinks it's unrelated" never clears a case. Its product showed as
  "Pollenward Allergy 24" because `productNamed` read "capsules" as a pill form. Fixed in dev 3.6.0 /
  prod 2.5.0: the form-word try uses `SAME_FORM` and needs every other word to be the product's own,
  so the row shows "oil capsules", Not on your product list (`docs/screens/live/sup43-row-1280.png`).
  SUP-42 "sleep tablets" likewise no longer shows as Pollenward. Offline, tuning and seed mappings and
  the recall net are unchanged (tuning 13/13 found, 2/31 false alarms; seed 6/6, 0/34).
- **The video:** `docs/video-script.md` dates are recomputed with the clock for the Dec 4 reseed and a
  Dec 17 recording: H1 (SUP-45) is "Past due by 7 business days" that day.

## Personal data and production (Fri Dec 4, 2026)

- Kit v0.3.0 synced. `src/privacy/adapter.ts` collects account ids from `dz_audit.actor` and
  from case bodies (in `dz_case` and in the audit's before and after copies), each with its latest
  write time, and erases a closed account by swapping its id for "a removed account", keeping the
  rows. Tests: `test/privacy/adapter.test.ts`. The weekly trigger has not run live for On Notice
  yet; the kit's handler passed live on cg26-build (the lead's harness, 200/204).
- Issue properties survive uninstall. SUP-42's `dayzero` property read `{"status":"confirmed"}`
  before and about 3 minutes after uninstalling from cg26-build. Forge storage is soft-deleted
  instead ([Atlassian's data lifecycle](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/)).
  The app was reinstalled at once, so cg26-build's Forge storage now starts empty.
- Production: `ANTHROPIC_API_KEY` set through `forge.sh`, deployed 2.0.0 with verification on.
  Distribution saved (Sharing with anyone, Jira, the GitHub policy and terms URLs).

## Live bring-up (Thu Dec 3 to Fri Dec 4, 2026)

Spike results are in build-plan section 3 ("Spike results"). In short: S2, S3, S4 (entity
properties) and S6 pass; S1 passes for API-made requests (and for a real portal customer since Dec 5);
the agent deploys, but cg26-build has no Rovo chat, so S0's chat half and S5 wait on a
Rovo-enabled site. Spike Q3 (MCP) is a shared spike for the other entries, not in this plan.

Spike S5 on one-atlas-jjei (Fri Dec 4, 2026). Both halves pass (the second-agent half after the
`rovo:mcp` fix below). This is the exact rule for judge guide step 10. It was built over the Automation public
API, PUT `/gateway/api/automation/public/jira/{cloudId}/rest/v1/rule/{uuid}`, and is enabled; its
uuid is `01a240a1-3715-7f11-bfe2-da70e73f2f18`.

1. Name "On Notice pre-close check (ONDEMO)", scoped to project ONDEMO.
2. Trigger: Work item transitioned, to status Resolved.
3. Use Rovo agent: On Notice, prompt "Before I close {{issue.key}}, check it for side effects."
4. Condition: `{{agentResponse}}` contains "Do not close".
5. Comment on work item (internal): "On Notice pre-close check moved this request back:" and
   `{{agentResponse}}`.
6. Transition work item to In Progress.

The test resolved ONDEMO-1 over REST (transition 761). About 10 s later the request was back in
In Progress, with a comment by "Automation for Jira". The comment named the request as a smart
link and held two quotes, "All four details ... were found", "Do not close this request until a
person has reviewed it in the On Notice panel." and the limits line. ONDEMO-1 was left In Progress.

For the second agent, Studio (home.atlassian.com/studio, site one-atlas-jjei) Create > Agents >
Add tools at first listed actions from Pass Muster and StillTrue, but none from On Notice
(searches "On Notice", "close" and "flagged" all missed). Root cause: Studio lists an app's actions
only through a `rovo:mcp` server. Our `action` modules matched theirs (GET, inputs, descriptions,
the agent's `actions` list); the one difference was that both listed apps declare `rovo:mcp` with
their action keys as `tools` and On Notice did not. Adding `rovo:mcp` (`on-notice-mcp`, tools
`screen-request` and `get-case-evidence`; no new scopes, `forge lint` clean) and deploying 2.8.0
made both actions appear as "Check a request for side effects (development)" and "Show why a
request was flagged (development)" (`docs/screens/live/s5-studio-tools.png`). A draft Studio agent
with only those two tools and the instruction "Before you say a request can be closed, call the On
Notice tool that checks a request for side effects, and follow its answer" answered "Can I close
ONDEMO-5?" with "No, you should not close ONDEMO-5", the verdict "Do not close without review",
the quote, all four details and "2 business days past due (Due: Dec 2, 2026)"
(`docs/screens/live/s5-second-agent.png`). The due date comes only from On Notice's action, so the
call ran; the action writes no log line on success, so the logs do not show it. The second agent's
reply paraphrased and left out the limits line. Studio's "Add subagent" makes an inline sub-prompt,
not a link to an existing agent. Unsaved Studio drafts do not persist; the test agent was never
published.

Flows verified in the live app (headless Chrome on the signed-in profile, `scripts/live/browse.mjs`):

- SUP-41: decide "not serious", Confirm case: "Confirmed by a person", "No US deadline for
  non-serious reports. Keep the record for 6 years."
- SUP-42: Draft reply, Send reply ("Reply sent and logged", follow-up logged), then Mark confirmed
  missing on the patient and the reaction, a decision and Confirm case.
- SUP-44 (the customer blames food, Pollenward): stays flagged as `needs-details` (trap T2 holds
  live); Not a case with "Test or spam message" sets `not-a-case`.
- SUP-43 (fish oil, not on the product list): screened clear, which is right.
- A comment on SUP-41 re-extracted 11 s later; the panel showed "Message 1 of 2".
- Cases tab: due soonest SUP-2, 6 open.

Bugs found live and fixed, each with a test:

- The recheck never ran: Forge SQL refuses `LIMIT ?` (ER_WRONG_ARGUMENTS 1210).
  `src/store/recheck.ts` writes the number; the SQL fake now rejects `LIMIT ?`.
- `cap_reached` from the kit's spend lock (not the daily limit): a Sweep's 40 screens hit it at 16%
  of the day. Screens and extracts retry it until the kit's last try (`src/jobs/retry.ts`).
- Every Sweep after the first in a UTC hour failed: Forge SQL's duplicate-key error keeps the
  MySQL detail in `e.context.debug`, which kit v0.1.1's `isDuplicateKeyError` does not read, so
  kit `enqueue` threw instead of returning the existing job. App-side shim `dupSafeEnqueue`
  (`src/platform/kit.ts`, bound in `src/runtime.ts`); the kit fix was reported to Main.
- Failed extracts were never redone: kit job keys never expire and the extract key is the thread's
  hash, so a re-screen got the old failed job back. SUP-1, SUP-4 and SUP-5 (seeds H1, H4, H5) sat
  at `possible` with no details. An extract that finds the AI unavailable now marks the request for
  the hourly recheck, a re-screen that gets an old finished extract marks it too, and the recheck
  starts the extract under a key with the mark's time.

Quality finding, not fixed (needs tuning tickets first): first-person requests ("I took...",
"I get a pounding headache") leave the patient "Not found yet" (SUP-42, SUP-44), and SUP-42's
extract also missed the reaction.

Evals against the real API (current prompts):

| Run | Found | False alarms | Start date | Quotes in text | Cost |
| --- | --- | --- | --- | --- | --- |
| Tuning (44), On Notice | 13/13 | 0 | 13/13 | 60/60 | $0.015 |
| Tuning, plain prompt | 12/13 | 0 | | | |
| Tuning, smart tier extract | 13/13 | | | 61/61 | under $0.15 (estimate; cost line lost) |
| Golden (100), On Notice, scores only | 35/36 | 2 | 32/36 | 170/170 | $0.037 a run, run twice |
| Golden, plain prompt | 36/36 | 4 | | | |
| Live check (`DZ_LIVE_CHECK=1`) | 8/8 | | | | about $0.02 |

Golden misses traps T1 and T3. `eval/reference-result.json` was not rewritten; Check quality on the
site still shows the older reference (35/36, start date 31, plain 34). Total spend about $0.11 plus
the smart-tier runs.

Note: Sweeps changed the sample data's state on cg26-build. Another app, "StillTrue", is also
installed there.

## Gate

`npm run gate:offline` (sync-kit check, test, smoke, typecheck, lint, build) after the second
home page polish, on `/opt/homebrew/bin/node` (Sun, Nov 29, 2026). Exit code 0, with the default
5 s test timeout and no retry.

- Kit: "The vendored kit ... is clean" (`src/kit/KIT_VERSION` is `v0.1.1`; see "Kit v0.1.1 sync")
- Tests: 880 passed, 8 skipped (888); files 62 passed, 1 skipped (63), and 63 test files are on
  disk. The skipped file is the live check (`test/live/kitLive.test.ts`, needs `DZ_LIVE_CHECK=1`).
- Smoke: "smoke: 10/10 checks ok" (acceptance checks 1 to 6 and 8 to 11). Check 1 reads
  `sweepResult` once before the queue drains (`pending > 0`) and once after (`pending == 0`).
- Typecheck: backend and both UIs clean. Lint: 0 warnings. Build: panel and home bundles built.
- Screens: `node static/home/scripts/screens.mjs` retook every `docs/screens/home-*.png`
  (48 images of 33 scenes, 1200px wide, 2x; 35 changed) with no page or console error;
  `node static/panel/scripts/screens.mjs` retook every `docs/screens/panel-*.png` (39 images,
  760px wide, 2x) with exit 0. The panel was not changed: 36 of its images came out byte for
  byte the same and 3 differ by a few bytes (the spinner frame, the text caret). Neither script
  is in the gate.
- Skeletons: `node static/home/scripts/skeletons.mjs` says "the skeleton matches the page" for
  all 10 checks (Cases before its code arrives, Cases, Sweep, Check quality and Settings, each
  at 1280 px and 390 px; every part within 1 px). Not in the gate.
- Contrast, measured on the rendered pages (bar 4.5:1), both PASS:
  `node static/panel/scripts/contrast.mjs` lowest 5.01:1;
  `node static/home/scripts/contrast.mjs` lowest 5.16:1. Disabled controls are not judged
  (WCAG 1.4.3 leaves them out).

The gate ran on the final code tree before the commits were split, and again after the code
commits with the same numbers. Only the final tree was gated, not each commit on the way.
The full `npm run gate` still waits on its last step, `forge lint`, which needs the Forge CLI login.

## Second home page polish (Sun, Nov 29, 2026)

Five things the first pass left weak, each judged on the production build in the harness at
1280 px and 390 px, light and dark. Nothing has run on a site yet.

**Cases: one clean product name.** The Product column mixed names with the customer's own words
("Pollenward" next to "the gummies" and "the serum"). `productNamed` (`src/ai/aliases.ts`, code
only, no AI) matches the words to the Settings product list: a name or nickname first, then a
brand word with the spelling allowance, then a form word in the product's own form (capsules are not pills); two products that both fit leave the
next try to pick, and no single answer means no match. `productShown` fills `CaseRow.product`
with the list's name, or with the customer's words plus `productMatched: false`, and the table
then shows the words in quotes over "Not on your product list". The verified quote on the case
and the panel are unchanged. Both the Cases list and the Sweep result go through `toCaseRow`,
so they agree.

**Sweep: one bar from the click to the end.** The page drew the kit's queue bar, then an
indeterminate bar, then its own count. It now draws one box (`RunBox`) with one bar (`RunBar`):
the share of requests checked, 0 at the click, full and green when done, part-filled with a
warning sign when a run ends with requests unanswered. While the job queues the checks the
headline is the job's own step line ("Starting the checks: 20 of 40 requests", reworded in
`src/jobs/sweepJob.ts`), read with `kit.getJob`; job state still holds counts only. The Sweep
page no longer uses the kit's `JobProgress`.

**Sweep: a refusal moves nothing.** "Already running" and the hourly limit used to add a note
above the steps. The note now takes the subtitle's place under the title. That slot
(`.dz-sub-stack`) stacks the subtitle and every refusal sentence in one grid cell, so it is as
tall as the tallest of them at any width, and the button and the steps stay where they are.

**Skeletons that match their pages.** The Settings skeleton drew two of three cards and the
Quality one stopped at the table, so both pages grew when the data landed. The skeletons now lay
out the page's own words, unseen, in the page's own classes (`.dz-ghost::before { content:
attr(data-text); visibility: hidden }`), and draw one bar per line the browser wraps them to, so
a skeleton is as tall as its page at every width. The words are CSS content: no text node, so
nothing for a screen reader, a search or a test to find. Fixed words live in
`static/home/src/pageText.ts`, which the pages and the skeletons both read; words that depend on
data use a stand-in of the same length ("00 of 00"). `skeletons.mjs` measures every part of each
skeleton against the loaded page and exits 1 above 1 px. It also found that the Cases skeleton
`App` shows before the Cases code arrives had no page head, so the whole page dropped by the
head's height; it has one now.

**Check quality: even tiles.** The three counts of hits now say "More is better." where the two
counts of mistakes say "Fewer is better.", so all five tiles have the same four lines. On a
phone the fifth tile takes the whole last row instead of leaving half a row empty.

**Still weak, judged from the screenshots:**

- Cases at 1200 px: a long product name wraps to three lines ("Fernlight Retinol Night Serum")
  while Days left has room to spare.
- On a phone both tables scroll sideways (seven and six columns), and the "Day zero is..." note
  under the Cases table scrolls with it.
- `home-sweep-queueing-*`: the headline says "Starting the checks: 20 of 40 requests" over an
  empty bar. The bar counts finished checks, and none has finished yet; a judge may read the
  two as disagreeing.
- Settings for a non-admin: the read-only lock line is added above the cards after the data
  lands, so that page still moves down by one line. Admins (the judges) do not see it.
- The skeletons stand for the most common data: Check quality with no run on the site yet, and
  Cases with the sample data's summary. Other data (a finished site run, a longer deadline
  sentence) can still differ by a line. A product list longer than four lines does not: the box
  has a fixed height.
- Panel: unchanged in this pass. The two leftovers under "Home page polish" still stand (the
  lone last seriousness option in two cases, and `panel-state-checking-*` drawing the options
  two across).

**Found on the way (for Main):**

- `CaseRow.productMatched?: boolean` is an additive field on the frozen contract
  (`src/domain/api.ts`), and `CaseRow.product` now holds the Settings name when one matches.
- The `dz.sweep` step message changed from "Queuing checks: N of M" to "Starting the checks:
  N of M requests" because the page shows it as its headline.
- `toCaseRow` takes an optional `products`; a caller that passes none gets the customer's words
  unmarked, as before.
- Kit need, unchanged: `JobProgress` cannot be told to keep one bar across the queue and the
  work after it, which is why Sweep draws its own. Check quality and Settings still use it.
- Shell-rule slip: `static/home/scripts/skeletons.mjs` was once edited with a `cd ... && python3`
  heredoc. Every other edit used the edit tools.

## Home page polish and the Sweep result fix (Sat, Nov 28, 2026)

The global page (Cases, Sweep, Check quality, Settings) got the pass the panel had. Everything
below was judged on the production build in the harness (`dev.html?scene=<name>&theme=<light|dark>`),
never in Jira: nothing has run on a site yet.

**Frame.** One small row with the name and one line of what it does, then the tabs. Jira titles
the page, so the kit `AppShell` title is gone. The home page now uses one kit UI component,
`JobProgress`; the frame, the skeletons (`static/home/src/components/Skeletons.tsx`), and the
empty, limit and error states (`components/States.tsx`) are the app's, left-aligned, in the
final layout. The limits line and the AI usage line close every tab and every state.

**Cases.** A "Due soonest" card answers the first question (the request, its date and "Past due
by 2 business days" or "5 business days left"), next to the past-due and open counts. The table
is sorted soonest first; Days left is bold, red when past due; dates stay on one line with "if
serious" under a date that holds only once a person decides seriousness. The summary shows on
the Open filter only.

**Sweep.** A real bug, confirmed by Main: the page read `sweepResult` as soon as the `dz.sweep`
job finished, which is before the per-request checks it queued have run, so it showed "0 found".
`sweepResult` now returns counts (`total`, `checked`, `pending`, `waiting`, `failed`) with the
cases found so far, over the requests the caller can browse (`visibleIssueKeys` runs first).
Child completion comes from the kit status of the run's `screenJobIds` and of the extract job a
screen records (`ScreenJobState.extractJobId`); job state still holds no issue data. The page
polls every 3 seconds while `pending` is above 0 and shows "Checked 23 of 40 requests" in a box
that keeps its height from queueing to done; cases appear as they arrive. After 10 minutes
(200 reads) it stops and says "The check is still running. Come back later to see the rest."
A run is remembered in `localStorage` (`dz:home:sweep`, 24 hours) so a reload picks it up. A
finished run that left requests unanswered shows a warning icon and a part-filled bar, with
"3 will be checked after the AI limit resets" and "1 request could not be checked this time".
With no project picked the one button is "Open Settings".

**Check quality.** One sentence leads ("On Notice found 35 of 36 real cases and gave the right
start date for 31. A one-line prompt on the same AI model found 34, with no start date and no
quotes to check."), then five numbers each with the one-line prompt's number under it, then
every number side by side. "Fewer is better." sits under the two counts where a small number
is the good one. The careful prompt opens in a full-width row of its own (in the first cell it
squeezed every number to three lines). A non-admin sees why the run button is off, in view.

**Settings.** One 760px column of cards. A non-admin gets a lock line at the top, read-only
fields, and the Use AI switch with a "View only" pill and "Only a Jira admin can change this."
Sample data removal asks first, in place.

**Panel leftover.** Five plain seriousness options go three across from 660px
(`criteriaColumns`), and the last one spans the two columns left in its row, so "Other
important medical event" shares a row with "Birth defect" and the columns come out even.

**Still weak, judged from the screenshots:**

- `home-sweep-queueing-*`: the kit bar is caught mid-glide, so light and dark differ by a few
  pixels of bar. The bar itself changes kind twice in a run: the kit's queue bar, an
  indeterminate bar while the first read is out, then the count.
- A refused Sweep ("Already running", the limit) adds its note above the steps, which moves
  them down by the note's height. It appears only after a click.
- Quality proof tiles: three of the five have an empty line where the other two say "Fewer is
  better.".
- The Settings skeleton draws the first two cards only, and the Quality skeleton does not draw
  the lines under the table, so both pages grow downward when the data lands.
- Panel, read from the code and not seen rendered: seven plain seriousness options with one
  suggestion (a cosmetic) still end on a lone option, and under 660px five options keep two
  columns (three rows, the last one alone).
- `panel-state-checking-*`: the panel skeleton still draws the seriousness options two across,
  where a case with one suggestion now shows three across. Not changed. (Those two images were
  retaken and differed only by the spinner frame, so the committed ones are the earlier takes.)

**Found on the way (for Main):**

- `failed` is an extra count in the `sweepResult` contract (additive): a screen job that failed
  counts as checked but not answered, and the page says so.
- `src/jobs/screenJob.ts` was edited (it records `extractJobId`), which is outside the three
  files Main named for the fix. Nothing else there changed.
- `earliest.quote` prefers the reaction quote in the day-zero message over the first quote
  found there. The contract only says "quote".
- `waiting` is read from the screen job's saved `not-checked` outcome, so a result read long
  after the recheck has caught up can still say "N will be checked after the AI limit resets".
  The wording is Main's and is not exact while AI is switched off (nothing resets then).
- A screen job that failed is not retried by a later Sweep: the job key is the same, so the
  kit returns the finished job. Not changed.
- "On the same AI model" on Check quality is inferred from design 1.3 D, the header of the
  committed reference file and the `extractTier()` default: `eval/reference-result.json`
  itself records no model name.
- Kit needs (not edited, `src/kit/` is synced): a compact `AppShell`; left-aligned `EmptyState`
  and `ErrorState`; and `JobProgress` keeping room for its "Step N of M" line so the box does
  not grow when the first step arrives.
- Shell-rule slips during this work, all harmless and reviewed afterward:
  `test/home/sweep.test.tsx` was once rewritten with a `cd ... && python3` heredoc, and the
  Settings styles were appended to `static/home/src/home.css` with `cat >>`. Every other edit
  used the edit tools. A few Bash calls also ran two commands (`...; echo "exit=$?"`); the
  gate's exit code above comes from one of those, with no pipe in front of it.

## Rename and panel polish (Sat, Nov 28, 2026)

**Rename.** The product is On Notice (slug `on-notice`). "Day zero" stays as the in-app word for
the day the legal clock starts; the `dz` prefix, the `dayzero` property keys and the eval labels
are unchanged. No prompt text held the product name, so `PROMPT_HASH` is still `fb94650f...e117`.

**"Day zero" is explained in view** the first time it is used: one line (`DAY_ZERO_LINE`,
`src/brand.ts`) under the clock in the panel and under the Cases table. It was a tooltip before.

**The polish pass (Main's review, items 1 to 7):**

1. *Patient quote "my cheek".* Root cause, proven with live calls (about $0.03 to $0.04 of the
   $0.10 allowed): only the mocks produced it. The real extract found no patient for H2, because
   the request never said who was hurt. The H2 and H5 sample requests now give an
   age ("I'm 29", "I'm 67"), the real extract quotes it, and both mocks carry that quote. A test
   fails if a mock quote is not in the seed text. On top of that the Patient card now reads "The
   customer who sent this request" when the customer writes about themself (`writerIsPatient`,
   `static/panel/src/components/DetailCards.tsx`), with their words under it as the evidence.
2. *Two limit messages.* The panel shows its own message once. The kit `SampleLimitReached` is gone.
3. *"Sample tokens".* Both footers now read "AI used today: 3% of today's limit. Resets at
   7:00 pm." (`static/shared/UsageLine.tsx`; the time is the viewer's own). The kit `LimitsLine`
   is not used.
4. *Big title.* The panel draws one small row with the name: about 40px from the top of the
   panel to the clock, where the kit `AppShell` took about 120px (Main's measure). It turns the
   Atlaskit theme on itself (`enableTheme`, `static/panel/src/context.ts`).
5. *Quote chips.* A quote that wraps is one block with balanced lines, not one chip per line.
6. *Seriousness options.* They differ by product type, so the section says so in one line on a
   cosmetic: "The product type is cosmetic, so this list adds Infection and Significant disfigurement."
7. *Layout.* "Past due by 2 business days" is on one line from a 700px panel up (measured in the
   harness at 660 to 800px: the third clock column is 1.17 times the others and the count is
   16px). The error state uses the same left-aligned layout as the other quiet states. The
   skeleton now draws every section of a case, with the real headings and hints.

**Still weak, judged from the screenshots:**

- Fixed since: the H3 clock now names the open detail ("Still open: reaction.") and says once
  when the clock starts, each column on one line; the EU date reads "If not serious: Wed, Mar 3,
  2027" on one line; H2 now shows eight options in four rows (the mock-only option is gone).
- Fixed since: `panel-h3-*` had "Other important medical event" alone in its row (Death sits in
  the suggested box). Five plain options now go three across; see "Home page polish".
- Under 700px the clock values wrap to two lines; under 620px the clock stacks. No real Jira
  panel width has been measured (nothing has run in Jira).

**Found on the way, not changed (for Main):**

- Fixed: the limit message no longer says "will be checked tomorrow". The hourly `dz-recheck`
  trigger (`src/triggers/recheck.ts`, design 2.6 "The recheck") checks marked requests by
  itself, oldest first: never while AI is off, 25 a run, and it stops before the last 100,000
  tokens of the day. The panel says so, with a separate AI-off message.
- Fixed: the real extract gives no seriousness hint for H2 (now 3 of 3 runs, last in the live
  check below), so the panel and smoke fixtures no longer suggest "Significant disfigurement".
  Tests that need a suggestion use `withDisfigurementSuggestion` (`test/panel/helpers.tsx`).
- The fixtures say `MODELS.extract` is `claude-sonnet-5-5`; the live extract ran on `claude-haiku-5-5`.
- The video site uses product type supplement, so H2's two cosmetic options will not show there.
- The demo line ("sample dates are shifted back so you can see a late case") is on every sample
  request with shifted dates, including ones that are not late (H2, H3).

## Live kit check (Sat, Nov 28, 2026)

Latest, on kit v0.1.0: `DZ_LIVE_CHECK=1 npm test -- test/live`, 8/8 on claude-haiku-5-5. Screen:
H1, H2 and H5 flagged, O1 clear. Extract: H1 has a hospital stay hint; H2 (reaction "blistered
cheek") and H5 (reaction "dizziness") have none. 15,032 tokens, about $0.02; the key was in no
log line.

The first run, on rc1:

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

WP11 (the issue panel) is built in `static/panel`, with a local harness that takes its
screenshots and measures its contrast (`static/panel/scripts/`). WP17 (final polish) has had one
pass on the panel (see "Rename and panel polish"). On the global page that pass changed only the
footer line and the note under the Cases table.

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

## Kit v0.1.1 sync (Sat, Nov 28, 2026)

`src/kit/` is at `v0.1.1` (kit commit d6faeef), nothing edited. Gate numbers: tests 862 passed,
8 skipped (870); 61 files passed, 1 skipped (62), and 62 test files are on disk (was 859 and
61: one new file, `test/resolvers/kitAccess.test.ts`; the unwrap and icon-lint tests went away
with the code they pinned, one `cjsInterop` test came in). Smoke 10/10, typecheck, lint 0 and
build clean. Run on a machine at a load of 50 to 130, where the default 5 s test timeout made
two or three Settings and shell tests flake (they pass alone); the final count was taken with
`vitest run --maxWorkers=2 --testTimeout=60000`.

- **Sync fallout:** `isAdmin` may now return a plain boolean, so `test/fakes/kit.ts` wraps it in
  `Promise.resolve` before `.catch`.
- **Adopted, and deleted:** the kit bridge fake (`setInvoke`, `router`, `requestJira`) replaces
  the app's `customInvoke` override and wrapper fake (`test/fakes/forgeBridge.ts` is now one
  line; `static/shared/invoke.ts` is a plain `invoke`). `kitUiVitePreset({ cjsInterop: true })`
  replaces the icon unwrap and its lint rule; the production build rendered Settings and Quality
  with plain default icon imports (home screens exit 0). `stateFor` now limits what the browser
  sees of `dz.screen` and `dz.extract` job state to the outcome.
- **Not applicable:** `runInJob`/`DEFAULT_TEST_JOB` (no deep import or local copy in the app),
  `getInstallId` (the app never reads the install id).
- **Kept, read against the code but not tried on screen:** `AppShell compact` (16px heading;
  the panel's small-font name row is pinned by `test/panel/states.test.tsx` and sits in the
  panel's own padding), `ErrorState align="left"` (one title; the panel says two short parts),
  `LimitsLine atLimit="line"` (`UsageLine` also uses the Jira profile time zone and says "less
  than 1%"). Revisit if the panel frame is ever simplified.
- **Screens:** all home and panel screenshots retaken on the production build (exit 0); six PNGs
  changed (animation frames). Opened Cases (light), Sweep (dark), Settings (light) and the panel
  H1 (dark): compact title, icons, and the usage line show correctly. The other theme of each
  was retaken but not opened.

## Kit v0.1.0 sync (Sat, Nov 28, 2026)

`src/kit/` is at `v0.1.0` (kit commit 3d4614f). Nothing in the kit was edited. What changed in
the app:

- **Caps:** `applyKitEnvDefaults()` is gone; `src/runtime.ts` calls `kit.init({ dailyTokens:
  400000, evalRerunsPerDay: 1, appName })`. `EVAL_RUNS_PER_DAY` is 1 (one run is about 220,000
  of the 400,000 daily tokens), so the second run of a day is refused (smoke check 8).
- **Job owners:** every `enqueue*` takes an owner. Resolvers pass the caller, everything else
  null. `src/resolvers/kitAccess.ts` gives `registerKitResolvers` two rules: `canViewJob` lets any
  On Notice admin follow eval and seed runs (a Sweep stays with its starter, as its state lists
  request keys), and `isAdmin` for `kit.setAiEnabled` is `canAdministerOnNotice`, the Settings rule.
- **Use AI switch:** Settings now flips it through `kit.setAiEnabled` for admins and shows the
  kit's answer, not the click; others see it read-only with "Only a Jira admin can change this."
- **Fakes:** the copied `test/fakes/kit/` and the `@forge/llm` vitest alias are deleted; tests use
  `src/kit/testing/*`. `test/fakes/forgeBridge.ts` stays as a thin wrapper over the kit's bridge
  fake, because the kit fake has no `requestJira` (the panel's context read) and no `router`.
- **Hashes kept:** the kit's `labelsHash`/`promptHash` hash canonical JSON (of the labels, and of
  the per-call prompt hashes). The reference uses the `eval/golden.json` bytes and `PROMPT_HASH`,
  so the app keeps its own (`test/eval/kitHashes.test.ts` shows the difference).
- **UsageLine kept** (`static/shared/UsageLine.tsx`): v0.1.0's `LimitsLine` has the same words, but
  at the limit it turns into "This sample has used today's AI limit", which repeats the panel's
  limit message and calls real work a sample; and the panel shows the reset on the Jira profile
  clock. It now says the kit's "AI is turned off for this site." when AI is off.
- **Test anchors moved to v0.1.0 behavior:** `JobProgress` says nothing before the first answer
  and passes the whole status to `onDone`; `ErrorState` shows a long one-line title; the kit
  `LimitsLine`/`SampleLimitReached` copy.

## Kit rc1 findings (history: every way the real kit rc1 differed from contract.md or from our stand-ins)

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
9. **LimitsLine copy** is "AI used today: X of Y sample tokens. Resets at midnight UTC." On
   Notice's own "Triage aid ..." line stays above it. Since the panel polish neither screen uses
   the kit component (see "Kit findings from the panel polish").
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

## Kit findings from the panel polish (for kit v0.1.0)

Four kit UI components the panel used at the rc1 sync are now drawn by the app. Nothing in
`src/kit/` was edited. `static/panel/src/kit.ts` lets only `LoadingState` through, and
`test/panel/kit-ui.test.tsx` pins that list and still checks how the four kit components behave,
so the next sync shows what changed in them.

1. **`LimitsLine` words.** "12,400 of 400,000 sample tokens" and "midnight UTC" are jargon to a
   support agent. Both screens use `static/shared/UsageLine.tsx`: "AI used today: 3% of today's
   limit. Resets at 7:00 pm." It reads the same `kit.limits` answer (`resetsAt`, shown on the
   viewer's clock). The kit contract gives v0.1.0 the same words, so the global page can go back to
   the kit line then.
2. **`SampleLimitReached` beside an app's own limit message.** Its words are fixed ("This sample
   has used today's AI limit. Everything else still works..."), so an app that says what happens
   to the user's own work says the limit twice. The contract has the v0.1.0 `LimitsLine` show
   `SampleLimitReached` at the limit. In the panel that would bring the second message back in the
   footer, so the panel needs a way to keep the one-line form at the limit, or it keeps its own line.
3. **`AppShell` in an issue panel.** It always draws a 24px title under an accent bar. Jira
   already titles the panel, so that row was about 120px of repeated name. v0.1.0 adds `padding`
   and `minHeight` but still has the title row; a compact or no-title option would let the panel
   use it again. Until then the panel draws its own frame and calls `view.theme.enable()` itself.
4. **`ErrorState` is centered.** Every other panel state starts at the left, so a failure made the
   content jump sideways. The panel draws its error in its own quiet-state layout. The global page
   still uses the kit `ErrorState`, `EmptyState`, `LoadingState`, `JobProgress` and `AppShell`.

## Waiting on a site or account

- Spikes S0 to S6 (S0 agent deploy, S2, S3 timeline, S5 Automation calling `screen-request`).
- `forge lint`, deploy, install, Rovo, and Forge variables (owner commands, build-plan section 10).
- Service desk request type ids (`servicedeskapi`), and issue-link navigation out of the iframe.
- Confirm the sentence about Anthropic not training on API data before it ships in copy.
- UI screenshots, light and dark, of every screen in Jira (nothing has run in Jira). The panel
  has 37 from the local harness in `docs/screens/`; the global page has none.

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

1. Main: decide the open items under "Found on the way, not changed" (the "checked tomorrow"
   sentence and the H2 mock option are fixed).
2. WP16: judge guide draft.
3. Kit synced at `v0.1.0`. Next: the full `npm run gate` (needs `forge lint`) and the owner unlock list.
4. WP17 (Fable): final polish, then WP19 screenshots once a site exists.

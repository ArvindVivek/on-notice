# On Notice: Devpost submission (ready to paste)

Every field below is final except the three `<...>` placeholders: `<INSTALL_LINK>` (from the private
planning repo, `codegeist-2026/docs/install-links/on-notice.txt`; never commit it here), `<YOUTUBE_URL>`
and `<GITHUB_URL>`. Numbers come from the shipped reference result (`eval/reference-result.json`, the one
judges see on Check quality without running anything) and the gate on Dec 4, 2026 (896 tests passed).

## Project name

On Notice

(Where the name stands alone, such as a card: "On Notice: side-effect intake for Jira Service Management".)

## Tagline

Finds the side-effect reports hiding in ordinary support tickets, and starts the legal clock from the day they arrived.

## Category

Apps for Specialized Industries (healthcare)

## Bonus prizes

Select **Best Rovo Agent** and **Best app with Atlassian MCP**. (A submission can win one bonus; claiming
both only raises the odds.)

### Bonus write-up (paste as is)

On Notice adds a pre-close safety check to Rovo. Its `screen-request` action takes a request key and
answers either "safe to close" or "do not close without review", with the customer's exact words that
triggered it, the four details a valid report needs, and the due date. A second action,
`get-case-evidence`, returns the checked quotes for one case. Both are GET actions, so agents started by
Automation can call them too, and both are wrapped so a timeout answers "not safe to close" rather than
"clear".

The same actions are published through a `rovo:mcp` server (`on-notice-mcp`), which is how Rovo Studio's
**Add tools** lists them for any other agent. We tested both halves live: an Automation rule reopened a
resolved request when the action said "do not close", and a separate Studio agent given only these two
tools answered "Can I close ONDEMO-5?" with "Do not close without review", the quote, the four details and
the due date. The On Notice agent (`rovo:agent`) uses the same check in chat. Every answer ends with the
limits line: On Notice is a triage aid, and a person confirms every case.

As AI agents close more tickets with nobody reading them, something has to notice the side effect before
the ticket is gone. This check is built to be that something, and to be reused by any agent.

## Links

| Field | Value |
| --- | --- |
| Install link | `<INSTALL_LINK>` |
| Demo video | `<YOUTUBE_URL>` |
| Source code | `<GITHUB_URL>` (MIT) |
| Judge guide | `<GITHUB_URL>/blob/main/docs/judge-guide.md` |

## What it does

On Notice screens an ordinary support queue for the side-effect reports nobody labeled. Supplement, over-the-counter medicine and cosmetics brands answer customers on a normal help desk, and now and then a customer mentions a bad reaction in passing, inside a question about shipping or a refund. Nobody files it as a complaint. In the US, a serious one must reach the FDA within 15 business days. **The clock starts the day the company receives the message: a support ticket counts, whether or not anyone has read it.**

On Notice reads every new request and comment in your Jira Service Management project and flags the ones that may describe a side effect. For each one, it shows the exact words for the four details a valid report needs (a patient, a reporter, a reaction and a product), with each quote checked word for word against what the customer wrote. It sets day zero at the message where the last of those details arrived, and shows the due date with the rule and the holidays it skipped.

It also enforces the two rules that real companies have been warned for breaking:

- **A customer's "I'm sure it's unrelated" is recorded but never clears a case.** There is no button for it.
- **A detail can't be marked "missing" until someone has asked for it.** On Notice drafts the follow-up, posts it and logs it.

A **Sweep** looks back over the last 30 days and lists every possible case, the most urgent first. **Check quality** scores On Notice against a plain one-line prompt and a careful prompt on the same model and the same 100 made-up tickets, with answers locked before any tuning. On Notice found 35 of 36 real cases with 2 false alarms, set the right start day for 31 and checked all 168 of its quotes; the plain prompt found 34 with 5 false alarms and gives no start day or quotes; the careful prompt found 32 with no false alarms and the right start day for 25. Of 11 trap tickets written to catch known mistakes, On Notice wrongly cleared 1 and each prompt 2. Sample tickets were written with AI help.

For Rovo, On Notice adds an agent and a `screen-request` action, also offered as MCP tools. Any agent or automation that is about to close a request can call it, and gets back "do not close without review" and the quote that triggered it.

On Notice is a triage aid, not a validated system of record. A person confirms every case, and On Notice never files a report.

## How it meets the technology requirement

On Notice is a Forge app (Node.js 22 runtime) that integrates with **Jira Service Management** and **Rovo**:

- Jira Service Management: issue event triggers for new requests and comments, an issue panel on every request, a global page, issue properties indexed for JQL, and portal replies posted through the JSM API.
- Rovo: a `rovo:agent`, two `action` modules, and a `rovo:mcp` server that lists them as tools for other agents.
- Forge platform: Forge SQL, Forge KVS, a Forge queue with a consumer, scheduled triggers, Custom UI, and declared egress to one outside host (`api.anthropic.com`) for the AI calls.

## How we built it

- **Forge, on Jira Service Management.** Two Jira event triggers feed a Forge queue. A five-minute scheduled reaper restarts stuck jobs, and an hourly recheck picks up requests that waited out an AI limit.
- **Custom UI (React and Atlaskit)** for an issue panel and a global page with Cases, Sweep, Check quality and Settings, in light and dark themes.
- **Forge SQL** for cases, an append-only audit trail and eval runs. **Forge KVS** for settings and rate limits. **Issue properties** with entity-property indexing so cases can be searched in JQL.
- **Claude through a small provider interface.** A fast model (`claude-haiku-5-5`) screens every ticket, tuned toward "if unsure, flag it". A second call extracts the four details with quotes. Both use structured output with a JSON schema, and code validates again.
- **Code, not AI, decides everything that matters.** It checks every quote is an exact substring of the message (after whitespace normalization), applies the validity rules, and computes the deadline with a pinned US federal holiday table. There are 896 automated tests, including 43 clock tests built from the regulation text, and an offline smoke test of the whole flow.
- **A labeled eval** of 100 made-up tickets with 11 trap cases. The labels were frozen with a SHA-256 hash before any prompt existed. A separate 44-ticket set was used for tuning. Two baselines run on the same fast model: a plain one-line prompt and a careful prompt that names the four details and the "unrelated" rule. The reference result ships in the app, so a judge sees it with no AI call; **Run it on this site** repeats it on demand.
- **Rovo:** an agent, two GET actions so Automation-triggered agents can call them, and an MCP server so Studio agents can add them as tools.
- **Costs are capped** per install per day and globally per month, and the app shows a themed message at the cap.

## Challenges we ran into

- **Day zero is a moving target.** A report is only valid once all four details exist, and customers often give the patient's age in a later message. We made day zero the message where the last detail arrived, and wrote the trap tickets to test it.
- **A model that "finds" words nobody wrote** would be worse than useless in a compliance tool. Every quote is checked word for word in code, and failures are dropped, not shown.
- **Business days** are not defined in the statute. We count Monday to Friday, skip US federal holidays from a pinned table, refuse to guess past the table, and show the rule in a tooltip.
- **Jira won't let an app back-date a ticket,** so sample data on judges' sites uses a labeled "demo timeline". Real requests are never shifted.
- **Making the AI fail safe.** If the model refuses or times out, On Notice flags the request for a person rather than calling it clear.

## Accomplishments that we're proud of

- The never-suppress rule and the confirmed-missing gate are built into the product, not left to policy. These are the two failures named in FDA's March 2026 warning letter to Novo Nordisk.
- An honest scoreboard inside the app: On Notice against a plain prompt and a careful prompt on the same model, on locked labels, with the hashes shown.
- A pre-close check that other Rovo agents can reuse, aimed at the moment when no human is reading the ticket.
- 896 tests, a clean `forge lint`, and the judge flow checked from the install link on a brand-new site.

## What we learned

- For supplement, OTC and cosmetics brands, the safety duty starts at the help desk, and those brands have no safety software.
- Getting validity right matters as much as detection. The recent enforcement cases were about reports that were found and then wrongly thrown out.
- A small fast model plus strict code checks gives what a prompt alone cannot: a start date and quotes that are checked in code. You can prove it only if you lock the answers first.

## What's next for On Notice

- A US prescription-drug mode (15 calendar days for serious and unexpected reports) and medical-device rules.
- Follow-up clocks for new information on an existing case.
- E2B(R3) export for hand-off to a safety database.
- Multilingual follow-up drafts and per-brand product dictionaries.
- A Marketplace listing for consumer-health brands, with the Forge LLM option for teams that need text to stay inside Atlassian.

## Built with

forge, jira-service-management, rovo, forge-sql, forge-kvs, typescript, react, atlaskit, vite, vitest, claude, anthropic-api

## What data is sent outside Atlassian

The text of request descriptions and comments in the project you pick is sent to Anthropic (`api.anthropic.com`), only to screen it and extract quotes. On Notice adds no names, emails or attachments, and sends nothing before a project is picked. The outside host is listed on Atlassian's install screen. Settings has a **Use AI** off switch; while it is off, nothing is sent. Ticket text can contain health information; see the privacy policy (`<GITHUB_URL>/blob/main/docs/privacy.md`).

## Testing instructions for judges

You need a Jira site with Jira Service Management (the Free plan works), and Rovo for step 7.

1. Open `<INSTALL_LINK>`, click **Get app**, choose your site and click **Install**. If the site has no service space yet, click **Create space** and pick any service management template.
2. Click **Apps**, then **On Notice**, and open **Settings**. Under **Service project**, pick your service space and click **Save settings**.
3. Under **Sample data**, click **Add sample data** (40 made-up requests; a progress bar shows the two steps).
4. Open **Sweep** and click **Check the last 30 days** (about two minutes; it finds 6). Then open **Cases**.
5. Open the request "Question about my order" and click the **On Notice** button in its toolbar to see the four details, the quotes and the due date.
6. Optional: send your own request from the customer portal, for example "The sleep gummies help, but my wife fainted the morning after and hit her head." The panel flags it within about one to three minutes.
7. In Rovo chat, pick the **On Notice** agent and say "Before I close <key>, check it for side effects."
8. Open **Check quality** to see the measured results at once. **Run it on this site** is optional (about 10 minutes).

Admin settings (all on the Settings tab; a Jira admin or an admin of the picked space can change them):

| Setting | Default | What it does |
| --- | --- | --- |
| Service project | None | The one space On Notice checks; nothing is checked until one is picked |
| Reporting rules | US supplements, OTC and cosmetics | 15 business days for serious cases, or the EU medicines rule |
| Product type | Supplement | Supplement, OTC medicine, cosmetic or medicine |
| Time zone | America/New_York | Decides which day a message arrived on |
| Products and nicknames | The sample brand's three products | Used for the Product column |
| Use AI | On | Off stops every AI call |
| Advanced > Sample dates | Shifted back to show a late case | "Real dates" keeps sample requests on today's dates |
| Remove sample data | | Deletes only the requests On Notice made |

No Jira admin toggle is needed for the Rovo agent or the MCP tools: once installed, the agent shows in Rovo chat and the tools show in Rovo Studio's **Add tools**.

The full guide: `<GITHUB_URL>/blob/main/docs/judge-guide.md`.

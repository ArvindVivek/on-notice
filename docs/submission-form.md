# On Notice: Devpost submission (pre-filled)

Fill in only the `<...>` placeholders before submitting. Replace every bracketed number with the real value from the Check quality page and the gate on the submission day. Never round up.

## Project name

On Notice

On Notice: side-effect intake for Jira Service Management

(Use the second line wherever the name would stand alone, such as a listing title or a card. On the Marketplace "notice" often means a banner. The name was Day Zero until Nov 28, 2026; "day zero" stays in the app as the term for the day the legal clock starts.)

## Tagline

Finds the side-effect reports hiding in ordinary support tickets, and starts the legal clock from the day they arrived.

## Category

Apps for Specialized Industries (healthcare)

## Bonus prize claims

| Bonus | Claim | Evidence the judges need |
| --- | --- | --- |
| Best Rovo Agent | A reusable `screen-request` Rovo action that any agent or Automation rule can call before closing a request, plus the On Notice agent that uses it | `manifest.yml` actions `screen-request` and `get-case-evidence` and module `rovo:agent` (`on-notice-agent`); video at 3:05 (the pre-close rule firing); judge guide steps 9 and 10; the source in `src/rovo/` |

## Links

| Field | Value |
| --- | --- |
| Install link | `<INSTALL_LINK>` |
| Demo video | `<YOUTUBE_URL>` |
| Source code | `<GITHUB_URL>` (MIT) |
| Judge guide | `<GITHUB_URL>/blob/main/docs/judge-guide.md` |

## What it does

On Notice screens an ordinary support queue for the side-effect reports nobody labeled. Supplement, over-the-counter medicine and cosmetics brands answer customers on a normal help desk, and now and then a customer mentions a bad reaction in passing, inside a question about shipping or a refund. Nobody files it as a complaint. In the US, a serious one must reach FDA within 15 business days. **The clock starts the day the company receives the message: a support ticket counts, whether or not anyone has read it.**

On Notice reads every new request and comment in your Jira Service Management project and flags the ones that may describe a side effect. For each one, it shows the exact words for the four details a valid report needs (a patient, a reporter, a reaction and a product), with each quote checked word for word against what the customer wrote. It sets day zero at the message where the last of those details arrived, and shows the due date with the rule and the holidays it skipped.

It also enforces the two rules that real companies have been warned for breaking:

- **A customer's "I'm sure it's unrelated" is recorded but never clears a case.** There is no button for it.
- **A detail can't be marked "missing" until someone has asked for it.** On Notice drafts the follow-up, posts it and logs it.

A **Sweep** looks back over the last 30 days and lists every possible case, the most urgent first. **Check quality** scores On Notice, a plain one-line prompt and a careful prompt on the same model and the same 100 made-up tickets, with answers locked before any tuning. Only On Notice gives a start date and checks every quote against the text; the prompts wrongly cleared [__] and [__] of 12 trap tickets, On Notice [__]. On Notice found [19] of 20 real cases, the plain prompt [__], the careful prompt [__]. Sample tickets were written with AI help.

For Rovo, On Notice adds an agent and a `screen-request` action. Any agent or automation that is about to close a request can call it, and gets back "do not close without review" and the quote that triggered it. As AI agents close more tickets, fewer people read them; something has to notice the side effect.

On Notice is a triage aid, not a validated system of record. A person confirms every case, and On Notice never files a report.

## How we built it

- **Forge, on Jira Service Management.** Two Jira event triggers feed a Forge queue. A five-minute scheduled reaper restarts stuck jobs.
- **Custom UI (React and Atlaskit)** for an issue panel and a global page with Cases, Sweep, Check quality and Settings.
- **Forge SQL** for cases, an append-only audit trail and eval runs. **Forge KVS** for settings and rate limits. **Issue properties** with entity-property indexing so cases can be searched in JQL.
- **Claude through a small provider interface.** A fast model (`claude-haiku-5-5`) screens every ticket, tuned toward "if unsure, flag it". A second call extracts the four details with quotes. Both use structured output with a JSON schema, and code validates again.
- **Code, not AI, decides everything that matters.** It checks every quote is an exact substring of the message (after whitespace normalization), applies the validity rules, and computes the deadline with a pinned US federal holiday table. There are [__] unit tests, including [29] clock cases built from the regulation text.
- **A labeled eval** of 100 made-up tickets with 12 trap cases. The labels were written by a different model from the one that wrote the prompts, reviewed by a second agent, and frozen with a SHA-256 hash before any tuning. A separate 30-ticket set was used for tuning. Two baselines run on the same fast model: a plain one-line prompt and a careful prompt that names the four details and the "unrelated" rule. The reference result ships in the app, so a judge sees it with no AI call; **Run it on this site** repeats it on demand. Sample tickets were written with AI help.
- **Rovo:** an agent and two GET actions, so Automation-triggered agents can call them too.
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
- [__] tests, a clean `forge lint`, and the full judge flow working on a brand-new free site in under 10 minutes.

## What we learned

- For supplement, OTC and cosmetics brands, the safety duty starts at the help desk, and those brands have no safety software.
- Getting validity right matters as much as detection. The recent enforcement cases were about reports that were found and then wrongly thrown out.
- A small fast model plus strict code checks does what even a careful prompt cannot: a start date, checked quotes and no trap cleared by the customer's opinion. You can prove it only if you lock the answers first.

## What's next for On Notice

- A US prescription-drug mode (15 calendar days for serious and unexpected reports) and medical-device rules.
- Follow-up clocks for new information on an existing case.
- E2B(R3) export for hand-off to a safety database.
- Multilingual follow-up drafts and per-brand product dictionaries.
- A Marketplace listing for consumer-health brands, with the Forge LLM provider option for teams that need text to stay inside Atlassian.

## Built with

forge, jira-service-management, rovo, forge-sql, forge-kvs, typescript, react, atlaskit, vite, vitest, claude, anthropic-api

## What data is sent outside Atlassian

The text of request descriptions and comments in the project you pick is sent to Anthropic (`api.anthropic.com`), only to screen it and extract quotes. On Notice adds no names, emails or attachments, and sends nothing before a project is picked. The outside host is listed on Atlassian's install screen. Settings has a **Use AI** off switch; while it is off, nothing is sent. Teams that need text to stay inside Atlassian can switch to the Atlassian-hosted model option (Forge LLMs), which is off by default. Ticket text can contain health information; see the judge guide's privacy section.

## Testing instructions for judges

1. Install from `<INSTALL_LINK>` on any Jira Service Management site; the Free plan works.
2. Open **Apps → On Notice → Settings**, pick your service project, and click **Add sample data**.
3. Open **Sweep** and click **Check the last 30 days**.
4. Open "Question about my order".
5. Write your own ticket in the portal, for example "I took two Restwell gummies and woke up with hives, my daughter is 9", and refresh after about 2 minutes.
6. Open **Check quality**. The results measured when the app was built show at once. **Run it on this site** is optional and takes about 10 minutes.
7. In Rovo chat, pick the On Notice agent and say "Before I close <key>, check it for side effects."
8. Optional: add the 2-minute pre-close Automation rule from the judge guide, step 10.

The full guide: `<GITHUB_URL>/blob/main/docs/judge-guide.md`.

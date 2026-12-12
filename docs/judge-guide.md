# Judge guide

A ten-minute walkthrough. You need a Jira site with Jira Service Management (the free plan
works) and Rovo, if you want to try the agent. Each step below was checked on a brand-new site
(Dec 4, 2026).

Rovo may not be on a regular Atlassian Cloud trial. For the agent step, use the free Rovo-enabled
Codegeist development site: run `forge site provision` (setup steps at
codegeist2026.devpost.com/resources).

## 1. Install

1. Open the install link in the [README](../README.md#for-judges).
2. Click **Get app**, choose your site, and click **Install**. Approve the access Atlassian lists.
   The only outside host is `api.anthropic.com`, used for the AI checks (see the
   [privacy policy](privacy.md)).
3. On Notice watches one service space (a Jira Service Management project). A brand-new site may
   have none yet. If so, click **Create space** and pick any service management template, such as
   **General service management**. We named ours "Support" (key SUP).

## 2. Add the sample data

1. In Jira, click **Apps**, then **On Notice**. The page has four tabs: Cases, Sweep, Check
   quality and Settings.
2. Open **Settings**. Under **Service project**, pick your service space and click
   **Save settings** ("Saved." appears).
3. Under **Sample data**, click **Add sample data**. A progress bar shows the two steps. It makes
   40 made-up requests for a made-up brand, "Calder & Finch Consumer Health". Nothing in them is
   real.
4. Open **Sweep** and click **Check the last 30 days**. On Notice reads each request (about two
   minutes for 40) and counts the possible side effects it finds; the sample set has 6. A Sweep
   can run once an hour per site.
5. Open **Cases**. Each possible case shows its legal due date. (The US rule: a brand has 15
   business days from the day support first hears of a serious reaction.) Sample requests carry
   an amber **Demo timeline** badge: Jira cannot backdate a request, so their dates are shifted
   back to show a late case.

## 3. Open a case

Open any request on the Cases tab, then click the **On Notice** button in the request's toolbar.
The panel shows:

- the four details a report needs (patient, reporter, reaction and product), each with the
  customer's exact words, or "not found yet";
- the day the clock started and the due date;
- buttons to ask the customer for what is missing, confirm the case, or mark it as not a case.

Every quote is copied word for word from the request; On Notice checks that before it shows it.

## 4. Write your own request

Open your service space's customer portal and send a request like: "The sleep gummies help,
but my wife fainted the morning after and hit her head." Within about one to three minutes the
panel on that request shows it as a possible case.

## 5. Ask the Rovo agent

In Rovo chat, pick the **On Notice** agent and ask "Before I close SUP-1, check it for side
effects." (use a request key from your space). It answers from the same check the panel uses
and says when a request should not be closed yet.

## 6. See how good it is

Open **Check quality**. It compares On Notice with a plain prompt and a careful prompt on the same
model, over 100 made-up tickets whose answers were fixed before any tuning. **Run it on this site**
repeats the run on your site (about 10 minutes and about half of the day's AI allowance, so it is
optional).

## Admin settings

Everything is on the **Settings** tab. Only a Jira admin or an admin of the picked space can
change them; everyone else sees them read-only.

| Setting | Default | What it does |
| --- | --- | --- |
| Service project | None | The one space On Notice checks. Nothing is checked until you pick one. |
| Reporting rules | US supplements, OTC and cosmetics | Sets the clock: 15 business days for serious cases (US), or the EU medicines rule. |
| Product type | Supplement | Supplement, OTC medicine, cosmetic or medicine. |
| Time zone | America/New_York | Decides which day a message arrived on, so the start day and due date. |
| Products and nicknames | The sample brand's three products | One product per line, nicknames after a colon. Used for the Product column. |
| Use AI | On | Under **Your data**. Off stops every AI check; requests are saved and wait for a person or for AI to come back on. |
| Advanced > Sample dates | Shifted back to show a late case | "Real dates, for recordings" keeps the sample on today's dates. Applies the next time you add sample data. |
| Remove sample data | | Deletes only the requests On Notice made. |

## Clean up

**Remove sample data** in Settings deletes only the requests On Notice made. On Notice is a triage
aid: a person decides every case, and it never files a report with anyone.

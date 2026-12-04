# Judge guide

A ten-minute walkthrough. You need a Jira site with Jira Service Management (the free plan
works) and Rovo, if you want to try the agent.

## 1. Install

1. Open the install link in the [README](../README.md#for-judges) and pick your site.
2. Approve the access Atlassian lists. The only outside host is `api.anthropic.com`, used for the
   AI checks (see the [privacy policy](privacy.md)).

## 2. Add the sample data

1. In Jira, open **Apps > On Notice**.
2. Pick the service project On Notice should watch.
3. Click **Add sample data**. It makes 40 made-up requests for a made-up brand, "Calder & Finch
   Consumer Health". Nothing in them is real.
4. Click **Check the last 30 days**. On Notice reads each request and lists the ones that may
   report a side effect on the **Cases** tab, each with its legal due date. (The US rule: a brand
   has 15 business days from the day support first hears of a serious reaction.)

## 3. Open a case

Open any request on the Cases tab. The **On Notice** panel on the request shows:

- the four details a report needs (patient, reporter, reaction and product), each with the
  customer's exact words, or "not found yet";
- the day the clock started and the due date;
- buttons to ask the customer for what is missing, confirm the case, or mark it as not a case.

Every quote is copied word for word from the request; On Notice checks that before it shows it.

## 4. Write your own request

Open your service project's customer portal and send a request like: "The sleep gummies help,
but my wife fainted the morning after and hit her head." Within about two minutes the panel on
that request shows it as a possible case.

## 5. Ask the Rovo agent

In Rovo chat, pick the **On Notice** agent and ask "Before I close SUP-140, check it for side
effects." (use a request key from your project). It answers from the same check the panel uses
and says when a request should not be closed yet.

## 6. See how good it is

Open **Check quality**. It compares On Notice with a plain prompt and a careful prompt on the same
model, over 100 made-up tickets whose answers were fixed before any tuning. **Run it on this site**
repeats the run on your site (about 10 minutes).

## Clean up

**Remove sample data** in Settings deletes only the requests On Notice made. On Notice is a triage
aid: a person decides every case, and it never files a report with anyone.

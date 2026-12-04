# On Notice privacy policy

Last updated: Dec 4, 2026.

On Notice is a Forge app for Jira Service Management, made by Arvind Vivekanandan. It reads
support requests, flags the ones that may report a side effect from a product, and starts the
legal clock for a person to review. This page says what the app keeps, where it keeps it, what
leaves Atlassian, and when it is deleted.

## What the app keeps

- **Atlassian account ids.** The id of the person who confirmed a case, marked a detail as
  missing, decided a request is not a case, or started a check (a Sweep, a quality run or the
  sample data). An account id is a code Atlassian gives each person. The app does not keep names,
  email addresses or photos; it asks Atlassian for names when it shows a page and does not store
  them. Once a week the app sends Atlassian the list of account ids it stores, as Atlassian
  requires of every app (the Personal Data Reporting API). For each person Atlassian says has
  closed their account, the app replaces their id with the words "a removed account" everywhere
  it appears, the change log included. The rest of each record stays, so the log still shows
  that a person made each change and when.
- **Case records for flagged requests.** The request key and title, the case status, the dates
  of the legal clock, and short quotes copied word for word from the request that show the four
  details a report needs (patient, reporter, reaction and product). These quotes are the
  customer's own words and can describe a person's health.
- **A change log.** Every status change, with who made it and when. It is never edited, except
  to remove the account id of a closed account (above).
- **Settings.** The Jira service project the app watches, the product type, the time zone, your
  product list with nicknames, and whether AI is on.
- **Working records.** The state of background checks, the requests waiting for a recheck, and
  usage counts for AI calls (how many ran today and how large they were, so the app stays under
  its daily limit). The usage counts hold no request text.
- **Small marks on each request in Jira.** The app adds Jira issue properties to requests it has
  checked: the case status and due date (so Jira searches can find open cases), the time a request
  was checked, and, on sample requests only, the made-up timeline. They hold no personal data.

## Where it is kept

Everything above, except the marks on requests, is kept in Atlassian's own Forge storage for your
site (Forge SQL and the Forge key-value store). The marks live on the requests in your Jira site.
The app has no servers of its own and no database outside Atlassian.

## What leaves Atlassian

Only AI calls, and only while AI is on. To check a request, the app sends its title, description
and comments, plus your product list, to Anthropic's API (`api.anthropic.com`), which answers
whether the request may report a side effect and which words show each detail. The app checks
every quote against the request text itself. No account ids are sent. Anthropic does not use API
requests to train its models.

A Jira admin or a project admin can turn AI off in the app's Settings tab; then nothing leaves
Atlassian, and the app checks nothing new until AI is back on.

## What the app never does

It does not sell or share data, show ads, track people across sites, or send anything to
analytics services. It never files a report with any authority; a person decides every case.

## Deletion

- **Forge storage.** When you uninstall the app, Atlassian soft-deletes everything it keeps in
  Forge storage: the app can no longer read it, and Atlassian keeps it for its standard retention
  period and then deletes it for good. If you reinstall within 21 days, you can ask Atlassian to
  link the old data to the new install; otherwise a reinstall starts empty. Source: Atlassian's
  [data lifecycle for Forge-hosted storage](https://developer.atlassian.com/platform/forge/storage-reference/hosted-storage-data-lifecycle/).
- **The marks on requests stay after you uninstall.** Jira keeps issue properties until the
  request itself is deleted. We checked this on a test site on Dec 4, 2026: a request's
  `dayzero` mark (its case status and due date) could still be read after the app was
  uninstalled. The marks hold no personal data. A Jira admin can remove them through Jira's
  issue properties API, or by deleting the requests.
- **Sample data.** Removing the sample data in Settings deletes the sample requests the app made.

Requests and comments your team or your customers wrote are never deleted by the app.

## Contact

Questions about this policy: arvind.vivekk@gmail.com.

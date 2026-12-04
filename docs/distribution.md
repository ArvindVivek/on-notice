# Distribution answers

Draft, Dec 4, 2026. The answers for On Notice's Distribution page in the Atlassian developer
console (app `70377f22-3224-4c39-8036-825906520bd2`). **Nothing is saved there yet**, and the repo
is still private: the policy and terms links below open only once the owner makes
`github.com/ArvindVivek/on-notice` public, after the history secret audit. On Notice has only been
deployed to the development environment so far; production needs a deploy before judges install it.

## Sharing

| Field | Answer | Why |
| --- | --- | --- |
| Distribution status / sharing | **Sharing with anyone** | Judges are outside our organization, and the other choice (our own organization only) would refuse their install. Sharing makes an install link; it does not list the app on the Marketplace. |

## Vendor and contacts

| Field | Answer |
| --- | --- |
| Vendor name | Arvind Vivekanandan |
| Vendor website | https://github.com/ArvindVivek/on-notice |
| Support contact | arvind.vivekk@gmail.com |
| Privacy policy URL | https://github.com/ArvindVivek/on-notice/blob/main/docs/privacy.md |
| Terms of use URL | https://github.com/ArvindVivek/on-notice/blob/main/docs/terms.md |

## Personal data

| Question | Answer | Basis in the code |
| --- | --- | --- |
| Does the app store or process End-User Personal Data? | **Yes** | It stores Atlassian account ids: who confirmed a case, marked a detail missing or decided a request is not a case (`confirmedBy`, `confirmedMissingBy`, `decidedBy` in `dz_case.body_json`), the actor of each change (`dz_audit.actor`) and who started a background check (`kit_job.owner_account_id`). It stores no names, emails or photos. Case records also hold short quotes from the request text, which can describe a person's health. |
| Where is it stored? | Atlassian-hosted Forge storage only (Forge SQL and Forge KVS), plus Jira issue properties on the requests (`dayzero`, `dayzero.checkedAt`, `dayzero.demoTimeline`; status, dates and times only). | `src/store/migrations.ts`, `src/kit/sql/migrations.ts`, `src/jira/properties.ts`. No app-owned servers or databases. |
| Is any data sent outside Atlassian? | **Yes, only AI calls while AI is on**: a request's title, description and comments, plus the Settings product list, go to `https://api.anthropic.com` (the only `external.fetch` entry in `manifest.yml`). No account ids are sent. An admin turns AI off in Settings. | `src/ai/screen.ts`, `src/ai/extract.ts` |
| Does the app use the Personal Data Reporting API? | Not needed: account ids are kept only while the case they label exists, and names are fetched, never stored. If the form requires an answer, say no and point to deletion on uninstall. | |
| Data retention and deletion | Kept until uninstall. Uninstall deletes all Forge storage. Remove sample data in Settings deletes the sample requests (`removeSampleRequests` in `src/seed/seeder.ts`). Issue properties go with their requests. | |
| Data residency | Follows Forge hosted storage for the site. | |

## Scopes, for reference

`read:jira-work`, `write:jira-work`, `read:jira-user`, `read:servicedesk-request`,
`write:servicedesk-request` and `storage:app`, plus egress to `api.anthropic.com`. `forge lint`
reports no issues.

## After saving

1. Copy the install link the page shows.
2. Install it on a test site only after the lead's go.

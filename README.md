# On Notice: side-effect intake for Jira Service Management

Supplement, over-the-counter medicine and cosmetics brands answer customers on an ordinary help desk. Some of those customers mention a bad reaction in passing: "the gummies are great, but my husband woke up with hives all over. They kept him in the hospital overnight." In the US, a brand has 15 business days to report a serious reaction like that to FDA, and **the clock starts when the support desk receives the message, not when someone in safety notices it.** On Notice reads every new request and comment in your service project, flags the ones that may describe a side effect, and shows the exact words for each of the four details a valid report needs: a patient, a reporter, a reaction and a product. It then starts the legal clock at the message where the last of those details arrived. A reporter who says "I'm sure it's unrelated" never clears the flag. A missing detail is never assumed missing until someone has actually asked for it. A Rovo action lets any other agent or automation ask "is this safe to close?" before it resolves a request with no person watching. On Notice is a triage aid: a person confirms every case, and On Notice never files anything.

Built for Atlassian Codegeist 2026 (Apps for Specialized Industries: healthcare), entered for the Best Rovo Agent bonus.

## For judges

| What | Where |
| --- | --- |
| Install link | `<INSTALL_LINK>` (Jira Service Management; a free plan works) |
| Demo video (under 4:30) | `<YOUTUBE_URL>` |
| Try it in 5 minutes | Open **Apps > On Notice**, pick your service project, click **Add sample data**, then **Check the last 30 days**. Then write your own ticket in the portal and watch it get flagged in about 2 minutes. Full steps: [docs/judge-guide.md](docs/judge-guide.md) |
| Sample data button | **Add sample data** creates 40 made-up requests for a made-up brand, "Calder & Finch Consumer Health". **Remove sample data** deletes only what On Notice created |
| How good is it? | Open **Check quality**: On Notice, a plain one-line prompt and a careful prompt on the same model, scored on the same 100 made-up tickets whose labels were frozen before any tuning. The results measured when the app was built show at once; **Run it on this site** repeats the run on your site (about 10 minutes). Sample tickets were written with AI help |
| What is sent to Anthropic | The text of the request description and its comments, for requests in the project you pick, sent to `api.anthropic.com` to screen and extract quotes. No account IDs, emails or attachments are added by On Notice. Nothing is sent before you pick a project, or while the **Use AI** switch in Settings is off. Atlassian's install screen lists this outside host. An Atlassian-hosted model option (Forge LLMs) is built in and off by default |
| Limits | Triage aid, not a validated system of record. Sample data is made up. A person confirms every case. On Notice never files a report |

## Status

- [x] Research, design and build plan ([docs/](docs/))
- [x] Advisor review applied (2026-11-28; [build plan, last section](docs/build-plan.md))
- [x] Kit synced into `src/kit/` (version in `src/kit/KIT_VERSION`)
- [x] Clock and rules engines with tests
- [x] Golden set frozen with hash
- [x] Screen and extract calls
- [x] Issue panel
- [x] Cases, Sweep, Settings pages
- [x] Check quality page with the plain and careful baseline rows
- [x] Offline smoke test (`npm run smoke`)
- [x] Rovo agent and actions
- [x] Judge guide ([docs/judge-guide.md](docs/judge-guide.md))
- [ ] All 12 acceptance checks pass on a brand-new site
- [ ] Video, Devpost submission

Live checks and known gaps: [docs/STATUS.md](docs/STATUS.md).

## Docs

- [docs/research.md](docs/research.md): the problem, sources, market, rival teardown
- [docs/design.md](docs/design.md): screens, architecture, Rovo surface, eval, privacy
- [docs/build-plan.md](docs/build-plan.md): milestones, work packages, gates (source of truth)
- [docs/video-script.md](docs/video-script.md): the demo video
- [docs/submission-form.md](docs/submission-form.md): Devpost text

## License

MIT. See [LICENSE](LICENSE).

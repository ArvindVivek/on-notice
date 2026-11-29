# On Notice: research

Researched 2026-11-27 and 2026-11-28. Every claim carries a label:

- **VERIFIED**: a primary page, API or document was read. The date says when.
- **INFERRED**: our reasoning from verified facts.
- **ESTIMATE**: a judgment number with no data behind it.

Sources marked "pv-verified" were read in full on 2026-11-27 and are kept with exact quotes in the planning repo (`codegeist-2026/docs/research/pv-verified.md`). Sources marked "this pass" were re-read on 2026-11-28.

## 1. The problem

### 1.1 The one idea a judge must learn

A company that sells a medicine, a supplement or a cosmetic must report serious side effects to the regulator by a fixed deadline. **The deadline counts from the day anyone at the company receives the information, including the support desk.** A support ticket counts. Nobody needs to label it, route it or read it for the clock to run.

- **EU medicines, VERIFIED (pv-verified, GVP Module VI.B.7).** Day zero is when the information is "brought to the attention of ... any personnel of the marketing authorisation holder, including medical representatives and contractors". The clock runs in calendar days, including weekends and holidays (GVP VI.C.3). Serious cases are due in 15 days and non-serious in 90 (Directive 2001/83/EC Art 107(3)). Companies "shall not refuse to consider reports ... received electronically" (Art 107(2)).
- **ICH E2D(R1) section 5.2, VERIFIED (pv-verified).** This is the same "first received by anyone, third parties included" rule. It became final in the US in March 2026 and has applied fully in the EU since Sept 18, 2026.
- **US over-the-counter drugs without an approved application, VERIFIED (pv-verified).** FD&C Act section 760 (21 U.S.C. 379aa) requires a serious adverse event report "no later than 15 business days" after the report is received. The duty covers reports that arrive through the label's address or phone number. FDA "strongly recommends" the same timeline for other channels.
- **US dietary supplements, VERIFIED (pv-verified; FDA Q&A guidance https://www.fda.gov/media/87434/download).** Section 761 (21 U.S.C. 379aa-1) sets the same 15-business-day rule, and records must be kept for 6 years.
- **US cosmetics, VERIFIED (pv-verified; FDA MoCRA page https://www.fda.gov/cosmetics/cosmetics-laws-regulations/modernization-cosmetics-regulation-act-2022-mocra).** MoCRA section 605 adds a serious adverse event duty with the same 15 business days. For cosmetics, "serious" also includes "an infection" and "significant disfigurement".
- **The help desk is the intake, INFERRED.** The label address and phone number of a consumer-health brand are usually answered by its customer support team. That is the team that runs a help desk.

### 1.2 What a valid report needs (the four details)

VERIFIED (pv-verified; GVP VI.B.2, FDA OTC guidance III.A, ICH E2D(R1) 2.2). A report becomes a valid case once it has four details:

1. **An identifiable patient.** One descriptor is enough: initials, record number, birth date, age, age group, gestation period or sex. "My husband" gives a sex, so it counts.
2. **An identifiable reporter.** This defaults to "consumer", and the country defaults to where the report was received.
3. **A suspected reaction.** "Felt bad" with nothing more is not enough. An outcome alone, such as "was hospitalised" or "died" with no further information, needs follow-up, although a sudden death is usually treated as a case.
4. **A suspected product.**

Two more rules follow from the same sources:

- **A missing detail must be actively sought, and the attempts recorded** (FDA 2001 draft guidance IV.B; GVP VI.B.2). A case cannot be thrown out for a missing detail that nobody asked for.
- **Hearsay is not valid until it is verified.**

### 1.3 Real cases

| Case | What happened | Source | Label |
| --- | --- | --- | --- |
| **Novo Nordisk, 2026** | FDA warning letter MARCS-CMS 717576, March 5, 2026, ref 26-HFD-45-03-01. Novo "inappropriately invalidated 15-day Alert reports because of a lack of patient identifiers; however, during the inspection, FDA identified valid patient identifiers in source documents". Examples: Argus #1342548, a death invalidated for a missing identifier; #1331385, a stroke case rejected because the consumer said it was unrelated; #1334278, received Dec 9, 2024, entered medical review Dec 16 and reviewed Feb 3, 2025. On follow-up: "PADE regulations do not require the obtaining of consent to acquire additional information". The letter calls these "systemic failures". | https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/warning-letters/novo-nordisk-inc-717576-03052026 | VERIFIED (pv-verified) |
| **Roche, 2012** | EMA press release EMA/405725/2012, 21 June 2012: "some 80,000 reports" from a US patient support program "had not been evaluated", including "15,161 reports of death of patients". The causal link is unknown. Caveat in the same release: "more recent information from the company indicates a smaller number of reports". | https://www.ema.europa.eu/en/news/european-medicines-agency-acts-deficiencies-roche-medicines-safety-reporting | VERIFIED (pv-verified) |
| **MHRA inspections 2016-17** | Critical finding 5: "no assurance that suspected adverse reactions ... would be collected" from patient support and market research programs. | MHRA GPvP inspection metrics 2016-17 | VERIFIED (pv-verified) |
| **MediSourceRx, 2025** | FDA warning letter 717970, Dec 12, 2025: "You failed to submit the adverse event report identified in Complaint Log # C25004". This is a 503B outsourcing facility, not a consumer brand. It shows that FDA reads complaint logs for missed reports. | FDA warning letter 717970 | VERIFIED (pv-verified) |
| **EMA compliance letters** | Since Sept 3, 2025, EMA sends monthly ICSR compliance notifications to companies that file late. | https://www.ema.europa.eu/system/files/documents/other/ema-icsr-compliance-notifications_en.pdf | VERIFIED (pv-verified) |
| **Agents now close tickets alone** | Atlassian, June 10, 2026: "No ticket created. No queue touched. No human involved." The same post says "Ticket Categorizer Pro has automatically classified over 90,000 tickets". | https://www.atlassian.com/blog/jira-service-management/rovo-agents-service-desk-instant-resolution | VERIFIED (this pass) |

**What these cases show (INFERRED):**

- Novo shows a *validity* failure: the cases were found, then wrongly thrown out, because of a missing identifier and a consumer's opinion.
- Roche and MHRA show a *detection* failure: reports sat in a support channel and nobody evaluated them.
- On Notice targets both. Detection is the screen step. Validity is handled by the four-detail quotes, the never-suppress rule and the follow-up log.
- The Atlassian post explains why this gets worse, not better: fewer people read each ticket.

**Claims we do not make:**

- We do not use the IQVIA 9.7% rate as a help-desk base rate. It comes from a patient support program, where side effects are expected.
- We do not say "90-99% go unreported".
- We do not cite Authenticx's "1-3% audited".
- We do not claim any fine for a supplement, OTC or cosmetics reporting failure. None was found.

### 1.4 Honest gaps

- **No public case shows a consumer-health brand running support on JSM (VERIFIED absence, review pass 2026-11-27).** The life-sciences JSM stories found are internal IT, such as Ginkgo Bioworks and Arctiq. The pitch says this plainly. It then argues that the duty falls on any help desk, and that JSM has 65,000+ Service Collection customers.
- **The US statute does not define "business days" (INFERRED from reading 760 and 761).** On Notice counts Monday to Friday and skips US federal holidays. The holiday table is pinned in code, tested and shown in a tooltip.
- **Medical devices are out of scope** (21 CFR 803). Vigil covers that lane (section 3).

## 2. Market

### 2.1 Buyers

| Segment | Size | Label |
| --- | --- | --- |
| Distinct EU marketing authorisation holders | About 2,230 | Counted from EMA lists (market-size.md) |
| FDA drug sponsors | 2,266 | Counted (market-size.md) |
| Active US cosmetic facility registrations (MoCRA) | 16,398 as of June 30, 2026 | VERIFIED (market-size.md) |
| Atlassian customers / Service Collection customers | 300,000+ / 65,000+ | VERIFIED (market-size.md) |
| Overlap: consumer-health or pharma orgs that also run Atlassian | 5 to 10%, about 1,000 to 2,000 orgs | INFERRED |

**First buyer:** the head of customer care, or the quality or regulatory lead, at a supplement, OTC or cosmetics brand with 5 to 50 support agents on JSM. Small brands like these do not buy a full safety suite. **Second buyer:** prescription drug makers. For them it is the same engine with stricter rules, and Novo is the cautionary tale.

### 2.2 Spend

- **Pharmacovigilance market:** $8.6B in 2025 (Grand View; VERIFIED page, ESTIMATE figure). PV outsourcing: $5.75B in 2025 (Precedence; VERIFIED page, ESTIMATE figure). We quote "$5B to $7B a year spent on outsourced drug-safety work" as a range.
- **FDA issued 303 drug warning letters in FY2025** (FDA data, summarized in market-size.md).

### 2.3 Price

$600 to $1,500 a year at 25 agents (INFERRED). Comparable Marketplace apps: DORA Desk $437.50, Clearlane CAPA $2,225, Quordo $500, Agent Ready $200 (market-size.md). The app is free for Codegeist.

## 3. Rival teardown

### 3.1 How we searched (2026-11-28)

- **Atlassian Marketplace REST API** (`https://marketplace.atlassian.com/rest/2/addons?text=...&hosting=cloud`):
  - **0 apps:** "pharmacovigilance", "MedWatch", "MoCRA".
  - **No relevant app:** "adverse event" (333, all calendars and events), "side effect" (661, none relevant), "supplement" (3, none relevant).
  - **Neighbors found:** "drug safety", "complaint", "FDA", "CAPA", "healthcare triage", "regulatory deadline", "compliance clock", "GxP".
- **GitHub public repos** (`gh api search/repositories`, `q=codegeist created:>2026-08-01`): 397 repos returned, filtered locally for health, drug, pharma, patient, safety, adverse, FDA, complaint, cosmetic, supplement, regulatory, deadline, clock, triage, JSM and intake.
  - **0 match** "pharmacovigilance", "adverse event" or "side effect".
  - **The closest contest entries were read:** Vigil, 72 Hours, Four Hours, Rightful, Recordable, CounterSign, Slice.
  - **Outside the contest:** "pharmacovigilance" and "adverse event detection" repos created in 2026 (over 1,500 and 111) are mostly FAERS signal analysis and coursework. Neither "adverse event support ticket" nor "pharmacovigilance customer service" returned any repo.
- **Open web:** the vendor pages for Veeva, IQVIA, Authenticx and Auralis, plus a general search on detecting adverse events in support tickets.

### 3.2 The rivals

| # | Rival | What it is | Source | Label |
| --- | --- | --- | --- | --- |
| R1 | **Vigil** (Codegeist 2026) | Reporting clocks for *medical device* complaints: FDA 21 CFR 803 (30 days, 5 work days) and EU MDR Art 87 (15, 10, 2 days). A Rovo agent with 7 actions "proposes day 0 with a quote"; code computes the clocks per regulator, skipping US federal holidays; daily reminder comments; Poisson trend test (MDR Art 88); Confluence decision record. "Vigil makes no external calls." 20 unit tests, no eval or baseline. Public video, 3:11. Created and pushed 2026-11-21. It starts from an issue already filed as a complaint | https://github.com/JINGJAYHUANG/vigil | VERIFIED (README and repo metadata via `gh api`, 2026-11-28) |
| R2 | **Veeva Falcon Router** | Agent that "identifies and routes potential safety adverse event reports, product quality complaints, and medical inquiries". Email and web intake first. Announced Sept 21, 2026; early adopters January 2027. Targets biopharma; no help-desk channel named | https://www.veeva.com/eu/resources/veeva-introduces-falcon-router-for-agentic-triage-of-all-reporting-channels/ | VERIFIED (this pass) |
| R3 | **IQVIA Vigilance Detect** | AI that finds adverse events in social media, call-center audio, CRM logs, emails, chatbots and patient programs. Feeds a PV command center where experts validate and MedDRA-code. Vendor claims: "23K rep call notes reviewed, 109 AEs identified", "98% accuracy" (metric not defined) | https://www.iqvia.com/en-gb/solutions/safety-regulatory-compliance/safety-and-pharmacovigilance/iqvia-vigilance-platform/iqvia-vigilance-detect | VERIFIED (vendor pages via search, this pass) |
| R4 | **Authenticx Safety Event suite** | Models that review customer interactions and call transcripts for adverse events, product quality complaints and HIPAA issues. Announced Aug 13, 2024. No help-desk integration and no deadline calculation named | https://authenticx.com/resources/authenticx-announces-adverse-event-reporting-solution | VERIFIED (this pass) |
| R5 | **Auralis** | AI adverse-event intake and MedDRA coding from call centers, portals, EHRs and email; integrates with Argus, ArisGlobal, Veeva Vault Safety, Medidata. Its Zendesk integration is for a separate support product, not adverse-event intake | https://auralis.ai/industries/ai-pharmacovigilance-automation/ | VERIFIED (search summary, this pass) |
| R6 | **Salesforce Agentforce patient-support demos** | A reference agent with "Adverse Event Reporting: collects medication side effects" inside a structured patient-support chat. Built in about 4 hours as a proof of concept | https://github.com/PatrickDennisSFDC/darby-agentforce-patient-support | VERIFIED (README, this pass) |
| R7 | **Safety databases** (Oracle Argus / Safety One, ArisGlobal LifeSphere Advanced Intake, EXTEDO CasEasy AI) | Validated systems of record with AI intake from email, PDF and E2B. Start after a case is sent to safety | Vendor pages (enhance pass) | VERIFIED (enhance-day-zero-desk.md) |
| R8 | **SaMD Complaint Risk Assessment** (Marketplace) | AI classifies defects and scores ISO 14971 risk on a Jira issue for software-as-medical-device teams. "Requires your own Anthropic API key". Released May 11, 2026; 2 installs in the review pass | `com.cahillconsulting.samd-risk-assessment` | VERIFIED (Marketplace API, this pass) |
| R9 | **Support Intelligence for JSM** (Marketplace) | Escalation risk, sentiment, "complaint categories" and churn signals on JSM tickets. No safety or regulatory logic | `com.aiverylabs.jira.plugins.support-intelligence` | VERIFIED (Marketplace API, this pass) |
| R10 | **Quality Events for Jira, Clearlane CAPA, Safety Risk for Jira** (Marketplace) | Quality management for life sciences: CAPA, nonconformities, device risk files. Start after a problem is known | `com.qity.apps.quality-events`, `com.clearlaneapps.capa`, `com.qity.apps.safetyrisk` | VERIFIED (Marketplace API, this pass) |
| R11 | **Native substitute: a Rovo prompt, a label and a JSM SLA** | A Rovo automation rule asks "does this mention a side effect?", adds a label, and an SLA counts down from ticket creation | Atlassian Rovo automation templates (review pass) | VERIFIED (review-day-zero-desk.md) |
| R12 | **Generic AI triage on Marketplace** (Auto-Triage AI, AI Triage for Jira, PulseAI) | Set priority, labels and draft replies on new issues with an LLM. An admin could write a "health problem" rule | Marketplace API | VERIFIED (this pass) |
| R13 | **"Regulation clock inside JSM" pattern** (Codegeist 2026: 72 Hours, Four Hours, DORA Incident Desk, Rightful, Recordable; Marketplace: DORA Desk, CRA Clock) | Legal clocks for breaches, DORA, privacy requests, OSHA. Each starts from a person's label or form, not from detection in free text | GitHub READMEs; `org.simplify-software.dora-desk`, `dev.memolabs.cra-clock` | VERIFIED (this pass) |
| R14 | **CounterSign** (Codegeist 2026) | Checks EU food-supplement *marketing claims* in Confluence. Same buyer industry, different job (marketing copy, not safety reports) | https://github.com/iancuileana83-lab/countersign | VERIFIED (README, this pass) |
| R15 | **Open-source and research** (n8n template 10493, PHAROS, MALADE, UCSF ADE_detection, Pfizer 2019 pilot PMC6590385) | Structured-form coding pipelines, FAERS signal detection, research classifiers. Pfizer's pilot scored F1 0.72, 0.52 and 0.74 against 0.69 for its own team | enhance pass | VERIFIED (enhance-day-zero-desk.md) |

### 3.3 Feature-by-feature

Legend: **Yes**, **Part** (partly or with setup), **No**, **?** (not stated publicly).

| Capability | **On Notice** | Vigil (R1) | Veeva Falcon Router (R2) | IQVIA Vigilance Detect (R3) | Authenticx (R4) | Auralis (R5) | SaMD Complaint (R8) | Native Rovo + SLA (R11) | 72 Hours / Four Hours (R13) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Finds a possible side effect hidden in an ordinary support ticket, with no label or form | **Yes** (every new request and customer comment) | No (works on issues already filed as complaints) | Part (email and web intake; no help desk) | Yes (many channels) | Yes (calls) | Yes | No (classifies known defects) | Part (one prompt) | No (a person starts the clock) |
| Lives inside Jira Service Management | **Yes** | Yes (Jira) | No | No | No | No | Yes (Jira) | Yes | Yes |
| Exact quote for each of the four minimum details, checked word for word in code | **Yes** | No (quotes day 0 and criteria; no four-detail validity check) | ? | No (experts validate after) | No | ? | No | No | No |
| Day zero set at the message where the last detail arrived, not at ticket creation | **Yes** | Yes, for device complaints (day 0 proposed with a quote) | ? | No | No | ? | No | No (SLA starts at creation) | No (starts at a label or sign-off) |
| US 15-business-day clock for supplements, OTC and cosmetics | **Yes** | No (device rules) | No | No | No | No | No | No | No |
| EU 15 / 90 calendar-day medicine clock | **Yes** | No (MDR device clocks) | ? | No | No | ? | No | Part (a fixed SLA) | No |
| Never-suppress: a reporter's "it's unrelated" cannot clear the case, and no dialog offers it | **Yes** | No | ? | No | No | ? | No | No | No |
| A detail can be "confirmed missing" only after a logged follow-up attempt | **Yes** | No | ? | No | No | ? | No | No | No |
| Follow-up reply drafted from what is missing, posted and logged | **Yes** | No | ? | No | No | ? | No | Part (Rovo can draft) | Part (notices) |
| Handoff summary where every line cites the ticket | **Yes** (four E2B field names shown) | Part (Confluence decision record) | Yes (routes to safety DB) | Yes (API, XML, JSON) | Part | Yes (to Argus etc.) | Part | No | Yes (notices) |
| Measured against a plain-prompt baseline on frozen labels, shown inside the product | **Yes** | No (20 unit tests) | No | No (vendor claims) | No (vendor claims) | No | No | n/a | Part (Four Hours: 38/38 labeled cases; no AI baseline) |
| A pre-close check other agents and Automation can call | **Yes** (`screen-request` Rovo action) | No (7 actions for its own agent) | No | No | No | No | No | No | No |
| Judges can write their own ticket and watch it get flagged | **Yes** | Part (manual assessment form) | No | No | No | No | ? | Yes | No |
| Covers medical devices | No | **Yes** | ? | Yes | Yes | Yes | Yes (software devices) | n/a | No |
| Validated system of record, MedDRA coding, E2B file export | No (triage aid) | No | Yes (with Veeva Safety) | Yes | Part | Yes | No | No | No |
| Call audio and many languages | No | No | ? | Yes | Yes | ? | No | Part | No |
| Text leaves Atlassian | Yes (to Anthropic, disclosed) | No | Yes (Veeva cloud) | Yes | Yes | Yes | Yes (own Anthropic key) | No | No |
| Price for a 25-agent brand | Free for Codegeist; planned $600 to $1,500 a year (INFERRED) | Free (contest) | Enterprise (INFERRED) | Enterprise (INFERRED) | Enterprise (INFERRED) | ? | ? | Included with Rovo credits | Free (contest) |

### 3.4 Why ours wins

Each difference below is something a judge can see on screen in under a minute.

1. **It finds the case nobody filed.** Every other Jira tool in this lane starts after a person has decided "this is a complaint" or "this is a breach". Vigil, 72 Hours, Four Hours and the CAPA apps are examples. On Notice starts one step earlier, at an ordinary request about shipping or a refund. That is where Roche's 80,000 reports sat. *Demo:* the sweep surfaces "Question about my order" as a case.
2. **It gets validity right, which is the exact way Novo failed.** It shows four verbatim quotes, and "my husband" counts as a patient. It never offers "the reporter thinks it's unrelated". A detail stays "not found yet" until someone has logged a follow-up. No rival encodes these rules. *Demo:* the "I'm sure it's unrelated" ticket stays flagged, and the "Not a case" dialog has no such option.
3. **Its day zero is the real day zero.** The clock starts at the message where the last required detail arrived, shown with that message. It does not start at ticket creation, as an SLA does, or at the day safety noticed. *Demo:* the patient's age arrives in the second message, and day zero is that message.
4. **It proves it beats the obvious do-it-yourself version.** The same 100 frozen tickets are scored for On Notice, a one-line prompt and a careful prompt on the same model, side by side in the product. Neither prompt can produce a start date or checked quotes, and the trap tickets show where a prompt alone clears what it should not. No rival found publishes a baseline. *Demo:* the Check quality page.
5. **It guards the agents that now close tickets alone.** The `screen-request` Rovo action is a pre-close check that any agent or Automation rule can call. It returns "do not close without review" and the quote that triggered it. That is a reusable skill, not a chat wrapper. *Demo:* the starter "Before I close SUP-140, check it for side effects."
6. **It is built for the buyer the big suites skip.** Supplement, OTC and cosmetics brands have the same 15-business-day duty but no safety suite. Veeva and IQVIA sell to biopharma.

### 3.5 Where a rival beats us, and what we do about it

| Rival strength | Our response |
| --- | --- |
| **Vigil already uses "day 0 with a quote" and a Rovo agent, in the same category, with a public video.** A judge may see two "day zero" clock apps. Vigil is also ahead on two things: its agent is the core of the app, and nothing leaves Atlassian. "Day 0 with a quote" is Vigil's phrase first, so we never lead with it | We do not compete on clocks. The pitch, the submission's first paragraph and the first 40 seconds lead with *finding the report nobody labeled* in an ordinary support queue, and the second beat with the *four-detail validity rule*; Vigil has neither. We cover drugs, supplements and cosmetics; Vigil covers devices. The submission names Vigil's lane as out of scope in one line, without disparaging it. For more distance the product was renamed from Day Zero to On Notice on Nov 28, 2026; "day zero" stays only as the in-app term for the day the clock starts |
| **Veeva, IQVIA and Auralis are validated, MedDRA-coded and wired into safety databases** | We are upstream of them: the help desk they do not watch. The handoff summary labels four E2B(R3) fields to show that a hand-off is possible. We never claim to be a system of record |
| **IQVIA and Authenticx handle call audio and many languages** | Out of scope. Multilingual drafts are on the stretch list. A JSM ticket is text |
| **Vigil, 72 Hours, Four Hours and Rightful send nothing outside Atlassian** | We say plainly what goes to Anthropic, show it on the Settings page and in the judge guide, and send nothing before an admin picks a project. The provider interface can switch to Forge LLM with one variable if a buyer requires it (`LLM_PROVIDER=forge-llm`). Settings has a **Use AI** off switch, and one plain "Your data" paragraph (design 1.3 E) says all of this |
| **The native Rovo prompt, label and SLA costs nothing extra** | The Check quality page compares On Notice with exactly that prompt, and with a careful, well-written prompt on the same model. The native stack cannot do any of the following: verify quotes, find day zero, refuse to suppress, or block a "confirmed missing" until a follow-up exists |
| **Four Hours publishes 166 tests, 38/38 labeled cases and a 6,561-combination oracle** | Our clock suite has at least 20 cases taken from the regulation text, plus property tests over 2026-2027 dates. The README shows real test counts from the gate |
| **Big vendors have customers; we have none** | We say so. The submission names the duty, the buyer and the cost of missing it (Novo, Roche) and lets the judge test it on their own ticket |

## 4. Proof of benefit

Every claim the video and submission make maps to a measurement that a judge can reproduce on their own site.

| Claim | How we measure it | Target | Where it shows |
| --- | --- | --- | --- |
| On Notice catches side effects that a plain prompt misses | Recall on the 20 real cases in the 100-ticket golden set, On Notice against the baseline prompt "Does this support ticket mention a possible side effect? Answer yes or no." on the same fast model; plus a careful prompt (the four details, the "unrelated" rule and an example) on the same model, in the reference run | On Notice recall at least 19 of 20, and higher than the plain baseline. If the careful prompt matches it, the page and the video say "the same number" | Check quality page, "Found" column (after start date, checked quotes and traps wrongly cleared) |
| It does not drown the team in false flags | Precision on the same set, which includes 15 near-misses that must not flag | At least 0.80 | Check quality page |
| It handles the cases where real companies went wrong | 12 trap tickets inside the set (late patient detail, "unrelated", outcome-only death, refused contact, hearsay, nickname product, two reactions, four near-misses) | At least 11 of 12; both baselines shown, with "trap tickets wrongly cleared" as the third column | Check quality page, traps column with a per-trap list |
| Its clock starts at the right message | "Day zero correct": share of real cases where the computed day-zero message equals the labeled one | At least 18 of 20; the baseline shows "cannot give a date" | Check quality page |
| The clock math is right | At least 20 unit cases from the regulation text, plus property tests over 2026-2027 | 100% pass | README badge from the gate; tooltip on every due date |
| It works on text nobody planted | A judge writes their own portal ticket | Flagged within about 2 minutes with four quotes | Judge guide step 5; video beat 2 |
| It is not self-graded | Labels are written by a different model from a scenario list, reviewed by a second agent, and frozen with a SHA-256 hash before any prompt tuning. A separate 30-ticket tuning set is the only one used for tuning | Hash shown on the page; the git history shows the labels commit before the prompts commit | Check quality page footer |
| It is cheap enough to leave running | Tokens per screened ticket, from the `kit_ai_call` table during the eval run | Under $0.01 per ticket on the fast model (ESTIMATE from pricing: about 1,500 tokens in and 150 out at $0.10 / $0.50 per million) | Written in the submission, not shown as a tile |

**What we cannot prove, and say so:** real-world recall on a brand's own tickets, a named customer, and time saved for a real team.

# On Notice demo film: read-aloud script

11 short paragraphs, 437 words (about 2:55 at 150 words a minute), under 2:58 on screen at a natural pace.
Each paragraph is one scene, and the film stretches each scene to fit your recording, so there is no clock to chase.
The contest allows up to 5:00; the film stays under 3:00 like the other films made with this pipeline
(hackathon-kit `docs/patterns/submission-video.md`).

## How to record

- Record all 11 paragraphs in one file, in order, with about 2 seconds of silence between paragraphs (that is
  where the file is split into `p1.mp3` ... `p11.mp3`). Voice Memos on a phone or Mac is fine.
- If you stumble, stop and read the whole paragraph again, then tell Claude which paragraph you redid
  (the splitter counts paragraphs, so a retake has to be cut by hand).
- Quiet room, phone a hand's width from your mouth.
- Speak in a calm, professional demo voice, as in a well-made product video. Pause for a full beat at every
  period: the animation is timed to those pauses.
- Pronunciations: Novo Nordisk as "NO-vo NOR-disk". Roche as "rosh". Forge as the word "forge". Rovo as "ROH-voh".
  FDA as the letters "F, D, A". Numbers as normal numbers.
- Keep the sentences as written. If you change the wording, keep the same number of sentences in the paragraph.
- When done, put the file in Downloads (macOS blocks reading the Voice Memos folder) and tell Claude.

## On the screen-capture day (Claude, not the voice)

- The video site, cg26-build, was seeded on **Fri Dec 4, 2026** with the demo timeline (messages dated back in
  business days). Capture on **Thu Dec 17**. Computed with `src/domain/clock.ts` from the seed offsets, and matching
  the live Cases page on Dec 4: H1 (SUP-45) first message Fri, Nov 13; day zero Mon, Nov 16; due Tue, Dec 8, 2026;
  on Dec 17 the panel says "Past due by 7 business days", which is paragraph 5's "seven business days late".
  The others on Dec 17: H5 (SUP-49) due Dec 2, past due by 11; H3 due Dec 15, past due by 2; H2 (SUP-46) due
  Dec 17, "Due today"; H4 (SUP-48) due Dec 21, 2 left; H6 due Dec 22, 3 left. Recording on another day changes
  every one of these: rerun the clock, and change "seven" in paragraph 5 to match the panel.
- Every number in paragraphs 5, 8 and 9 is checked against the screen on the day. If a screen disagrees with
  the script, the script changes before recording; a number is never faked.
- Paragraph 8's live request takes about 1 to 3 minutes to flag (live, Dec 4). Speed up the wait and label it
  on screen ("sped up; real time 1:40", with the real time).
- Paragraph 10 needs Rovo chat. If the video site still has no Rovo (cg26-build has none), show the action's
  answer from an Automation rule or another agent instead, and keep the words as written: they describe the action.
- Crop the browser chrome. Never show a real email, site URL or account name.

## Script

The build reads the numbered lines below. Lines starting with `>` are delivery notes and are not read aloud.

**1.** This is the support queue of a supplement brand. It holds forty ordinary requests. One of them may have started a legal deadline two weeks ago. Nobody here knows which one.
> Delivery (12 s): quiet and plain, like pointing at something nobody noticed. Weight on "two weeks ago". Screen: the JSM queue of the made-up brand; caption "A made-up brand. Made-up requests."

**2.** In the United States, a serious side effect from a supplement, an over-the-counter medicine or a cosmetic must reach the FDA within fifteen business days. The clock starts the day the company hears about it. A support ticket counts.
> Delivery (16 s): steady, factual. Slow down on "fifteen business days". Small pause before "A support ticket counts." Screen: motion card, the three product kinds and the 15-day line, with the law named in small type.

**3.** In March, the FDA warned Novo Nordisk for throwing out serious reports over a missing patient detail that was in the file all along. In 2012, Roche had about eighty thousand reports from a patient program that nobody had evaluated.
> Delivery (17 s): serious, not dramatic. Screen: the warning letter and the EMA release with the quotes highlighted; caption "Roche later said the number was smaller."

**4.** On Notice is a Forge app for Jira Service Management. It reads every request and every comment. It flags possible side-effect reports and shows when each one is due.
> Delivery (11 s): warmer, this is the turn. Screen: Apps, On Notice, Sweep, "Check the last 30 days", then the found list.

**5.** On Notice shows the four details a valid report needs: the patient, the reporter, the reaction and the product. Each one is the customer's own words, checked against the text. The clock starts at the message where the last detail arrived. A night in the hospital makes it serious. This one is already seven business days late.
> Delivery (24 s): the hero. Unhurried, a beat after each sentence. Screen: the H1 panel, slow zoom on each colored card, then the hospital-stay quote, then the due line.

**6.** Customers often add, "I'm sure it's unrelated." On Notice records that, and then ignores it. That is the mistake in the Novo letter.
> Delivery (11 s): a little dry on "and then ignores it". Screen: H2's gray "Recorded" box, then the Not a case reasons with no "unrelated" option.

**7.** A detail is never missing until somebody has asked for it. On Notice drafts the question, posts it as a reply, and logs it. Only then can a person mark the detail confirmed missing.
> Delivery (12 s): matter-of-fact. Screen: H3, the locked button's tooltip, Draft reply, Send reply, the logged follow-up, the button unlocking.

**8.** This request is not sample data. It is typed into the customer portal now. On Notice flags it within a few minutes. Every quote is word for word. Words the customer didn't write are thrown away.
> Delivery (15 s): lighter, a small live-demo energy on the first two sentences. Screen: the portal form being typed and sent, the sped-up wait with its label, then the flagged panel.

**9.** Anyone could ask an AI, "Does this ticket mention a side effect?" So we tested that: same model, one hundred made-up tickets, answers locked first. Both find about the same number of cases. But the plain prompt can't say when the clock started, never checks its quotes, and raises more false alarms.
> Delivery (22 s): confident, not boastful. Screen: Check quality, the cursor along the rows; captions with the real numbers read from the page, and "Sample tickets were written with AI help."

**10.** AI agents now close tickets with nobody reading them. So On Notice's check is also a Rovo action any agent or automation can call before closing a request. If there might be a side effect, the answer is: don't close it. It's built on Forge, with Forge SQL, a job queue and Claude. Code, not the model, checks every quote, applies the rules and does the date math.
> Delivery (26 s): two halves; a full pause before "It's built on Forge". Screen: the action's "Do not close" answer, then an architecture card: trigger, queue, screen and extract, code checks, panel, global page and Rovo; badge "No AI in the clock or the rules".

**11.** On Notice is a triage aid. A person confirms every case, and it never files a report. But it makes sure somebody looks, before the clock runs out.
> Delivery (12 s): slow and warm, land the last five words. Screen: back to the H1 panel with the limits line visible, then the logo and "On Notice: the clock starts when the message arrives."

## Shot list

Footage is captured after the voice is recorded, on **Thu Dec 17, 2026**, from cg26-build (development
install, demo timeline from the Dec 4 seed) unless a row says otherwise. Browser 1440x900, light theme, browser chrome cropped.
Every number on screen is read from the page on the day.

| P | Footage (real app unless marked) | Where | Check on the day |
|---|---|---|---|
| 1 | The JSM queue scrolling past the 40 sample requests; caption "A made-up brand. Made-up requests." | cg26-build, Support queue | No real names or emails in view |
| 2 | Motion card: the three product kinds, "15 business days", the law named in small type | Motion graphic | Wording matches line 2's source |
| 3 | Motion card: the Novo Nordisk letter and the EMA release, quoted lines highlighted; caption "Roche later said the number was smaller." | Motion graphic, public pages | Quotes exactly as in the sources |
| 4 | Apps > On Notice, the Sweep tab, "Check the last 30 days", the count rising, then Cases | cg26-build global page | A Sweep can run once per UTC hour |
| 5 | H1 (SUP-45) panel: slow zoom on each of the four detail cards, the hospital-stay quote, then the due line | SUP-45, On Notice panel | "Past due by 7 business days", due Tue, Dec 8 |
| 6 | H2 (SUP-46) panel: the gray "Recorded" box, then Not a case open with its reasons (no "unrelated") | SUP-46 panel | "Due today" |
| 7 | H3 panel: the locked button's tooltip, Draft reply, Send reply, the logged follow-up, the button unlocking | H3 panel | "Past due by 2 business days" |
| 8 | Customer portal: the sleep-gummies fainting request typed and sent; the wait sped up with the label "sped up; real time m:ss"; the flagged panel | cg26-build portal, then the new request | Real wait time on the label |
| 9 | Check quality: the cursor along the rows; captions with the numbers read from the page, and "Sample tickets were written with AI help." | Global page, Check quality | Read the numbers from the page; the shipped reference is On Notice 35 of 36, 2 false alarms, plain prompt 34 of 36, 5 |
| 10 | The action's "Do not close" answer, then the architecture card (trigger, queue, screen and extract, code checks, panel, global page, Rovo) with the badge "No AI in the clock or the rules" | Rovo chat on one-atlas-jjei (ONDEMO), or the S5 Automation capture; cg26-build has no Rovo | Answer ends with the limits line |
| 11 | Back to the H1 panel with the limits line in view, then the logo and "On Notice: the clock starts when the message arrives." | SUP-45 panel, then motion | Limits line fully visible |

## What every line is based on

| Line | Source |
|---|---|
| 2 | FD&C Act section 760 (21 U.S.C. 379aa, over-the-counter drugs) and section 761 (21 U.S.C. 379aa-1, dietary supplements), "no later than 15 business days"; FDA Q&A guidance https://www.fda.gov/media/87434/download; MoCRA section 605 for cosmetics, https://www.fda.gov/cosmetics/cosmetics-laws-regulations/modernization-cosmetics-regulation-act-2022-mocra (docs/research.md) |
| 3 | FDA warning letter to Novo Nordisk, MARCS-CMS 717576, March 5, 2026, https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/warning-letters/novo-nordisk-inc-717576-03052026; EMA press release EMA/405725/2012, June 21, 2012, "some 80,000 reports ... had not been evaluated", https://www.ema.europa.eu/en/news/european-medicines-agency-acts-deficiencies-roche-medicines-safety-reporting |
| 5 | The four details of a valid report (FDA and EU guidance, docs/research.md); the due date is computed by `src/domain/clock.ts` and read from the panel on the day |
| 6 | The Novo letter (line 3) faults dropping a report because the consumer thought it unrelated; the Not a case reasons are in `static/panel/src/format.ts` |
| 7 | "Seek it and record the attempt": FDA and EU follow-up guidance (docs/research.md); the lock is in `src/domain/rules.ts` |
| 8 | Live trigger timing, 1 to 3 minutes (spike S1, docs/build-plan.md); quotes kept only when found verbatim (`src/domain/quotes.ts`) |
| 9 | Golden set, 100 made-up tickets, labels frozen 2026-11-28 (`eval/LABELS.sha256`). Live run Dec 4: On Notice found 35 of 36 with 2 false alarms and a start date for 32; the plain prompt found 36 of 36 with 4 false alarms and gives no start date or checked quotes (docs/STATUS.md). Recheck on the page on the day |
| 10 | Atlassian, June 10, 2026, "No ticket created. No queue touched. No human involved.", https://www.atlassian.com/blog/jira-service-management/rovo-agents-service-desk-instant-resolution; the `screen-request` action in `manifest.yml` |
| 11 | The limits line on every screen (CLAUDE.md, Conventions) |

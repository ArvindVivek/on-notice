# On Notice: demo video script

| | |
| --- | --- |
| Length | **4:25 target, 4:30 hard cap** (the contest limit is 5:00) |
| Record | **Thu Dec 17, 2026** on the owner's video site, which was seeded with real dates on Thu Dec 3 |
| Edit | Dec 18 |
| Upload | Dec 19, public on YouTube |
| Hero moment | Inside the first 40 seconds |
| Voice-over | Plain English, calm and fast |
| Captions | Burned in. Every number on screen is readable at 1080p |

**If the seed slipped to Dec 4** (kill gate K2), replace "Dec 24" with "Dec 28" and "5 business days" with "6 business days" everywhere below.

**Before recording:**

- Dark and light screenshots exist for the gallery.
- Browser zoom is 110%.
- Notifications are off.
- Settings mode is `us-consumer` and the product type is supplement.
- The H1 request key is written down; this script calls it SUP-140, so replace it if it differs.
- H3 is the only sample case with a detail still open: the real model finds the patient ("My father") and the product, and no reaction (live check, Nov 28). The other five state an age or a relative, so each has all four details and a running clock. Check both on the site before the follow-up take (1:35).

## Shot list

| Time | Shot (screen) | Voice-over | On-screen text |
| --- | --- | --- | --- |
| 0:00 to 0:08 | The JSM queue of Calder & Finch Consumer Health: 40 ordinary-looking requests. The cursor hovers over "Question about my order" | "This is the support queue of a supplement brand. One of these may start a legal deadline, and nobody here knows which one." | "A made-up brand. Made-up tickets." |
| 0:08 to 0:18 | Apps → On Notice → Sweep → **Check the last 30 days**. The progress bar reads "Checked 40 of 40". The result shows 6 possible cases; the top card is "Question about my order" with the sweep sentence | "On Notice reads every request and every comment." | The sweep sentence, as rendered: "The clock started on Thu, Dec 3, 2026, when this message arrived, not when someone noticed it." |
| **0:18 to 0:40 (hero)** | Open SUP-140. The panel shows four colored cards: Patient "my husband, 64" (message 2), Reporter "the customer who sent this request", Reaction "woke up with hives all over", Product "the gummies". The header reads "Day zero: Thu, Dec 3, 2026 (message 2 of 2). Due Thu, Dec 24 if serious. 5 business days left." Below the cards, the suggested **Hospital stay** chip is checked, with its quote "They kept him in the hospital overnight." (message 2). Slow zoom on the patient card, then on the chip and its quote, then on the due line | "Nobody filed this. Nobody labeled it. If this was serious, the clock started two weeks ago. A night in the hospital is one of the things that makes it serious. In the US, a serious side effect from a supplement, an over-the-counter medicine or a cosmetic must reach FDA within 15 business days of the day the company received it. A support ticket counts." | "15 business days from receipt: FD&C Act sections 760 and 761, and MoCRA" |
| 0:40 to 1:05 | Title cards over a soft blur of the queue: (1) the Novo Nordisk FDA warning letter, March 5, 2026, quote highlighted; (2) the Roche EMA press release, 2012, "some 80,000 reports ... had not been evaluated" | "This is not hypothetical. In March, FDA warned Novo Nordisk for throwing out serious reports for a missing patient detail that was in the file all along, and for dropping a stroke report because the customer thought it was unrelated. In 2012, Roche had about 80,000 reports from a patient program that nobody had evaluated." | Source URLs in small type, plus "Roche later said the number was smaller." |
| 1:05 to 1:35 | Open request H2: "I'm sure it's unrelated, but after the serum my cheek blistered and swelled shut." The gray box reads "Recorded. That does not change whether this is a case." Click **Not a case...** and show the reason list, which has no "unrelated" option. Cancel | "On Notice records what the customer thinks, and then ignores it. There is no 'they said it's unrelated' button. That is exactly the mistake in the Novo letter." | "The reporter's opinion never clears a case." |
| 1:35 to 2:00 | Open H3, "Please cancel my father's monthly delivery". The customer wrote "My father died last week. He took Pollenward every day." and never said what happened to him, so the Reaction card reads "Not found yet" and "Looked in: description", and the clock has not started. Hover the locked **Mark confirmed missing** to show the tooltip "Ask the customer first. The rules require a recorded attempt." Click **Draft reply**, show the template naming only the missing detail, and click **Send reply**. The follow-up appears in the log and the button unlocks | "A detail is never 'missing' until somebody has asked for it. This request says a father died, but not what happened. On Notice drafts the question, posts it as a reply, and logs it. Only then can a person mark the detail confirmed missing." | "Seek it, and record the attempt: FDA and EU guidance" |
| 2:00 to 2:30 | Split screen. Left: the customer portal, typing "I took two Restwell gummies and woke up with hives, my daughter is 9" and submitting. Right: the request panel shows "Checking...". Cut to the panel flagged, with four quotes. A small real clock overlay shows the elapsed time | "This one isn't sample data. I'm writing it now." (pause) "Flagged in" (read the real number from the overlay) "seconds, with every quote copied word for word from what the customer wrote. If the model ever returns words the customer didn't write, On Notice throws them away." | The elapsed time, as measured |
| 2:30 to 3:05 | Global page → **Check quality**. Rows: On Notice (measured when built), Plain prompt, Careful prompt (the site row shows **Run it on this site**; do not click it on camera). The cursor runs along the first three columns: Gives a start date, Quotes checked against the text, Trap tickets wrongly cleared. Then it points at "Quotes dropped because they were not in the text". Expand "Trap tickets" | **Default:** "Anyone could ask an AI, 'does this ticket mention a side effect?', so we measured exactly that, and a careful prompt too. Same model, same 100 made-up tickets, answers locked before we tuned anything. At finding cases, the prompts and On Notice land on about the same number. But neither prompt can tell you when the clock started, neither checks its quotes, and" (real number) "trap tickets slipped through." **Only if the page shows On Notice ahead on "Found" by 2 or more:** replace "about the same number" with "On Notice found" (real number) "of 20; the careful prompt found" (real number) | The real numbers, read from the page. "Sample tickets were written with AI help." |
| 3:05 to 3:40 | Rovo chat. Pick the On Notice agent and click the starter "Before I close SUP-140, check it for side effects." The answer shows "Do not close this request until a person has reviewed it", with quotes. Then a 6-second cut of the Automation rule "before resolve → On Notice → reopen" firing (S5 is required; if Automation failed it, cut instead to a second agent calling `screen-request`) | "More and more tickets are closed by AI agents with no person reading them. Atlassian's own blog put it this way: 'No ticket created. No queue touched. No human involved.' So On Notice's check is a Rovo action any agent or automation can call before it closes a request. If there's a possible side effect, the answer is: don't close it." | "screen-request: a pre-close check for any agent" |
| 3:40 to 4:10 | A simple architecture card: the JSM trigger leads to the queue, which runs screen (fast model) and extract; code verifies quotes, applies the rules and runs the clock; the results feed the panel, the global page and Rovo. A badge reads "No AI in the clock or the rules" | "Who's it for? Supplement, over-the-counter and cosmetics brands that run support on Jira Service Management. They have the same 15-business-day duty as drug makers, and none of the safety software. It's built on Forge, with Forge SQL, a job queue and Claude. A fast model reads every ticket. Code checks every quote, applies the rules and does the date math, holidays included." | "Built on Forge · Forge SQL · Rovo · Claude" |
| 4:10 to 4:25 | Back to the SUP-140 panel. The limits line is visible in the footer. Fade to the logo | "On Notice is a triage aid. A person confirms every case, and it never files a report. But it makes sure somebody looks, before the clock runs out." | The limits line, then "On Notice: the clock starts when the message arrives." |

## Recording notes

- Record each row as a separate take, then cut them together. Never fake a number; read every number from the screen on the day.
- Record the live-ticket take (2:00) last, and twice, and keep the faster honest take.
- Do not show the Settings page with a real email, site URL or account name. Crop the browser chrome.
- Music: a CC0 track (for example from Pixabay Music) at low volume under the voice-over, and off during the hero line.
- Captions: export the SRT, check that every caption uses US spelling, and upload it with the video.

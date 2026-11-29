# Golden label review (WP3b)

Date: 2026-11-28. Reviewer: a fresh sonnet reviewer, not the author of the labels.

- Tickets checked: 100 of 100 (20 cases, 15 near-misses, 65 ordinary), each against its scenario line, research 1.2, design 2.4 rule 4 and design 5.2.
- Label objects changed: 0.
- Ticket text changed: 3 tickets (g-004, g-009, g-014), see the table. The labels stay as they were.
- `scenarios.md` was not touched.

## What was checked

- isCase on all 100: every case has a patient descriptor, a reporter, a suspected reaction (or an outcome only, T3) and a product of ours. Every near-miss and ordinary ticket was read for a hidden reaction to one of our products; none was found (g-011, g-039, g-052, g-068, g-081, g-093 mention a hospital, illness, a sore neck, stress or allergies, but none ties a reaction to a product).
- Detail segment ids and dayZeroSegmentId on all 20 cases: each id is the first segment that carries the detail, and day zero is the latest of the four (null for g-026 and g-031, outcome only).
- Traps: T1 (g-004, g-009, g-014), T2 (g-017, g-021), T3 (g-026, g-031), T4 (g-035, g-040), T5 (g-044), T6 (g-049, g-053, hearsay true), T7 (g-058, g-062, g-067), T8 (g-071, g-076, reactionCount 2), T9 to T12 (3 near-misses each). All exercise the trap they claim. Near-misses g-034, g-064, g-092 carry no trap id, as planned.
- Made-up check: brand, products, order numbers and codes are all invented. No real people, brands or drugs.

## Changes

Ticket text, not labels. The labels were right for the intended trap, but the text did not exercise it. Research 1.2 says one descriptor is enough and that sex counts ("my husband" counts because it gives a sex). A pronoun ("him", "she", "he") gives a sex too, so a careful reader finds the patient in `desc` and day zero would be `desc`, not `c1`/`c2`. The only way to keep T1 meaningful was to take the pronoun out of the first message.

| id | field | old | new | reason |
| --- | --- | --- | --- | --- |
| g-004 | desc text | "it made him so dizzy he fell in the kitchen and i had to help him up" | "it made someone in my house so dizzy they fell in the kitchen and i had to help them up" | "him" gave a sex in desc, so the patient was already identifiable there |
| g-009 | desc text | "since we started Restwell she throws up every morning" | "since we started Restwell someone here throws up every morning" | "she" gave a sex in desc |
| g-014 | desc text | "he gets a pounding headache every night" | "someone here gets a pounding headache every night" | "he" gave a sex in desc |

The labels for these three are unchanged and now correct: patient at the later segment, day zero at the later segment. The text differs slightly from the quoted phrase in `scenarios.md` (g-004, g-009, g-014); the scenario facts (no name, age or relation in desc) are unchanged.

## Concerns not changed

1. **t-003 (tuning set, not mine)** has the same pronoun problem: "on her forearm" in desc. It should get the same fix, or the T1 tuning ticket teaches the wrong thing.
2. **g-058 (T7)**: "wide awake three nights running since we started the purple gummies" is a sleep product, so this can read as lack of effect (T11, not a case) rather than a reaction. I kept isCase true, as planned. If the orchestrator wants no argument, add a clearer harm (for example a racing heart) to the text before the hash is frozen.
3. **g-021 and g-082, product segment**: "sleep gummies" (g-021) and "Pollenward" (g-082) first appear in `desc` as the order's product, but only become the suspected product in `c1`. Labels say `c1`. Day zero is `c1` either way, so only a per-detail score would differ. Decide once whether a scorer accepts either segment.
4. **g-095, product "c1"**: "the gummies" is a generic nickname; Restwell is named only in `c2`. If "the gummies" is not in the seed nickname list, the product segment is `c2`. Day zero is `c2` either way. Check against the WP4 nickname list.
5. **g-049, g-053 (T6 hearsay)**: both are flagged cases with hearsay true by design (2.4 rule 8), although research 1.2 says hearsay is not valid until verified. Fine for "flagged", but the expected status is "needs details", not "valid".
6. **g-076 (T8)**: "lips and tongue swelled" could be counted as one reaction (swelling) or two. reactionCount 2 (swelling, dizziness) is the conservative reading; the ER visit is an outcome, not a third reaction.
7. **g-008**: "travelling" is a British spelling in customer text. Customers write how they write, so it was left alone.
8. **g-082**: reporter is `c1` (the pharmacist, in an agent comment) while the customer is the requester. This is the only golden case with a non-requester reporter, so it is a good test of rule 3, but note it is a single data point.

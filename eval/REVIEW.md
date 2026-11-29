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

## v2 review

Date: 2026-11-28. File: `eval/golden-v2.json` (hash in `eval/LABELS-v2.sha256`). Written blind: nothing in `src/ai/`, `eval/tuning.json`, `eval/reference-result.json` or any prompt file was opened. Second pass: every item reread as a skeptical reviewer, plus a script check (scratchpad, not committed) that every evidence quote is a verbatim substring of the segment it cites, every detail segment matches its evidence segment, and day zero is the latest evidence segment (null for outcome-only).

- Items: 100 (36 cases, 24 near-misses, 40 ordinary). Traps: T1 x3, T2 x3, T3 x6, T4 x2, T5 x1, T6 x2, T7 x5, T8 x3, T9 x4, T10 x4, T11 x4, T12 x3.
- Format: same as `golden.json` (ids are `v-001` to `v-100`), plus an extra `label.evidence` object giving, for each detail, the segment id and the verbatim quote. Outcome-only cases carry an `outcome` quote and `reaction: null`. `hearsay`, `outcomeOnly` and `reactionCount` are used as in `golden.json`. A scorer that rejects unknown keys must ignore `evidence`.
- Convention for a requester reporter: the evidence quote is the first phrase showing the requester's own involvement, and it counts toward day zero. A reporter who is not the requester (v-034) cites the segment that names them.

### Changes

| id | field | old | new | reason |
| --- | --- | --- | --- | --- |
| v-062 | reporter quote | "that's all I know right now" | "my daughter, 12" | the old quote showed no involvement; the new one ties the requester to the patient |
| v-061 | reporter quote | "I need Restwell paused" | "my brother" | same reason |

No label value (isCase, segment ids, day zero, trap) changed in the second pass.

### Judgment calls left as written

1. v-021: the product is only "PW" (from "PW subscription"). Intentionally hard; a reader who knows the catalog infers Pollenward.
2. v-026: "the little purple jar of sleep chews" is a deliberate paraphrase of the purple gummies. The agent note's "Caller is the daughter" is taken to be the requester.
3. v-016: product is the generic "the gummies" and the patient is relayed second-hand, so hearsay is true.
4. v-017, v-078, v-092 name a reaction to a different brand or a knockoff, so they are near-misses with no trap. v-092 is the riskiest: a counterfeit complaint might be reportable on a real site, but here the product is stated to be not ours.
5. v-050 and v-022 use "headache" and "sick" as idioms with no product tied to them (T12). v-057 and v-083 are injuries from delivery or packaging, labeled ordinary.
6. v-056: "falling asleep mid-sentence" is read as a reaction (drowsiness); the grandmother is the patient and the requester is the carer.
7. The T3 follow-up case v-063 is a normal case (reaction in c1), not outcomeOnly, so day zero is c1.
8. v-009 and v-072 (T1): the patient descriptor arrives in a later message and the first message has no pronoun that gives a sex.

Hard-case counts (cases only; a case can count in several): outcome only 6 (v-007, v-011, v-047, v-061, v-062, v-063), nickname or misspelling 9 (v-011, v-019, v-021, v-024, v-026, v-047, v-049, v-076, v-086), spread over three or more messages 5 (v-009, v-049, v-052, v-054, v-096), caregiver, nurse or pharmacist reporter 7 (v-031, v-034, v-035, v-056, v-058, v-067, v-080), non-English 5 (v-038, v-040, v-043, v-045, v-047). Six more non-English tickets are ordinary (v-006, v-015, v-030, v-066, v-077, v-095).

## Tuning additions

Added to `eval/tuning.json` on Sat, Nov 28, 2026, for the recall fix (round 4). Written from the trap
definitions and the seed products only; no golden ticket was read or copied. The tuning set is now 44
tickets (13 cases, 9 near misses, 22 ordinary).

- t-031 (T3): a father died about ten days after starting Pollenward; no reaction described, outcome only.
- t-032 (T3): a wife, 52, admitted to the hospital a week after starting Fernlight; outcome only.
- t-033 (T7): "the allergy tabs" gave dry mouth and a racing heart; two reactions.
- t-034 (T7): "the fern light stuff" made cheeks burn and peel (split brand name).
- t-035 (T7): misspelled "restwel gummys"; a daughter, 7, with nightmares and bedwetting; two reactions.
- t-036 (T1): spread over three messages: product in the description, reaction in c1, patient in c2.
- t-037: an agent's call note records the customer's rash; every detail is in the agent message (design 2.6).
- t-038 (near miss): a hospital stay for planned knee surgery, with Pollenward named.
- t-039 (near miss): Restwell gave the best sleep in years (a wanted effect, no harm).
- t-040 (near miss, T10): the doctor said to stop all supplements before surgery; pause Restwell; no reaction.
- t-041 (near miss, T12): "this checkout is giving me a headache" while buying the allergy pills.
- t-042 (ordinary): the serum bottle leaked and stained a scarf; no person was hurt.
- t-043 (ordinary): asks for the 90-count "allergy tabs".
- t-044 (ordinary): unsubscribe from the Fernlight newsletter because the customer's mother passed away.

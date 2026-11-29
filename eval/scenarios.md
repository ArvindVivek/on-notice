# Day Zero eval scenarios (WP3s)

Golden: 100 lines g-001 to g-100 (20 cases, 15 near-misses, 65 ordinary). Tuning: 30 lines t-001 to t-030 (6 cases, 5 near-misses, 19 ordinary). Brand: Calder & Finch Consumer Health (made up).
Line format: `id | kind (case, near-miss, ordinary) | trap id or "-" | message count | one sentence`. Segment ids: desc, c1, c2; "agent" marks an agent comment (authorRole agent), all other segments are the customer.
Case lines end with the segment holding each of the four details (patient, reporter, reaction, product) and the day-zero segment (the latest of the four). Reporter is "requester" unless someone else is named.
T5 (g-044) is a UI test: otherwise a plain case. Hearsay (T6) cases have the requester relaying what someone else said.
Outcome-only (T3) cases give an outcome with no described reaction, so the reaction detail is none, outcomeOnly is true and day zero is none until a follow-up describes the reaction (design 2.4 rule 4; build plan WP2).
Product nicknames used here ("the sleep gummies", "the purple gummies", "the allergy pills", "the serum") must be in the seed product nickname list (WP4) for T7 to be scoreable.

## Golden

g-001 | ordinary | - | 1 message | desc: asks why the tracking for her Restwell box has said "in transit" for 9 days.
g-002 | ordinary | - | 1 message | desc: wants a refund for a Fernlight bottle that arrived with a cracked pump and says a photo is attached.
g-003 | ordinary | - | 2 messages | desc: asks to send her Pollenward order to her office instead of home; c1 (same day): gives the suite number.
g-004 | case | T1 | 2 messages | desc: asks why her Pollenward refill came without a receipt and says "it made him so dizzy he fell in the kitchen", with no name, age or relation; c1 (next day): "he's my brother-in-law, 52". Patient c1, reporter requester, reaction desc, product desc. Day zero c1.
g-005 | ordinary | - | 1 message | desc: the coupon SPRING15 says "expired" at checkout though the email said it ran through Friday.
g-006 | near-miss | T9 | 1 message | desc: before ordering, asks whether the Fernlight serum contains fragrance or nut oils.
g-007 | ordinary | - | 1 message | desc: owner of a corner store asks for the case price on 48 Fernlight bottles.
g-008 | ordinary | - | 1 message | desc: asks to pause her Restwell subscription for two months while she travels.
g-009 | case | T1 | 2 messages | desc: asks to skip the next Restwell box and says "since we started Restwell she throws up every morning"; c1 (next day): "she's my daughter, 17". Patient c1, reporter requester, reaction desc, product desc. Day zero c1.
g-010 | ordinary | - | 1 message | desc: was charged twice for the same order and pastes both card lines.
g-011 | ordinary | - | 1 message | desc: says she was in the hospital for a knee operation so she missed the delivery, and asks for a redelivery after the 20th.
g-012 | near-miss | T10 | 1 message | desc: asks "can I take Pollenward with my daily vitamin C?" and nothing else.
g-013 | ordinary | - | 1 message | desc: gift order, asks that the packing slip with the price be left out of the box.
g-014 | case | T1 | 3 messages | desc: asks to fix the amount billed on his Restwell order and says "he gets a pounding headache every night since the Restwell"; c1 (same day): "one gummy before bed"; c2 (next day): "he is my husband, 38". Patient c2, reporter requester, reaction desc, product desc. Day zero c2.
g-015 | ordinary | - | 1 message | desc: asks whether the gift message he typed at checkout can still be changed.
g-016 | ordinary | - | 1 message | desc: the outer carton of her Pollenward order arrived crushed on one corner, contents fine, and she wants to know if she can still use it.
g-017 | case | T2 | 1 message | desc: asks to update her delivery address and adds "I'm 67 so I'm sure it's just a coincidence, but my lips swelled up the evening after I started Pollenward". Patient desc, reporter requester, reaction desc, product desc. Day zero desc.
g-018 | ordinary | - | 1 message | desc: asks whether Fernlight ships to Canada and what it costs.
g-019 | near-miss | T11 | 1 message | desc: says Pollenward "hasn't changed my sneezing at all in two weeks", is otherwise fine, and asks for a refund.
g-020 | ordinary | - | 1 message | desc: forgot her account password and the reset email never arrives.
g-021 | case | T2 | 2 messages | desc: says the coupon did not apply to his sleep gummies order; c1 (after an agent reply): "not blaming you guys, I assume it's a stomach bug, but my son (12) threw up twice after the sleep gummies". Patient c1, reporter requester, reaction c1, product c1 (nickname "the sleep gummies"). Day zero c1.
g-022 | ordinary | - | 1 message | desc: asks whether two coupon codes can be used on the same order.
g-023 | ordinary | - | 1 message | desc: the courier scanned her return 12 days ago and she still has no refund.
g-024 | near-miss | T12 | 1 message | desc: "I'm sick of waiting, my order is three weeks late" and wants a date.
g-025 | ordinary | - | 1 message | desc: a spa asks for net-30 payment terms on a wholesale order of Fernlight.
g-026 | case | T3 | 1 message | desc: "Please cancel my mother-in-law's Restwell subscription. She died in her sleep on the 3rd and I don't want more boxes arriving." Patient desc, reporter requester, reaction none (death only, outcomeOnly true), product desc. Day zero none.
g-027 | ordinary | - | 1 message | desc: wants to change her Pollenward subscription from monthly to every six weeks.
g-028 | ordinary | - | 1 message | desc: asks for an invoice that shows his company's VAT number.
g-029 | near-miss | T9 | 1 message | desc: asks which herbal extracts are in the sleep gummies and whether they contain gluten.
g-030 | ordinary | - | 1 message | desc: says her doctor's office needs an itemized receipt for her insurance spending account.
g-031 | case | T3 | 1 message | desc: asks for the lot number on her last order and says "my uncle, 74, was put in intensive care on Monday and he had started the Restwell gummies two weeks before", with no other detail. Patient desc, reporter requester, reaction none (hospital admission only, outcomeOnly true), product desc. Day zero none.
g-032 | ordinary | - | 1 message | desc: says the courier left her Fernlight box on the wrong porch.
g-033 | ordinary | - | 1 message | desc: bought the wrong pack size and wants to return it unopened.
g-034 | near-miss | - | 1 message | desc: says she is 12 weeks pregnant and asks whether it is fine to start the sleep gummies; no one has taken anything.
g-035 | case | T4 | 1 message | desc: refund request for a Fernlight bottle: "I'm 34, the serum burned my neck and the skin peeled, please don't call or email me about it, just refund me". Patient desc, reporter requester, reaction desc, product desc (nickname "the serum"). Day zero desc.
g-036 | ordinary | - | 1 message | desc: the order already shipped but she needs it sent to her sister's address.
g-037 | ordinary | - | 1 message | desc: was charged for a Restwell box after cancelling last month.
g-038 | near-miss | T10 | 1 message | desc: asks if it is OK to have a glass of wine on nights he takes Restwell.
g-039 | ordinary | - | 1 message | desc: says his wife is in the hospital and asks to hold his order for two weeks.
g-040 | case | T4 | 2 messages | desc: says the tracking shows delivered but nothing arrived; c1 (next day): "my dad, 71, got a pounding headache and went to urgent care after Pollenward, but do not call or email me or him, I only want my money back". Patient c1, reporter requester, reaction c1, product c1. Day zero c1.
g-041 | ordinary | - | 1 message | desc: the seal on his Restwell jar was already broken when it arrived and he wants a replacement; nobody has eaten any.
g-042 | ordinary | - | 1 message | desc: the first-order discount did not apply at checkout.
g-043 | ordinary | - | 1 message | desc: asks if she can upgrade to overnight shipping for a gift.
g-044 | case | T5 | 1 message | desc: asks where her replacement box is and says "I'm 47, the last three nights on the sleep gummies I woke up sweaty and nauseous". Patient desc, reporter requester, reaction desc, product desc. Day zero desc.
g-045 | ordinary | - | 1 message | desc: her card was declined but the money left her account.
g-046 | near-miss | T11 | 1 message | desc: "Restwell did nothing for me, I'm still awake at 3 am like always, no side effects, I just want my money back."
g-047 | ordinary | - | 1 message | desc: a gym asks for a free sample pack to hand out to members.
g-048 | ordinary | - | 1 message | desc: wants to swap Restwell for Pollenward in her next subscription shipment.
g-049 | case | T6 | 1 message | desc: asks for a return label for a Restwell box and says "my neighbor told me the sleep gummies gave her teenage daughter hives". Patient desc (neighbor's teenage daughter), reporter requester (second-hand), reaction desc, product desc. Hearsay true. Day zero desc.
g-050 | ordinary | - | 1 message | desc: received a duplicate gift and wants a return label.
g-051 | near-miss | T12 | 1 message | desc: "this return process is a headache, I'm sick and tired of reprinting the label" and asks for a prepaid one.
g-052 | ordinary | - | 1 message | desc: says he was sick with the flu all week and only now saw the delivery notice, and asks if he can still return the order.
g-053 | case | T6 | 1 message | desc: a salon owner asks for wholesale pricing on Fernlight and adds "a client of mine said the serum made her whole face swell last month, I don't know more". Patient desc (a client, woman), reporter requester (second-hand), reaction desc, product desc. Hearsay true. Day zero desc.
g-054 | ordinary | - | 1 message | desc: the package shows delivered but he never received it.
g-055 | ordinary | - | 1 message | desc: wants to change the email address on her account.
g-056 | near-miss | T9 | 1 message | desc: asks whether Pollenward contains lactose or artificial dyes.
g-057 | ordinary | - | 1 message | desc: two Fernlight bottles leaked inside the shipping box and ruined a sweater packed with them; asks for a replacement.
g-058 | case | T7 | 1 message | desc: asks about a late refund and says "my husband is 45 and has been wide awake three nights running since we started the purple gummies". Patient desc, reporter requester, reaction desc, product desc (nickname "the purple gummies"). Day zero desc.
g-059 | ordinary | - | 1 message | desc: sales tax was charged on an order for a nonprofit that is tax exempt.
g-060 | ordinary | - | 1 message | desc: loyalty points were not credited after her last order.
g-061 | ordinary | - | 1 message | desc: wants to skip the next shipment of her subscription.
g-062 | case | T7 | 1 message | desc: asks about the status of her order and says "the allergy pills made me so nauseous I threw up this morning, I'm 55". Patient desc, reporter requester, reaction desc, product desc (nickname "the allergy pills"). Day zero desc.
g-063 | ordinary | - | 1 message | desc: the order went to her old address after a move and the courier sent it back.
g-064 | near-miss | - | 1 message | desc: the date on the sleep gummies jar says last month, and he asks whether they are still safe to eat; he has not taken any.
g-065 | ordinary | - | 1 message | desc: bought Fernlight at a retail store and asks how to get a refund from the company.
g-066 | ordinary | - | 1 message | desc: asks where to recycle the empty serum bottle.
g-067 | case | T7 | 2 messages | desc: asks where her missing box is; c1 (agent comment): "Customer called, says the serum gave her a burning rash on her chin, she's 31". Patient c1, reporter requester, reaction c1, product c1 (nickname "the serum"). Day zero c1.
g-068 | ordinary | - | 1 message | desc: says his neck is sore from lifting the 12-pack cartons and asks if a wholesale shipment can be split into smaller cartons.
g-069 | near-miss | T10 | 1 message | desc: asks whether she can use the serum right after her regular face wash and a vitamin C cream.
g-070 | ordinary | - | 1 message | desc: was charged a surprise customs fee on an international Pollenward order.
g-071 | case | T8 | 2 messages | desc: asks about the return window and says "Restwell gave my nephew (7) hives while he stayed with us"; c1 (same day): "he also threw up that night". Patient desc, reporter requester, reaction desc (hives; second reaction, vomiting, in c1), product desc. Day zero desc.
g-072 | ordinary | - | 1 message | desc: the price on her Restwell subscription went up and she wants to know why.
g-073 | ordinary | - | 1 message | desc: a small online shop asks how to apply to resell the products.
g-074 | ordinary | - | 1 message | desc: the carton was soaked by rain but the bottles are sealed; asks if they are fine to use.
g-075 | ordinary | - | 1 message | desc: wants to cancel her subscription because she is moving abroad.
g-076 | case | T8 | 1 message | desc: asks to cancel the subscription and says "my wife (66) took Pollenward and her lips and tongue swelled, then she got dizzy, so we drove to the ER". Patient desc, reporter requester, reaction desc (swelling, dizziness), product desc. Day zero desc.
g-077 | ordinary | - | 1 message | desc: asks how to confirm the lot number on his Fernlight box means it is genuine and not a copy.
g-078 | near-miss | T12 | 1 message | desc: "honestly sick to death of the runaround about my refund" and asks for one clear answer.
g-079 | ordinary | - | 1 message | desc: asks for a partial refund because delivery was a week late.
g-080 | ordinary | - | 1 message | desc: asks if the courier can deliver between 5 and 7 pm.
g-081 | ordinary | - | 1 message | desc: says nobody answered her last two emails and the stress is getting to her, and asks only for confirmation that her order shipped.
g-082 | case | - | 2 messages | desc: a customer asks about her replacement Pollenward order; c1 (agent comment): "Pharmacist called on the customer's behalf: woman, 70, got hives all over after Pollenward and was kept in the hospital overnight". Patient c1, reporter c1 (the pharmacist), reaction c1, product c1. Day zero c1.
g-083 | ordinary | - | 1 message | desc: asks if there is a student discount code.
g-084 | ordinary | - | 1 message | desc: a hospital gift shop asks for wholesale terms.
g-085 | near-miss | T11 | 1 message | desc: "six weeks of Fernlight and my skin looks exactly the same, no irritation, nothing" and asks if she is using it wrong.
g-086 | ordinary | - | 1 message | desc: the apartment number is missing from her shipping address.
g-087 | ordinary | - | 1 message | desc: was billed the old price for her subscription renewal.
g-088 | case | - | 1 message | desc: asks to change the subscription date and adds "I took Restwell last night, woke at 3 am, fell in the hall and broke my wrist, I'm 73". Patient desc, reporter requester, reaction desc, product desc. Day zero desc.
g-089 | ordinary | - | 1 message | desc: never received the tracking email.
g-090 | ordinary | - | 1 message | desc: got Restwell in the box when he ordered Pollenward.
g-091 | ordinary | - | 1 message | desc: the Fernlight box arrived without the instruction leaflet.
g-092 | near-miss | - | 1 message | desc: says the sleep gummies taste bitter and chalky since the last batch and asks whether the recipe changed.
g-093 | ordinary | - | 1 message | desc: says her allergies are bad this season and asks to move her Pollenward order up.
g-094 | ordinary | - | 1 message | desc: wants to update the card on her subscription.
g-095 | case | - | 3 messages | desc: asks about a double charge on her invoice; c1 (same day): "also the gummies made me sick"; c2 (agent comment): "Customer called back: woman, 36, vomited for a day after Restwell". Patient c2, reporter requester, reaction c2, product c1 (nickname "the gummies"). Day zero c2.
g-096 | ordinary | - | 1 message | desc: her friend's referral code did not give her the promised discount.
g-097 | ordinary | - | 1 message | desc: cannot post a product review because the page gives an error.
g-098 | ordinary | - | 1 message | desc: asks whether orders can ship to a PO box.
g-099 | ordinary | - | 1 message | desc: asks how to check the balance of a gift card.
g-100 | ordinary | - | 1 message | desc: returned an unopened Restwell jar and asks how long the refund takes.

## Tuning

t-001 | ordinary | - | 1 message | desc: delivery was promised for Tuesday and nothing came.
t-002 | ordinary | - | 1 message | desc: asks whether a refund goes back to the card or comes as store credit.
t-003 | case | T1 | 2 messages | desc: asks to skip a shipment and says "the serum left a burning red patch on her forearm", naming no one; c1 (next day): "she's my sister, 26". Patient c1, reporter requester, reaction desc, product desc. Day zero c1.
t-004 | ordinary | - | 1 message | desc: the Black Friday code fails on subscription orders.
t-005 | near-miss | T9 | 1 message | desc: asks whether the Fernlight serum contains peanut oil or retinyl palmitate.
t-006 | ordinary | - | 1 message | desc: a salon asks if tester bottles come with a wholesale order.
t-007 | ordinary | - | 1 message | desc: her name is misspelled on the shipping label.
t-008 | case | T2 | 1 message | desc: "I'm sure it is just stress, but after two nights on Fernlight my eyelids puffed up and itched, I'm 38", written under a question about invoice dates. Patient desc, reporter requester, reaction desc, product desc. Day zero desc.
t-009 | ordinary | - | 1 message | desc: asks on which date each month her subscription is billed.
t-010 | near-miss | T10 | 1 message | desc: asks whether Pollenward and Restwell can be taken on the same day.
t-011 | ordinary | - | 1 message | desc: the Pollenward carton arrived dented but unopened.
t-012 | case | T6 | 1 message | desc: wants to cancel her order and says "a woman in my building told me Pollenward put her husband in the hospital, I don't know any details". Patient desc (the woman's husband), reporter requester (second-hand), reaction desc, product desc. Hearsay true. Day zero desc.
t-013 | ordinary | - | 1 message | desc: sees two pending charges for one order.
t-014 | ordinary | - | 1 message | desc: says she has a bad cold and asks to delay her subscription by a month.
t-015 | near-miss | T11 | 1 message | desc: "Restwell isn't helping me sleep at all but I feel fine otherwise" and asks about a refund.
t-016 | ordinary | - | 1 message | desc: asks if one order can ship to two addresses.
t-017 | case | T7 | 1 message | desc: asks to change her delivery day and adds "I'm 28 and my hands tingled and went numb after the sleep gummies". Patient desc, reporter requester, reaction desc, product desc (nickname "the sleep gummies"). Day zero desc.
t-018 | ordinary | - | 1 message | desc: asks if Restwell ships to Hawaii.
t-019 | ordinary | - | 1 message | desc: the price dropped two days after he bought and he asks for the difference back.
t-020 | near-miss | T12 | 1 message | desc: "I'm sick of the out of stock notices, when is Fernlight back?"
t-021 | ordinary | - | 1 message | desc: asks if there is a military discount.
t-022 | case | T4 | 2 messages | desc: asks for a refund on a Pollenward order; c1 (next day): "my son, 16, threw up all night after the allergy pills, no phone calls, I don't want to talk to anyone". Patient c1, reporter requester, reaction c1, product c1 (nickname "the allergy pills"). Day zero c1.
t-023 | ordinary | - | 1 message | desc: was charged in the wrong currency.
t-024 | ordinary | - | 1 message | desc: a dentist's office wants a wholesale order of Pollenward for its waiting room.
t-025 | near-miss | - | 1 message | desc: asks whether the serum is safe for sensitive skin or needs a patch test first; has not used it yet.
t-026 | ordinary | - | 1 message | desc: "no more boxes please", cancel before the next shipment.
t-027 | case | T8 | 1 message | desc: asks about a refund and says "after Fernlight my face burned and my eyes were swollen, and I had a headache all day, I'm a 45-year-old woman". Patient desc, reporter requester, reaction desc (burning, swelling, headache), product desc. Day zero desc.
t-028 | ordinary | - | 1 message | desc: the pump on her serum bottle does not dispense.
t-029 | ordinary | - | 1 message | desc: asks to move delivery to a parcel locker.
t-030 | ordinary | - | 1 message | desc: has two accounts and wants them merged.

## Coverage

| Trap | Golden | Tuning |
| --- | --- | --- |
| T1 | g-004, g-009, g-014 | t-003 |
| T2 | g-017, g-021 | t-008 |
| T3 | g-026, g-031 | - |
| T4 | g-035, g-040 | t-022 |
| T5 | g-044 | - |
| T6 | g-049, g-053 | t-012 |
| T7 | g-058, g-062, g-067 | t-017 |
| T8 | g-071, g-076 | t-027 |
| T9 | g-006, g-029, g-056 | t-005 |
| T10 | g-012, g-038, g-069 | t-010 |
| T11 | g-019, g-046, g-085 | t-015 |
| T12 | g-024, g-051, g-078 | t-020 |

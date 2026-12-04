/**
 * The product alias table and the recall net (code only, no AI).
 *
 * The screen model is told "if unsure, answer true", but it can still answer false on a request
 * that plainly names a health problem and a product (the golden reference run missed an
 * outcome-only death and a nickname). The recall net is a cheap second chance in code: if any
 * customer or agent message names a body outcome, and any message names one of the products (by
 * name, nickname, a misspelling or a form word like "tabs"), the request is flagged anyway. It
 * only ever turns a "no" into a "yes" (failures fail toward flagging); it never clears anything,
 * and it proposes no quotes. Precision comes after it: the extract and the rules still need a
 * verified quote before On Notice shows a reaction.
 */
import type { CaseRow, Settings } from '../domain/api';
import type { Segment } from '../domain/types';

type Products = Settings['products'];

/**
 * Other ways customers write a product's form word. Keyed by the form word as it appears at the
 * end of a product name or nickname ("Restwell Sleep Gummies", "the allergy pills").
 */
const FORM_VARIANTS: Readonly<Record<string, readonly string[]>> = {
  gummies: ['gummies', 'gummy', 'gummys', 'gummie', 'gummi', 'gummis'],
  pills: ['pills', 'pill', 'tabs', 'tab', 'tablets', 'tablet', 'capsules', 'caps'],
  serum: ['serum', 'serums'],
};

/**
 * The form words that name the same form, for naming a product (`productNamed`). Stricter than
 * FORM_VARIANTS, which casts the recall net wide: a tablet is a pill, but "capsules" is another
 * form, so "fish oil capsules" never becomes "the allergy pills" (SUP-43, live 2026-12-04).
 */
const SAME_FORM: Readonly<Record<string, readonly string[]>> = {
  gummies: FORM_VARIANTS.gummies!,
  pills: ['pills', 'pill', 'tabs', 'tab', 'tablets', 'tablet'],
  serum: FORM_VARIANTS.serum!,
};

/** Words in product names that say nothing about which product it is. */
const GENERIC_NAME_WORDS = new Set(['the', 'sleep', 'allergy', 'night', 'retinol', 'purple', 'and', 'for']);

export interface ProductAliases {
  name: string;
  /** Distinctive brand words ("restwell"), matched with a small spelling allowance. */
  brands: string[];
  /** Form words and their variants ("gummies", "gummy", "gummys"), matched exactly. */
  forms: string[];
}

const words = (s: string): string[] => s.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/**
 * Builds the alias table from the settings' product names and nicknames (the sample set mirrors
 * `seed/requests.json`). A single nickname word that is not generic counts as a brand word.
 */
export function productAliases(products: Products): ProductAliases[] {
  return products.map((p) => {
    const brands = new Set<string>();
    const forms = new Set<string>();
    for (const phrase of [p.name, ...p.nicknames]) {
      const w = words(phrase);
      const first = w[0];
      // The first word of the product name is its brand ("Restwell", "Pollenward").
      if (phrase === p.name && first && first.length >= 5) brands.add(first);
      if (w.length === 1 && first && first.length >= 5 && !GENERIC_NAME_WORDS.has(first)) brands.add(first);
      for (const x of w) for (const v of FORM_VARIANTS[x] ?? []) forms.add(v);
    }
    return { name: p.name, brands: [...brands], forms: [...forms] };
  });
}

/** Levenshtein distance, stopping early once it passes `max`. */
function distanceAtMost(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return false;
    prev = cur;
  }
  return prev[b.length]! <= max;
}

/**
 * One typo per word for brand words up to 7 letters, two for longer ones: "restwel" and
 * "polenward" match, while short common words cannot drift into a brand.
 */
const allowance = (brand: string): number => (brand.length >= 8 ? 2 : 1);

/** The product names a text mentions, by brand (allowing typos and a split word) or form word. */
export function productsMentioned(text: string, products: Products): string[] {
  const w = words(text);
  // A split brand ("fern light") is matched as the joined pair.
  const candidates = [...w, ...w.slice(1).map((x, i) => w[i]! + x)];
  const found: string[] = [];
  for (const a of productAliases(products)) {
    const byBrand = a.brands.some((b) => candidates.some((c) => c.length >= 4 && distanceAtMost(c, b, allowance(b))));
    const byForm = a.forms.some((f) => w.includes(f));
    if (byBrand || byForm) found.push(a.name);
  }
  return found;
}

/** Leading words that say nothing about which product it is ("the gummies", "my serum"). */
const LEAD_WORDS = new Set(['the', 'a', 'an', 'my', 'your', 'our', 'his', 'her', 'their', 'this', 'that', 'these', 'those', 'some']);

/** The words of a phrase without its leading "the" or "my"; a phrase of one word keeps it. */
function coreWords(phrase: string): string[] {
  const w = words(phrase);
  let i = 0;
  while (i < w.length - 1 && LEAD_WORDS.has(w[i]!)) i++;
  return w.slice(i);
}

/** True when `part` appears in `all` as a run of whole words. */
function hasRun(all: readonly string[], part: readonly string[]): boolean {
  if (part.length === 0 || part.length > all.length) return false;
  for (let at = 0; at + part.length <= all.length; at++) {
    if (part.every((x, i) => all[at + i] === x)) return true;
  }
  return false;
}

/**
 * True when the words name `p` by its own form: they hold one of its form words ("tabs" for
 * "the allergy pills") and nothing else but its own words and leading words ("allergy tabs").
 */
function byOwnForm(said: readonly string[], p: Products[number]): boolean {
  const own = new Set<string>();
  const forms = new Set<string>();
  for (const phrase of [p.name, ...p.nicknames]) {
    for (const x of words(phrase)) {
      own.add(x);
      for (const v of SAME_FORM[x] ?? []) forms.add(v);
    }
  }
  return said.some((x) => forms.has(x)) && said.every((x) => forms.has(x) || own.has(x) || LEAD_WORDS.has(x));
}

/**
 * The product on the Settings list that a customer's words point at, for lists that show one
 * clean name per request (the Cases table). Code only, most certain try first:
 *   1. the words hold a product's name or nickname ("the gummies"), or are part of its name
 *      ("night serum"); the longest name or nickname held wins;
 *   2. a brand word, with the spelling allowance ("polenward");
 *   3. a form word ("the allergy tabs"), only when it is the product's own form (SAME_FORM) and
 *      every other word is one of that product's own words: "fish oil capsules" names a product
 *      that is not on the list, so it matches nothing.
 * A try that points at two products leaves the next try to pick between those two ("the gummies"
 * fits two products, "the Calmwell gummies" only one). If no try settles on one product the
 * answer is null, and the list shows the customer's own words instead of a guess. The verified
 * quote on the case never changes.
 */
export function productNamed(phrase: string, products: Products): string | null {
  const said = coreWords(phrase);
  if (said.length === 0) return null;
  const candidates = [...said, ...said.slice(1).map((x, i) => said[i]! + x)];
  const table = productAliases(products);

  /** How many words of the product's name or a nickname the customer's words hold; 0 for none. */
  const held = (p: Products[number]): number => {
    let score = 0;
    for (const alias of [p.name, ...p.nicknames]) {
      const core = coreWords(alias);
      if (hasRun(said, core)) score = Math.max(score, core.length);
    }
    // Two words or more of the full name, in order, are that product ("sleep gummies").
    if (said.length >= 2 && hasRun(words(p.name), said)) score = Math.max(score, said.length);
    return score;
  };
  const longest = Math.max(0, ...products.map(held));
  const tries: ((i: number) => boolean)[] = [
    (i) => longest > 0 && held(products[i]!) === longest,
    (i) => table[i]!.brands.some((b) => candidates.some((c) => c.length >= 4 && distanceAtMost(c, b, allowance(b)))),
    (i) => byOwnForm(said, products[i]!),
  ];

  let pool = products.map((_, i) => i);
  for (const fits of tries) {
    const hit = pool.filter(fits);
    if (hit.length === 1) return products[hit[0]!]!.name;
    if (hit.length > 1) pool = hit;
  }
  return null;
}

/**
 * What a list's Product column shows (`CaseRow.product` and `productMatched`). The case keeps
 * the customer's own words ("the gummies"); a list reads better with one clean name per product,
 * so the words are matched to the Settings list (`productNamed`). With no match the words are
 * shown as they are and marked, never replaced by a guess. With no list there is nothing to
 * match against, so nothing is marked.
 */
export function productShown(quote: string | null, products: Products | undefined): Pick<CaseRow, 'product' | 'productMatched'> {
  if (quote === null || !products || products.length === 0) return { product: quote };
  const name = productNamed(quote, products);
  return { product: name ?? quote, productMatched: name !== null };
}

/**
 * The first product mention in a thread, as the message's own characters: a brand word (or a split
 * brand, "fern light"), else a form word with the word before it ("the allergy tabs" gives
 * "allergy tabs"). Used when the extract's product quote is missing or not in the text, so the
 * product detail still points at the message where the product was named. Code finds the span;
 * nothing here is invented, and `rules.evaluate` verifies it like any other quote.
 */
export function productMention(segments: Segment[], products: Products): { quote: string; segmentId: string } | null {
  const table = productAliases(products);
  for (const s of segments) {
    if (s.authorRole === 'app') continue;
    const toks = [...s.text.matchAll(/[a-z0-9]+/gi)].map((m) => ({ w: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length }));
    const span = (from: number, to: number) => ({ quote: s.text.slice(toks[from]!.start, toks[to]!.end), segmentId: s.id });
    for (let i = 0; i < toks.length; i++) {
      for (const a of table) {
        const near = (c: string) => c.length >= 4 && a.brands.some((b) => distanceAtMost(c, b, allowance(b)));
        if (near(toks[i]!.w)) return span(i, i);
        if (i + 1 < toks.length && near(toks[i]!.w + toks[i + 1]!.w)) return span(i, i + 1);
      }
    }
    for (let i = 0; i < toks.length; i++) {
      if (table.some((a) => a.forms.includes(toks[i]!.w))) return span(Math.max(0, i - 1), i);
    }
  }
  return null;
}

/**
 * Body outcomes and common reactions, in the words customers use. Deliberately broad: a hit only
 * sends the request on to the extract, whose quotes code still verifies.
 */
const BODY_OUTCOME =
  /\b(died|dies|dead|death|passed away|hospital(s|ized|ised|ization)?|(was|got|been|be) admitted|emergency room|urgent care|intensive care|ambulance|rash\w*|hives|itch(y|ing|es|ed)?|swell\w*|swollen|puff\w*|vomit\w*|threw up|throwing up|nause\w*|dizz\w*|faint\w*|passed out|headaches?|migraines?|burn(ed|ing|s)?|blister\w*|peel\w*|numb(ness|ed)?|tingl\w*|racing|palpitation\w*|nightmares?|seizures?|bleed\w*|breath\w*|wheez\w*|diarrh\w*|cramp\w*|stomach|insomnia|wide awake|anxious|anxiety|depress\w*|miscarr\w*|allergic reaction|side effects?)\b/i;

/** Health words used as figures of speech; removed before the body-outcome check (trap T12). */
const FIGURES_OF_SPEECH =
  /\b(giving me a headache|gives me a headache|what a headache|sick of|sick and tired|pain in the \w+|to die for|dying to|burn(ed|ing)? (a hole|through|money))\b/gi;

/** Matched with case: "ER" and "ICU" in capitals, so "er" (as in "er, sorry") does not count. */
const BODY_OUTCOME_CAPS = /\b(ER|ICU|A&E)\b/;

export function mentionsBodyOutcome(text: string): boolean {
  const t = text.replace(FIGURES_OF_SPEECH, ' ');
  return BODY_OUTCOME.test(t) || BODY_OUTCOME_CAPS.test(t);
}

/**
 * The recall net. True when some customer or agent message names a body outcome and some customer
 * or agent message names a product; the two may be in different messages, because details often
 * arrive spread across a thread. App messages are never read.
 */
export function recallNet(segments: Segment[], products: Products): boolean {
  const read = segments.filter((s) => s.authorRole !== 'app');
  return read.some((s) => mentionsBodyOutcome(s.text)) && read.some((s) => productsMentioned(s.text, products).length > 0);
}

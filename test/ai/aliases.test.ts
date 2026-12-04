import { describe, expect, it } from 'vitest';
import { mentionsBodyOutcome, productAliases, productMention, productNamed, productShown, productsMentioned, recallNet } from '../../src/ai/aliases';
import { SAMPLE_PRODUCTS } from '../../src/config';
import type { Segment } from '../../src/domain/types';

const PRODUCTS = SAMPLE_PRODUCTS.map((p) => ({ name: p.name, nicknames: [...p.nicknames] }));
const seg = (id: string, text: string, authorRole: Segment['authorRole'] = 'customer'): Segment => ({
  id,
  authorRole,
  createdAt: '2026-12-03T15:00:00.000Z',
  text,
});

describe('product aliases', () => {
  it('takes the brand from the product name and form variants from the name and nicknames', () => {
    const [restwell, pollenward] = productAliases(PRODUCTS);
    expect(restwell!.brands).toContain('restwell');
    expect(restwell!.forms).toEqual(expect.arrayContaining(['gummies', 'gummy', 'gummys']));
    expect(pollenward!.brands).toContain('pollenward');
    expect(pollenward!.forms).toEqual(expect.arrayContaining(['pills', 'tabs', 'tablets']));
  });

  it('finds products by name, misspelling, split brand and form word', () => {
    expect(productsMentioned('the restwel gummys', PRODUCTS)).toEqual(['Restwell Sleep Gummies']);
    expect(productsMentioned('I took Polenward', PRODUCTS)).toEqual(['Pollenward Allergy 24']);
    expect(productsMentioned('the fern light stuff', PRODUCTS)).toEqual(['Fernlight Retinol Night Serum']);
    expect(productsMentioned('the allergy tabs', PRODUCTS)).toEqual(['Pollenward Allergy 24']);
    expect(productsMentioned('Where is my order?', PRODUCTS)).toEqual([]);
    // Short common words do not drift into a brand.
    expect(productsMentioned('I rest well most nights', PRODUCTS)).toEqual(['Restwell Sleep Gummies']);
    expect(productsMentioned('the rest of it', PRODUCTS)).toEqual([]);
  });

  it('finds the first product mention as the message text, in thread order, skipping app messages', () => {
    expect(productMention([seg('desc', 'The fern light stuff made my cheeks burn.')], PRODUCTS)).toEqual({ quote: 'fern light', segmentId: 'desc' });
    expect(productMention([seg('desc', 'Where is my box?'), seg('c1', 'the allergy tabs gave him a headache')], PRODUCTS)).toEqual({
      quote: 'allergy tabs',
      segmentId: 'c1',
    });
    expect(productMention([seg('a1', 'Restwell case opened', 'app'), seg('c1', 'my rash is better')], PRODUCTS)).toBeNull();
  });
});

describe('the product a customer means', () => {
  it('gives the product name for a name, a nickname, or part of the name', () => {
    expect(productNamed('Restwell Sleep Gummies', PRODUCTS)).toBe('Restwell Sleep Gummies');
    expect(productNamed('the gummies', PRODUCTS)).toBe('Restwell Sleep Gummies');
    expect(productNamed('my Gummies', PRODUCTS)).toBe('Restwell Sleep Gummies');
    expect(productNamed('the serum', PRODUCTS)).toBe('Fernlight Retinol Night Serum');
    expect(productNamed('night serum', PRODUCTS)).toBe('Fernlight Retinol Night Serum');
    expect(productNamed('Pollenward', PRODUCTS)).toBe('Pollenward Allergy 24');
    expect(productNamed('the allergy pills', PRODUCTS)).toBe('Pollenward Allergy 24');
  });

  it('allows a misspelled brand, a split brand and another form word', () => {
    expect(productNamed('polenward', PRODUCTS)).toBe('Pollenward Allergy 24');
    expect(productNamed('fern light', PRODUCTS)).toBe('Fernlight Retinol Night Serum');
    expect(productNamed('allergy tabs', PRODUCTS)).toBe('Pollenward Allergy 24');
    expect(productNamed('a gummy', PRODUCTS)).toBe('Restwell Sleep Gummies');
  });

  it('gives no name when the words match nothing, or point at two products', () => {
    expect(productNamed('the face cream', PRODUCTS)).toBeNull();
    expect(productNamed('the', PRODUCTS)).toBeNull();
    expect(productNamed('', PRODUCTS)).toBeNull();
    expect(productNamed('the gummies', [])).toBeNull();
    expect(productNamed('the gummies and the serum', PRODUCTS)).toBeNull();
    const twoGummies = [
      { name: 'Restwell Sleep Gummies', nicknames: ['the gummies'] },
      { name: 'Calmwell Day Gummies', nicknames: ['the gummies'] },
    ];
    expect(productNamed('the gummies', twoGummies)).toBeNull();
    // A brand word or a longer part of the name settles it.
    expect(productNamed('the Calmwell gummies', twoGummies)).toBe('Calmwell Day Gummies');
    expect(productNamed('day gummies', twoGummies)).toBe('Calmwell Day Gummies');
  });

  // SUP-43 (live 2026-12-04): "fish oil capsules" showed as Pollenward because "capsules" was a pill word.
  it('never maps another form, or a product not on the list, to a listed product', () => {
    const sup43 = 'My husband took two of your fish oil capsules last night and felt queasy after. I think it was the food.';
    const quote = productMention([seg('desc', sup43)], PRODUCTS)?.quote ?? 'fish oil capsules';
    expect(productNamed(quote, PRODUCTS)).toBeNull();
    expect(productNamed('fish oil capsules', PRODUCTS)).toBeNull();
    expect(productNamed('the capsules', PRODUCTS)).toBeNull();
    expect(productNamed('fish oil tablets', PRODUCTS)).toBeNull();
    expect(productShown('fish oil capsules', PRODUCTS)).toEqual({ product: 'fish oil capsules', productMatched: false });
    // The same form, with only the product's own words, still maps.
    expect(productNamed('the allergy tablets', PRODUCTS)).toBe('Pollenward Allergy 24');
    expect(productShown('allergy tabs', PRODUCTS)).toEqual({ product: 'Pollenward Allergy 24', productMatched: true });
  });
});

describe('body outcomes', () => {
  it('matches deaths, hospital stays and common reactions', () => {
    for (const t of ['my dad passed away', 'she was admitted overnight', 'ended up in the ER', 'went to the ICU', 'broke out in hives', 'threw up all night', 'my heart was racing']) {
      expect(mentionsBodyOutcome(t)).toBe(true);
    }
  });

  it('ignores figures of speech and a lowercase "er" (trap T12)', () => {
    for (const t of ['this checkout is giving me a headache', 'I am sick of waiting', 'the color is to die for', 'er, where is my order?', 'Where is my order?']) {
      expect(mentionsBodyOutcome(t)).toBe(false);
    }
  });

  it('does not match words that only start like a symptom (seed O13: "lot number")', () => {
    for (const t of ['Where is the lot number on the serum bottle?', 'thanks for the hospitality', 'I admitted I forgot to order', 'my kitchen']) {
      expect(mentionsBodyOutcome(t)).toBe(false);
    }
    for (const t of ['my hands went numb', 'the numbness lasted a day', 'she was hospitalized', 'he got admitted', 'it was itchy']) {
      expect(mentionsBodyOutcome(t)).toBe(true);
    }
  });
});

describe('recall net', () => {
  it('fires when a body outcome and a product appear, even in different messages', () => {
    expect(recallNet([seg('desc', 'I bought Pollenward for my brother.'), seg('c1', 'it gave him a pounding headache')], PRODUCTS)).toBe(true);
    expect(recallNet([seg('desc', 'Customer called: the gummies gave her a rash.', 'agent')], PRODUCTS)).toBe(true);
  });

  it('stays out of requests with only one of the two, and never reads app messages', () => {
    expect(recallNet([seg('desc', 'Where are my gummies?')], PRODUCTS)).toBe(false);
    expect(recallNet([seg('desc', 'I broke out in hives.')], PRODUCTS)).toBe(false);
    expect(recallNet([seg('desc', 'Where are my gummies?'), seg('a1', 'Reaction: rash', 'app')], PRODUCTS)).toBe(false);
    expect(recallNet([seg('desc', 'This Restwell checkout is giving me a headache.')], PRODUCTS)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { toCaseRow } from '../../src/resolvers/caseRow';
import { DAY_ZERO, NOW, bodyValid, caseRecord } from './helpers';

const base = { now: NOW, timeZone: 'America/New_York', demoTimeline: false };

describe('toCaseRow', () => {
  it('counts business days for the US and calendar days for the EU', () => {
    const us = toCaseRow(caseRecord({ dueDate: '2026-12-24', dueIfSerious: '2026-12-24' }), base);
    expect(us.daysLeft).toEqual({ n: 5, unit: 'business', pastDue: false });
    const eu = toCaseRow(caseRecord({ mode: 'eu-medicine', dueDate: '2026-12-24' }), base);
    expect(eu.daysLeft).toEqual({ n: 7, unit: 'calendar', pastDue: false });
  });

  it('has no days left until a due date exists, and never counts past the holiday table', () => {
    expect(toCaseRow(caseRecord(), base).daysLeft).toBeNull();
    expect(toCaseRow(caseRecord({ dueDate: '2028-03-01' }), { ...base, now: '2028-03-10T12:00:00.000Z' }).daysLeft).toBeNull();
  });

  it('counts from the "if serious" date while seriousness is undecided, and not once decided not serious', () => {
    const undecided = bodyValid();
    undecided.seriousness = { ...undecided.seriousness, decided: null };
    // H5 on Thu, Dec 17: due if serious Tue, Dec 15 is 2 business days past.
    const row = toCaseRow(caseRecord({ dueDate: null, dueIfSerious: '2026-12-15', body: undecided }), base);
    expect(row.daysLeft).toEqual({ n: -2, unit: 'business', pastDue: true });
    const notSerious = { ...undecided, seriousness: { ...undecided.seriousness, decided: 'not-serious' as const } };
    expect(toCaseRow(caseRecord({ dueDate: null, dueIfSerious: '2026-12-15', body: notSerious }), base).daysLeft).toBeNull();
  });

  it('stops counting days in review when a person confirms or closes the case', () => {
    const body = { ...bodyValid(), confirmedBy: 'a', confirmedAt: '2026-12-08T15:00:00.000Z' };
    expect(toCaseRow(caseRecord({ status: 'confirmed', body }), base).daysInReview).toBe(5);
    const closed = { ...bodyValid(), notACase: { reason: 'test-or-spam' as const, by: 'a', at: '2026-12-04T15:00:00.000Z' } };
    expect(toCaseRow(caseRecord({ status: 'not-a-case', body: closed }), base).daysInReview).toBe(1);
    expect(toCaseRow(caseRecord({ flaggedAt: DAY_ZERO }), base).daysInReview).toBe(14);
  });

  it('shows the quoted product words, or none when the product is not found', () => {
    expect(toCaseRow(caseRecord(), base).product).toBe('Restwell Sleep Gummies');
    const body = bodyValid();
    body.details.product = { ...body.details.product, state: 'not-found-yet', quote: null };
    expect(toCaseRow(caseRecord({ body }), base).product).toBeNull();
  });

  it('shows the product name from the Settings list in place of the customer words', () => {
    const products = [
      { name: 'Restwell Sleep Gummies', nicknames: ['the gummies'] },
      { name: 'Fernlight Retinol Night Serum', nicknames: ['the serum'] },
    ];
    const saying = (quote: string) => {
      const body = bodyValid();
      body.details.product = { ...body.details.product, quote };
      return toCaseRow(caseRecord({ body }), { ...base, products });
    };
    expect(saying('the gummies')).toMatchObject({ product: 'Restwell Sleep Gummies', productMatched: true });
    expect(saying('the serum')).toMatchObject({ product: 'Fernlight Retinol Night Serum', productMatched: true });
    // No match: the customer's own words, marked, never a guess.
    expect(saying('the face cream')).toMatchObject({ product: 'the face cream', productMatched: false });
    // The case itself keeps the customer's words: only the row is changed.
    const body = bodyValid();
    body.details.product = { ...body.details.product, quote: 'the gummies' };
    toCaseRow(caseRecord({ body }), { ...base, products });
    expect(body.details.product.quote).toBe('the gummies');
  });

  it('marks nothing when there is no product list or no product', () => {
    expect(toCaseRow(caseRecord(), base)).not.toHaveProperty('productMatched');
    expect(toCaseRow(caseRecord(), { ...base, products: [] })).not.toHaveProperty('productMatched');
    const body = bodyValid();
    body.details.product = { ...body.details.product, state: 'not-found-yet', quote: null };
    const row = toCaseRow(caseRecord({ body }), { ...base, products: [{ name: 'Restwell Sleep Gummies', nicknames: [] }] });
    expect(row.product).toBeNull();
    expect(row).not.toHaveProperty('productMatched');
  });
});

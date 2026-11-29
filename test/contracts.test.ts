/** Pins the frozen contracts and the brand file. */
import { describe, expect, expectTypeOf, it } from 'vitest';
import { BRAND, LIMITS_LINE } from '../src/brand';
import { DETAIL_KEYS, SERIOUSNESS, type NotACaseReason } from '../src/domain/types';

describe('contracts', () => {
  it('NotACaseReason has no "unrelated" member, now or ever', () => {
    expectTypeOf<'unrelated'>().not.toMatchTypeOf<NotACaseReason>();
    expectTypeOf<NotACaseReason>().toEqualTypeOf<
      'no-health-effect' | 'not-our-product' | 'duplicate' | 'test-or-spam' | 'other'
    >();
  });

  it('lists the four details and eight seriousness criteria', () => {
    expect(DETAIL_KEYS).toEqual(['patient', 'reporter', 'reaction', 'product']);
    expect(SERIOUSNESS).toHaveLength(8);
  });

  it('builds the limits line from the brand name', () => {
    expect(LIMITS_LINE).toBe(
      'Triage aid, not a validated system of record. Sample data is made up. A person confirms every case. On Notice never files a report.',
    );
    expect(BRAND.accent.light).toBe('#0F766E');
    expect(BRAND.accent.dark).toBe('#2DD4BF');
  });
});

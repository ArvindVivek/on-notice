import { describe, expect, it } from 'vitest';
import { BRAND } from '../../src/brand';
import { ACCENT, DETAIL_COLORS, DETAIL_NAMES, themeCss } from '../../static/home/src/theme';

/** WCAG 2.x relative luminance of a #RRGGBB color. */
function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const [r, g, b] = channels as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe('contrast helper', () => {
  it('matches the known WCAG extremes', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 1);
    expect(contrast('#777777', '#777777')).toBeCloseTo(1, 5);
  });
});

describe('detail colors', () => {
  it('covers the four details', () => {
    expect([...DETAIL_NAMES]).toEqual(['patient', 'reporter', 'reaction', 'product']);
  });

  for (const name of DETAIL_NAMES) {
    for (const mode of ['light', 'dark'] as const) {
      it(`${name} text is at least 4.5:1 on its ${mode} background`, () => {
        const { fg, bg } = DETAIL_COLORS[name][mode];
        expect(contrast(fg, bg)).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe('theme stylesheet', () => {
  it('uses the brand accent for light and dark', () => {
    expect(ACCENT).toEqual(BRAND.accent);
    const css = themeCss();
    expect(css).toContain(`--dz-accent: ${BRAND.accent.light};`);
    expect(css).toContain(`--dz-accent: ${BRAND.accent.dark};`);
  });

  it('defines a text and a background property for every detail, in both modes', () => {
    const css = themeCss();
    for (const name of DETAIL_NAMES) {
      for (const mode of ['light', 'dark'] as const) {
        const { fg, bg } = DETAIL_COLORS[name][mode];
        expect(css).toContain(`--dz-${name}-fg: ${fg};`);
        expect(css).toContain(`--dz-${name}-bg: ${bg};`);
      }
    }
  });
});

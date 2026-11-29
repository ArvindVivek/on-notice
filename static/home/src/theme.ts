/**
 * On Notice's colors for the global page, exposed as CSS custom properties (design 1.2, 1.3).
 * The teal accent comes from BRAND. The four detail colors mark the four details a valid
 * report needs: patient, reporter, reaction and product. Each has a text color and a
 * background color, in a light and a dark value; test/home/theme.test.ts measures that
 * every text color is at least 4.5:1 (WCAG AA) against its own background.
 */
import { BRAND } from '../../../src/brand';

export type DetailName = 'patient' | 'reporter' | 'reaction' | 'product';

export interface ColorPair {
  /** Text color. */
  fg: string;
  /** Background the text sits on. */
  bg: string;
}

export interface ModeValue<T> {
  light: T;
  dark: T;
}

export const DETAIL_NAMES: readonly DetailName[] = ['patient', 'reporter', 'reaction', 'product'];

/**
 * Hues are kept apart so the four chips never read as one another: blue, purple, red-orange,
 * green. None of them is the teal accent. Tints are pale in light mode and deep in dark mode.
 */
export const DETAIL_COLORS: Record<DetailName, ModeValue<ColorPair>> = {
  patient: {
    light: { fg: '#0B4F8A', bg: '#E3EFFB' },
    dark: { fg: '#8EC5FF', bg: '#12304D' },
  },
  reporter: {
    light: { fg: '#5B2A9E', bg: '#F1E8FC' },
    dark: { fg: '#CDB0FF', bg: '#2E1B52' },
  },
  reaction: {
    light: { fg: '#9A2B12', bg: '#FDEBE4' },
    dark: { fg: '#FFB4A0', bg: '#4A1C10' },
  },
  product: {
    light: { fg: '#14602F', bg: '#E4F5EA' },
    dark: { fg: '#8FE0A8', bg: '#123B22' },
  },
};

/** The brand accent, light and dark. In styles, read it through `var(--dz-accent)`. */
export const ACCENT = BRAND.accent;

function declarations(mode: 'light' | 'dark'): string {
  const lines = [`  --dz-accent: ${ACCENT[mode]};`];
  for (const name of DETAIL_NAMES) {
    const pair = DETAIL_COLORS[name][mode];
    lines.push(`  --dz-${name}-fg: ${pair.fg};`);
    lines.push(`  --dz-${name}-bg: ${pair.bg};`);
  }
  return lines.join('\n');
}

/**
 * The stylesheet text that defines every custom property. Light is the default. Dark applies
 * when Atlassian sets `data-color-mode="dark"` on the document, or, when no mode is set, when
 * the viewer's system prefers dark.
 */
export function themeCss(): string {
  return [
    `:root {\n${declarations('light')}\n}`,
    `:root[data-color-mode="dark"] {\n${declarations('dark')}\n}`,
    `@media (prefers-color-scheme: dark) {\n:root:not([data-color-mode]) {\n${declarations('dark')}\n}\n}`,
  ].join('\n');
}

/** The value to pass wherever a component wants a color string: follows light and dark mode. */
export const ACCENT_VAR = 'var(--dz-accent)';

export function detailVars(name: DetailName): { color: string; background: string } {
  return { color: `var(--dz-${name}-fg)`, background: `var(--dz-${name}-bg)` };
}

// @vitest-environment happy-dom
// static/shared/icons.ts: every icon the Custom UI renders must be a component, never the
// `{ default: Icon }` object a production build makes of a CommonJS default import (React #130).
// Vitest resolves CommonJS defaults cleanly, so the production half is pinned two ways: the
// Vite config turns on the kit preset's cjsInterop, and the home harness screenshots (Quality and
// Settings crashed without it) run on a production build.
import { describe, expect, it } from 'vitest';
import * as icons from '../../static/shared/icons';
import { customUiConfig } from '../../static/vite.shared';

describe('shared icons', () => {
  it('exports only renderable components, none of them a wrapped default', () => {
    const exported = Object.entries(icons).filter(([name]) => name.endsWith('Icon'));
    // Every icon the panel and the global page use.
    expect(exported.length).toBeGreaterThanOrEqual(16);
    for (const [name, value] of exported) {
      expect(typeof value === 'object' && value !== null && 'default' in value, `${name} is a wrapped default`).toBe(false);
      expect(['function', 'object'], name).toContain(typeof value);
    }
  });

  it('builds both Custom UI bundles with the CommonJS interop the icons need', () => {
    expect(customUiConfig('panel').legacy?.inconsistentCjsInterop).toBe(true);
    expect(customUiConfig('home').legacy?.inconsistentCjsInterop).toBe(true);
  });
});

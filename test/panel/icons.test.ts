// @vitest-environment happy-dom
// static/shared/icons.ts: every icon the Custom UI renders must be a component, never the
// `{ default: Icon }` object a production build makes of a CommonJS default import (React #130).
import { describe, expect, it, vi } from 'vitest';
import * as icons from '../../static/shared/icons';

// Vitest resolves CommonJS defaults cleanly, so this module is made to arrive the way a
// production Vite build delivers it: the whole exports object as the default.
const { WrappedChevron } = vi.hoisted(() => ({ WrappedChevron: function ChevronRight() { return null; } }));
vi.mock('@atlaskit/icon/core/chevron-right', () => ({ default: { default: WrappedChevron } }));

describe('shared icons', () => {
  it('hands out the component when the build wraps the default', () => {
    expect(icons.ChevronRightIcon).toBe(WrappedChevron);
  });

  it('unwraps a wrapped default and leaves a plain component alone', () => {
    const Icon = () => null;
    expect(icons.unwrap({ default: Icon })).toBe(Icon);
    expect(icons.unwrap(Icon)).toBe(Icon);
  });

  it('exports only renderable components, none of them a wrapped default', () => {
    const exported = Object.entries(icons).filter(([name]) => name.endsWith('Icon'));
    // Every icon the panel and the global page use.
    expect(exported.length).toBeGreaterThanOrEqual(16);
    for (const [name, value] of exported) {
      expect(typeof value === 'object' && value !== null && 'default' in value, `${name} is a wrapped default`).toBe(false);
      expect(['function', 'object'], name).toContain(typeof value);
    }
  });
});

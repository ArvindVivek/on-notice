import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { fakeBridge } from '../src/kit/testing/bridge';

// The bridge fake keeps one resolver mock and a call log across a file; start each test clean.
afterEach(() => fakeBridge.reset());

// Atlaskit tokens call window.matchMedia when their modules load, and jsdom has none, so
// any test that renders an Atlaskit page (the home shell renders every tab) needs this.
// Setup files run before test imports. Tests that check dark mode replace it themselves.
// Typed through globalThis because the backend tsconfig (which includes test/) has no DOM lib.
const g = globalThis as { window?: { matchMedia?: unknown } };
if (g.window && typeof g.window.matchMedia !== 'function') {
  g.window.matchMedia = (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  });
}

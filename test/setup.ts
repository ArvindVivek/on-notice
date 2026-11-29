import '@testing-library/jest-dom/vitest';

// Atlaskit tokens call window.matchMedia when their modules load, and jsdom has none, so
// any test that renders an Atlaskit page (the home shell renders every tab) needs this.
// Setup files run before test imports. Tests that check dark mode replace it themselves.
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => undefined,
    removeListener: () => undefined,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
}

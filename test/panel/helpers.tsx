/**
 * Shared set-up for the issue panel tests: mount the real panel against the in-memory fake
 * API, the same way the local harness does, with no network and no Forge bridge.
 * Every test file that renders the panel also mocks `@forge/bridge` (the app shell asks it to
 * turn the theme on) and calls `resetPanel` after each test.
 */
import { cleanup, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PanelView } from '../../src/domain/api';
import type { CaseBody } from '../../src/domain/types';
import { App } from '../../static/panel/src/App';
import type { PanelContext } from '../../static/panel/src/context';
import { createFakePanelApi, fakeInvoke, type FakeOptions } from '../../static/panel/src/dev/fakeApi';
import { FAKE_PEOPLE, FAKE_TIME_ZONE, ME } from '../../static/panel/src/dev/fixtures';
import { fakeBridge, type FakeInvoke } from '../../src/kit/testing';

/**
 * `view` with a suggested "Significant disfigurement" on its reaction quote. The real extract
 * gives H2 no seriousness hint (live check, Nov 28), so the shared fixture has none; the tests of
 * the cosmetic criteria and of a shown suggestion add one here instead.
 */
export function withDisfigurementSuggestion(view: PanelView): PanelView {
  const body = view.body!;
  const reaction = body.details.reaction;
  return {
    ...view,
    body: {
      ...body,
      seriousness: {
        ...body.seriousness,
        suggested: [{ criterion: 'disfigurement', quote: reaction.quote!, segmentId: reaction.segmentId! }],
      },
    },
  };
}

/** Short enough that a test never waits long for the next look at a running check. */
export const FAST_POLL_MS = 15;

export interface MountOptions extends FakeOptions {
  /** What the kit's `kit.limits` resolver answers. Left out, the fake's made-up usage. */
  limits?: () => unknown;
  /** The request the panel sits in. Left out, the fixture's own key. */
  issueKey?: string | null;
}

export function mountPanel(view: PanelView, options: MountOptions = {}) {
  const { limits, issueKey, ...fake } = options;
  const api = createFakePanelApi(view, fake);
  fakeBridge.setInvoke(fakeInvoke(api, limits ? { 'kit.limits': limits } : {}) as FakeInvoke);
  const context: PanelContext = {
    issueKey: issueKey === undefined ? (view.caseRow?.issueKey ?? 'SUP-139') : issueKey,
    accountId: ME,
    timeZone: FAKE_TIME_ZONE,
    lookupName: async (accountId) => FAKE_PEOPLE[accountId] ?? null,
  };
  const user = userEvent.setup();
  const utils = render(<App context={context} pollMs={FAST_POLL_MS} />);
  return { api, user, context, ...utils };
}

/** Unmounts the panel and forgets which layout each request had last time. */
export function resetPanel(): void {
  cleanup();
  window.localStorage.clear();
}

/**
 * The panel's stylesheet as text. Vitest swaps every CSS import for an empty string (a `?raw`
 * import too), so the file is read from disk. The UI tsconfig has no Node types, which is why
 * the two Node functions used here are typed by hand.
 */
export function readPanelCss(): string {
  const node = (globalThis as unknown as { process: { getBuiltinModule(id: string): unknown } }).process;
  const { readFileSync } = node.getBuiltinModule('node:fs') as { readFileSync(path: string, encoding: 'utf8'): string };
  const { fileURLToPath } = node.getBuiltinModule('node:url') as { fileURLToPath(url: string): string };
  // The address of this file goes through a variable so that Vite does not treat the line as an asset import.
  const here = import.meta.url;
  return readFileSync(fileURLToPath(new URL('../../static/panel/src/panel.css', here).href), 'utf8');
}

/** A fixture's case body. Throws if the fixture is not a case, so a test cannot pass by accident. */
export function bodyOf(view: PanelView): CaseBody {
  if (!view.body) throw new Error('This fixture is not a case.');
  return view.body;
}

/** A copy of a case fixture with part of its body replaced. */
export function withBody(view: PanelView, change: Partial<CaseBody>): PanelView {
  return { ...view, body: { ...bodyOf(view), ...change } };
}

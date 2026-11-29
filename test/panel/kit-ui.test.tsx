// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
// The kit UI and the panel. The panel's door (static/panel/src/kit.ts) now lets one kit
// component through, LoadingState. The other four it used at the rc1 sync are drawn by the
// panel itself (the reasons are in that file and in docs/STATUS.md). Their checks stay here,
// run against the synced `@kit/ui`, so the next kit sync shows at once what changed in them;
// what the panel draws in their place is checked at the end of this file and in states.test.tsx.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as Kit from '@kit/ui';
import { CLEAR } from '../../static/panel/src/dev/fixtures';
import * as PanelKit from '../../static/panel/src/kit';
import { fakeBridge } from '../../src/kit/testing';
import { mountPanel, resetPanel } from './helpers';

const bridge = vi.hoisted(() => ({ enable: vi.fn(() => Promise.resolve()) }));
// Keep the shared bridge fake's invoke (it answers from setInvoke); spy on the theme switch.
vi.mock('@forge/bridge', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  view: { theme: { enable: bridge.enable } },
}));

afterEach(() => {
  cleanup();
  resetPanel();
});

/** The kit components the panel uses. */
type Used = 'LoadingState';
/** The kit components the panel used at the rc1 sync and now draws itself. Still in the kit, still checked below. */
const REPLACED = ['AppShell', 'ErrorState', 'LimitsLine', 'SampleLimitReached'] as const;

describe('the panel door to the kit', () => {
  it('re-exports exactly the one real kit component the panel uses', () => {
    const names: Used[] = ['LoadingState'];
    expect(Object.keys(PanelKit).sort()).toEqual(names);
    for (const name of names) expect(PanelKit[name]).toBe(Kit[name]);
  });

  it('leaves the four replaced components in the kit, so they can come back after a kit fix', () => {
    for (const name of REPLACED) expect(typeof Kit[name]).toBe('function');
  });
});

describe('AppShell', () => {
  it('shows the title, passes the accent down, and turns the Atlaskit theme on', async () => {
    render(
      <Kit.AppShell accent="var(--dz-accent)" title="On Notice" actions={<button type="button">Help</button>}>
        <p>content</p>
      </Kit.AppShell>,
    );
    const shell = screen.getByTestId('kit-app-shell');
    expect(within(shell).getByRole('heading', { level: 1, name: 'On Notice' })).toBeInTheDocument();
    expect(shell.style.getPropertyValue('--app-accent')).toBe('var(--dz-accent)');
    expect(within(shell).getByRole('main')).toHaveTextContent('content');
    expect(within(shell).getByRole('button', { name: 'Help' })).toBeInTheDocument();
    await waitFor(() => expect(bridge.enable).toHaveBeenCalledTimes(1));
  });

  it('still renders, and logs, when the theme cannot be turned on', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    bridge.enable.mockRejectedValueOnce(new Error('no bridge here'));
    render(<Kit.AppShell accent="teal" title="On Notice" />);
    expect(screen.getByRole('heading', { name: 'On Notice' })).toBeInTheDocument();
    await waitFor(() => expect(logged).toHaveBeenCalled());
    expect(document.body).not.toHaveTextContent('no bridge here');
  });
});

describe('LoadingState', () => {
  it.each(['list', 'table', 'cards', 'detail'] as const)('draws the %s layout with the rows asked for', (layout) => {
    render(<PanelKit.LoadingState layout={layout} rows={3} />);
    const loading = screen.getByRole('status', { name: 'Loading' });
    expect(loading).toHaveAttribute('aria-busy', 'true');
    expect(loading).toHaveAttribute('data-layout', layout);
    const rows = within(loading).getAllByTestId('kit-skeleton-row');
    expect(rows).toHaveLength(3);
    // Each row holds Atlaskit skeleton bars (the stand-in's `.kit-skeleton-bar` class is gone).
    for (const row of rows) expect(row.childElementCount).toBeGreaterThan(0);
  });

  it('draws no row for a count that is zero or less', () => {
    render(<PanelKit.LoadingState layout="list" rows={-2} />);
    expect(screen.queryAllByTestId('kit-skeleton-row')).toHaveLength(0);
  });
});

describe('ErrorState', () => {
  it('shows plain copy and a way to try again', async () => {
    const onRetry = vi.fn();
    render(<Kit.ErrorState title="On Notice could not load this." onRetry={onRetry} />);
    const error = screen.getByRole('alert');
    expect(error).toHaveTextContent('On Notice could not load this.');
    await userEvent.setup().click(within(error).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    // The click event is not handed to the callback.
    expect(onRetry).toHaveBeenCalledWith();
  });

  it('falls back to its own words when no title is given', () => {
    render(<Kit.ErrorState onRetry={() => undefined} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Try again.');
  });

  it('shows a long one-line title in full (v0.1.0: length alone is no longer refused)', () => {
    const title = `On Notice could not load this request. ${'Please try again in a moment. '.repeat(4).trim()}`;
    render(<Kit.ErrorState title={title} onRetry={() => undefined} />);
    expect(screen.getByRole('alert')).toHaveTextContent(title);
  });

  it.each([
    ['a stack trace', 'TypeError: x is undefined\n    at getPanel (resolver.js:12:3)'],
    ['an empty string', '   '],
  ])('never shows %s passed in by mistake', (_what, title) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<Kit.ErrorState title={title} onRetry={() => undefined} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Try again.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('TypeError');
    expect(logged).toHaveBeenCalled();
  });
});

describe('SampleLimitReached', () => {
  it('says what still works and when the limit resets, in local time and never "UTC"', () => {
    render(<Kit.SampleLimitReached />);
    expect(screen.getByRole('status')).toHaveTextContent("This sample has used today's AI limit. Everything else still works. The limit resets every day.");
    cleanup();
    const resetsAt = '2026-12-01T00:00:00.000Z';
    const local = new Date(resetsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    render(<Kit.SampleLimitReached resetsAt={resetsAt} />);
    expect(screen.getByRole('status')).toHaveTextContent(`The limit resets at ${local}.`);
    expect(screen.getByRole('status')).not.toHaveTextContent('UTC');
  });
});

describe('LimitsLine', () => {
  it('shows today’s AI use as a share of the limit and the local reset time', async () => {
    const resetsAt = '2026-12-01T00:00:00.000Z';
    const local = new Date(resetsAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    fakeBridge.setInvoke(async (key) => (key === 'kit.limits' ? { aiOn: true, usedTokens: 12400, dailyLimit: 400000, resetsAt } : undefined));
    render(<Kit.LimitsLine />);
    // 12,400 of 400,000 is 3.1%, rounded down.
    expect(await screen.findByTestId('kit-limits-line')).toHaveTextContent(`AI used today: 3% of today's limit. Resets at ${local}.`);
  });

  it('says AI is off in plain words when a site admin turned it off', async () => {
    fakeBridge.setInvoke(async () => ({ aiOn: false, usedTokens: 0, dailyLimit: 400000, resetsAt: '2026-12-01T00:00:00.000Z' }));
    render(<Kit.LimitsLine />);
    expect(await screen.findByTestId('kit-limits-line')).toHaveTextContent('AI is turned off for this site.');
  });

  it('gives its place to the limit message once the limit is used up', async () => {
    fakeBridge.setInvoke(async () => ({ aiOn: true, usedTokens: 400000, dailyLimit: 400000, resetsAt: '2026-12-01T00:00:00.000Z' }));
    render(<Kit.LimitsLine />);
    expect(await screen.findByTestId('kit-sample-limit')).toBeInTheDocument();
    expect(screen.queryByTestId('kit-limits-line')).toBeNull();
  });

  it('holds its height while loading, so the line does not push the page when it lands', () => {
    fakeBridge.setInvoke(() => new Promise(() => undefined));
    const { container } = render(<Kit.LimitsLine />);
    expect(screen.queryByTestId('kit-limits-line')).toBeNull();
    expect((container.firstElementChild as HTMLElement).style.minHeight).toBe('16px');
  });

  it.each([
    ['the answer has the wrong shape', { used: 5 }],
    ['there is no answer', null],
  ])('shows nothing, and logs, when %s', async (_what, answer) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fakeBridge.setInvoke(async () => answer);
    const { container } = render(<Kit.LimitsLine />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(logged).toHaveBeenCalled();
  });
});

describe('the panel frame, in place of the kit AppShell', () => {
  it('turns the Atlaskit theme on itself, once', async () => {
    bridge.enable.mockClear();
    mountPanel(CLEAR);
    await screen.findByTestId('dz-clear');
    await waitFor(() => expect(bridge.enable).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('kit-app-shell')).toBeNull();
    expect(screen.getByRole('main')).toContainElement(screen.getByTestId('dz-clear'));
  });

  it('still renders, and logs, when the theme cannot be turned on', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    bridge.enable.mockClear();
    bridge.enable.mockRejectedValueOnce(new Error('no bridge here'));
    mountPanel(CLEAR);
    expect(await screen.findByTestId('dz-clear')).toBeInTheDocument();
    await waitFor(() => expect(logged.mock.calls.some((args) => String(args[0]).includes('could not turn the theme on'))).toBe(true));
    expect(document.body).not.toHaveTextContent('no bridge here');
  });
});

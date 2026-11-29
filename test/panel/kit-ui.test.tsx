// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
// The five kit components the panel uses, as the panel gets them (static/panel/src/kit.ts,
// which re-exports the synced `@kit/ui`). These were stand-ins until the kit rc1 sync; the
// checks are the same, with anchors moved where the real kit differs (docs/STATUS.md,
// "Kit rc1 findings").
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as Kit from '@kit/ui';
import * as PanelKit from '../../static/panel/src/kit';
import { setInvoke } from '../../static/shared/invoke';

const bridge = vi.hoisted(() => ({ enable: vi.fn(() => Promise.resolve()) }));
// Keep the shared bridge fake's invoke (it answers from setInvoke); spy on the theme switch.
vi.mock('@forge/bridge', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  view: { theme: { enable: bridge.enable } },
}));

afterEach(cleanup);

/** The five kit components the panel uses. */
type Used = 'AppShell' | 'LoadingState' | 'ErrorState' | 'SampleLimitReached' | 'LimitsLine';

describe('the panel door to the kit', () => {
  it('re-exports exactly the five real kit components', () => {
    const names: Used[] = ['AppShell', 'ErrorState', 'LimitsLine', 'LoadingState', 'SampleLimitReached'];
    expect(Object.keys(PanelKit).sort()).toEqual(names);
    for (const name of names) expect(PanelKit[name]).toBe(Kit[name]);
  });
});

describe('AppShell', () => {
  it('shows the title, passes the accent down, and turns the Atlaskit theme on', async () => {
    render(
      <PanelKit.AppShell accent="var(--dz-accent)" title="On Notice" actions={<button type="button">Help</button>}>
        <p>content</p>
      </PanelKit.AppShell>,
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
    render(<PanelKit.AppShell accent="teal" title="On Notice" />);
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
    render(<PanelKit.ErrorState title="On Notice could not load this." onRetry={onRetry} />);
    const error = screen.getByRole('alert');
    expect(error).toHaveTextContent('On Notice could not load this.');
    await userEvent.setup().click(within(error).getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    // The click event is not handed to the callback.
    expect(onRetry).toHaveBeenCalledWith();
  });

  it('falls back to its own words when no title is given', () => {
    render(<PanelKit.ErrorState onRetry={() => undefined} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Try again.');
  });

  it.each([
    ['a stack trace', 'TypeError: x is undefined\n    at getPanel (resolver.js:12:3)'],
    ['a very long message', 'x'.repeat(121)],
    ['an empty string', '   '],
  ])('never shows %s passed in by mistake', (_what, title) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<PanelKit.ErrorState title={title} onRetry={() => undefined} />);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong. Try again.');
    expect(screen.getByRole('alert')).not.toHaveTextContent('TypeError');
    expect(logged).toHaveBeenCalled();
  });
});

describe('SampleLimitReached', () => {
  it('says what still works and when the limit resets', () => {
    render(<PanelKit.SampleLimitReached />);
    expect(screen.getByRole('status')).toHaveTextContent("This sample has used today's AI limit. Everything else still works. The limit resets at midnight UTC.");
  });
});

describe('LimitsLine', () => {
  it('shows today’s AI use with thousands separators and when it resets', async () => {
    setInvoke(async (key) => (key === 'kit.limits' ? { aiOn: true, usedTokens: 12400, dailyLimit: 400000 } : undefined));
    render(<PanelKit.LimitsLine />);
    expect(await screen.findByTestId('kit-limits-line')).toHaveTextContent(
      'AI used today: 12,400 of 400,000 sample tokens. Resets at midnight UTC.',
    );
  });

  it('holds its height while loading, so the line does not push the page when it lands', () => {
    setInvoke(() => new Promise(() => undefined));
    const { container } = render(<PanelKit.LimitsLine />);
    expect(screen.queryByTestId('kit-limits-line')).toBeNull();
    expect((container.firstElementChild as HTMLElement).style.minHeight).toBe('16px');
  });

  it.each([
    ['AI is off', { aiOn: false, usedTokens: 0, dailyLimit: 400000 }],
    ['the answer has the wrong shape', { used: 5 }],
    ['there is no answer', null],
  ])('shows nothing when %s', async (_what, answer) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setInvoke(async () => answer);
    const { container } = render(<PanelKit.LimitsLine />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    // A wrong shape is a bug worth a console line. "AI is off" is not.
    expect(logged.mock.calls.length > 0).toBe(answer === null || !('aiOn' in answer));
  });
});

// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { LIMITS_LINE } from '../../src/brand';
import type { PanelApi, PanelView } from '../../src/domain/api';
import { CHECKING_LINE, CLEAR_RESULT, ERROR_LINE, LIMIT_LINE, NOT_CHECKED_LINE } from '../../static/panel/src/components/QuietStates';
import { CHECKING, CLEAR, ERROR, H1, H3, LIMIT, NOT_CHECKED } from '../../static/panel/src/dev/fixtures';
import { mountPanel, resetPanel } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from setInvoke.

afterEach(resetPanel);

const panel = () => screen.getByTestId('dz-panel');
const RAW = 'this text must never reach the screen';
const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => undefined);

describe('the first load', () => {
  it('draws a compact placeholder before the first answer, never an empty frame', async () => {
    mountPanel(CLEAR, { delayMs: 40 });
    expect(panel()).toHaveAttribute('data-state', 'loading');
    expect(screen.getByTestId('dz-loading')).toBeInTheDocument();
    expect(within(screen.getByTestId('dz-loading')).getAllByTestId('kit-skeleton-row')).toHaveLength(1);
    // Nothing from another state is painted while the answer is on its way.
    for (const id of ['dz-clear', 'dz-not-checked', 'dz-case', 'dz-error', 'dz-limit']) expect(screen.queryByTestId(id)).toBeNull();

    await screen.findByTestId('dz-clear');
    expect(screen.queryByTestId('dz-loading')).toBeNull();
    expect(panel()).toHaveAttribute('data-state', 'clear');
  });

  it('draws the case layout for a request that was a case last time', async () => {
    const first = mountPanel(H1);
    await screen.findByTestId('dz-case');
    first.unmount();

    mountPanel(H1, { delayMs: 40 });
    const skeleton = screen.getByTestId('dz-loading-case');
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    expect(within(skeleton).getAllByRole('article').map((c) => c.getAttribute('data-detail'))).toEqual(['patient', 'reporter', 'reaction', 'product']);
    // It is loading a known case, not running a check, so it does not say "Checking".
    expect(skeleton).not.toHaveTextContent(CHECKING_LINE);
    await screen.findByTestId('dz-case');
    expect(screen.queryByTestId('dz-loading-case')).toBeNull();
  });

  it('forgets the case layout once the request is no longer a case', async () => {
    const first = mountPanel(H1, { issueKey: 'SUP-150' });
    await screen.findByTestId('dz-case');
    first.unmount();
    const second = mountPanel(CLEAR, { issueKey: 'SUP-150' });
    await screen.findByTestId('dz-clear');
    second.unmount();

    mountPanel(CLEAR, { issueKey: 'SUP-150', delayMs: 40 });
    expect(screen.getByTestId('dz-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('dz-loading-case')).toBeNull();
    await screen.findByTestId('dz-clear');
  });
});

describe('not checked yet', () => {
  it('says so, and offers one action', async () => {
    mountPanel(NOT_CHECKED);
    const state = await screen.findByTestId('dz-not-checked');
    expect(panel()).toHaveAttribute('data-state', 'not-checked');
    expect(state).toHaveTextContent(NOT_CHECKED_LINE);
    expect(within(state).getAllByRole('button').map((b) => b.textContent)).toEqual(['Check now']);
  });

  it('"Check now" goes to the skeleton in the final layout, then to the result', async () => {
    const { api, user } = mountPanel(NOT_CHECKED, { afterCheck: H1, pollsUntilChecked: 2 });
    await user.click(await screen.findByTestId('dz-check-now'));

    const checking = await screen.findByTestId('dz-checking');
    expect(panel()).toHaveAttribute('data-state', 'checking');
    expect(screen.queryByTestId('dz-not-checked')).toBeNull();
    expect(checking).toHaveTextContent(CHECKING_LINE);

    await screen.findByTestId('dz-case');
    expect(screen.queryByTestId('dz-checking')).toBeNull();
    expect(panel()).toHaveAttribute('data-state', 'case');
    expect(api.calls.filter((c) => c.method === 'checkNow').map((c) => c.payload)).toEqual([{ issueKey: 'SUP-139' }]);
    // The first load, two looks that still said "checking", and the one that had the result.
    expect(api.calls.filter((c) => c.method === 'getPanel')).toHaveLength(4);
  });

  it('says plainly when the check does not start', async () => {
    const logged = quiet();
    const { user } = mountPanel(NOT_CHECKED, { failOn: ['checkNow'] });
    await user.click(await screen.findByTestId('dz-check-now'));
    expect(await screen.findByRole('alert')).toHaveTextContent('The check did not start. Try again.');
    expect(screen.getByTestId('dz-not-checked')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(RAW);
    expect(logged).toHaveBeenCalled();
  });
});

describe('checking', () => {
  it('shows the case layout as a skeleton: the clock block and the four cards in their colors', async () => {
    mountPanel(CHECKING);
    const checking = await screen.findByTestId('dz-checking');
    expect(checking).toHaveAttribute('aria-busy', 'true');
    expect(within(checking).getByText(CHECKING_LINE)).toHaveAttribute('role', 'status');

    // The real frames and labels are there, so nothing moves when the answer lands.
    for (const label of ['Day zero', 'Due if serious', 'Legal clock']) expect(checking).toHaveTextContent(label);
    expect(within(checking).getByRole('heading', { name: 'The four details' })).toBeInTheDocument();
    const cards = within(screen.getByTestId('dz-details-skeleton')).getAllByRole('article');
    expect(cards.map((c) => c.getAttribute('data-detail'))).toEqual(['patient', 'reporter', 'reaction', 'product']);
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(['Patient: checking', 'Reporter: checking', 'Reaction: checking', 'Product: checking']);
    for (const c of cards) {
      expect(c).toHaveAttribute('data-state', 'loading');
      expect(c).toHaveClass('dz-detail');
      expect(within(c).getAllByTestId('kit-skeleton-row')).toHaveLength(2);
    }
    // No answer is on screen yet: no quote, no date, no decision.
    expect(screen.queryByTestId('dz-case')).toBeNull();
    expect(screen.queryByTestId('dz-actions')).toBeNull();
  });

  it('keeps looking until the check finishes, then shows the result', async () => {
    const { api } = mountPanel(CHECKING, { afterCheck: H3 });
    await screen.findByTestId('dz-checking');
    await screen.findByTestId('dz-case');
    expect(screen.getByTestId('dz-urgent')).toBeInTheDocument();
    const looks = api.calls.filter((c) => c.method === 'getPanel').length;
    // The check is over, so the looking stops.
    await new Promise((r) => setTimeout(r, 80));
    expect(api.calls.filter((c) => c.method === 'getPanel')).toHaveLength(looks);
  });
});

describe('clear', () => {
  it('says when it was checked and what was found, in whole words', async () => {
    mountPanel(CLEAR);
    const clear = await screen.findByTestId('dz-clear');
    expect(panel()).toHaveAttribute('data-state', 'clear');
    expect(clear).toHaveTextContent(`On Notice checked this request on Thu, Dec 3, 2026 at 10:15 am. ${CLEAR_RESULT}`);
    expect(clear).toHaveTextContent('A new message is checked when it arrives.');
  });

  it('"Check again" runs a new check', async () => {
    const { api, user } = mountPanel(CLEAR, { afterCheck: CLEAR });
    await user.click(await screen.findByTestId('dz-check-again'));
    await screen.findByTestId('dz-checking');
    await screen.findByTestId('dz-clear');
    expect(api.calls.filter((c) => c.method === 'checkNow')).toHaveLength(1);
  });
});

describe('the daily limit', () => {
  it('says the request is saved and when it will be checked, with the kit notice', async () => {
    mountPanel(LIMIT);
    const limit = await screen.findByTestId('dz-limit');
    expect(panel()).toHaveAttribute('data-state', 'limit');
    expect(limit).toHaveTextContent(LIMIT_LINE);
    expect(within(limit).getByTestId('kit-sample-limit')).toHaveTextContent("This sample has used today's AI limit.");
    // A check cannot run now, so no button offers one.
    expect(within(limit).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('errors', () => {
  it('shows the themed error for the error state, with a way to try again', async () => {
    const { api, user } = mountPanel(ERROR);
    const error = await screen.findByTestId('dz-error');
    expect(panel()).toHaveAttribute('data-state', 'error');
    expect(within(error).getByRole('alert')).toHaveTextContent(ERROR_LINE);
    await user.click(within(error).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(api.calls.filter((c) => c.method === 'getPanel')).toHaveLength(2));
  });

  it('shows the same themed error when the load itself fails, and recovers on "Try again"', async () => {
    const logged = quiet();
    const failOn: (keyof PanelApi)[] = ['getPanel'];
    const { user } = mountPanel(CLEAR, { failOn });
    const error = await screen.findByTestId('dz-error');
    expect(error).toHaveTextContent(ERROR_LINE);
    // The raw error went to the console, and only there.
    expect(document.body).not.toHaveTextContent(RAW);
    expect(document.body).not.toHaveTextContent(/Error:|undefined|\[object/);
    expect(logged.mock.calls.some((args) => String(args[0]).includes('getPanel failed'))).toBe(true);

    failOn.length = 0;
    await user.click(within(error).getByRole('button', { name: 'Try again' }));
    await screen.findByTestId('dz-clear');
    expect(screen.queryByTestId('dz-error')).toBeNull();
  });

  it('never shows a blank panel for a case that arrived without its details', async () => {
    const broken: PanelView = { ...H1 };
    delete broken.body;
    mountPanel(broken);
    expect(await screen.findByTestId('dz-error')).toHaveTextContent(ERROR_LINE);
    expect(panel()).toHaveAttribute('data-state', 'error');
  });

  it('shows the themed error when it is opened outside a request', async () => {
    const logged = quiet();
    const { api } = mountPanel(CLEAR, { issueKey: null });
    expect(await screen.findByTestId('dz-error')).toHaveTextContent(ERROR_LINE);
    expect(api.calls).toHaveLength(0);
    expect(logged).toHaveBeenCalled();
  });
});

describe('the limits line', () => {
  const everyState: [string, PanelView][] = [
    ['not-checked', NOT_CHECKED],
    ['checking', CHECKING],
    ['clear', CLEAR],
    ['case', H1],
    ['limit', LIMIT],
    ['error', ERROR],
  ];

  it.each(everyState)('is on the %s state, word for word', async (state, view) => {
    mountPanel(view);
    await waitFor(() => expect(panel()).toHaveAttribute('data-state', state));
    expect(LIMITS_LINE).toBe('Triage aid, not a validated system of record. Sample data is made up. A person confirms every case. On Notice never files a report.');
    expect(screen.getByTestId('dz-limits-line')).toHaveTextContent(LIMITS_LINE);
    expect(await screen.findByTestId('kit-limits-line')).toHaveTextContent('AI used today: 12,400 of 400,000 sample tokens');
  });

  it('is there while the panel is still loading', () => {
    mountPanel(CLEAR, { delayMs: 40 });
    expect(panel()).toHaveAttribute('data-state', 'loading');
    expect(screen.getByTestId('dz-limits-line')).toHaveTextContent(LIMITS_LINE);
  });

  it('leaves out the AI usage line when AI is off or the lookup fails, and keeps the limits line', async () => {
    mountPanel(CLEAR, { limits: () => ({ aiOn: false, usedTokens: 0, dailyLimit: 400_000 }) });
    await screen.findByTestId('dz-clear');
    await waitFor(() => expect(screen.getByTestId('dz-footer').children).toHaveLength(1));
    expect(screen.queryByTestId('kit-limits-line')).toBeNull();
    expect(screen.getByTestId('dz-limits-line')).toHaveTextContent(LIMITS_LINE);
    resetPanel();

    const logged = quiet();
    mountPanel(CLEAR, {
      limits: () => {
        throw new Error(RAW);
      },
    });
    await screen.findByTestId('dz-clear');
    await waitFor(() => expect(logged).toHaveBeenCalled());
    expect(screen.queryByTestId('kit-limits-line')).toBeNull();
    expect(document.body).not.toHaveTextContent(RAW);
    expect(screen.getByTestId('dz-limits-line')).toHaveTextContent(LIMITS_LINE);
  });
});

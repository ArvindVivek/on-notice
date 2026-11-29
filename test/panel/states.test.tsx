// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { DAY_ZERO_LINE, LIMITS_LINE } from '../../src/brand';
import type { PanelApi, PanelView } from '../../src/domain/api';
import { FOUR_DETAILS_HELP } from '../../static/panel/src/components/CasePanel';
import { ASK_HINT } from '../../static/panel/src/components/FollowUp';
import { AI_OFF_LINE, CHECKING_LINE, CLEAR_RESULT, ERROR_LINE, LIMIT_LINE, NOT_CHECKED_LINE } from '../../static/panel/src/components/QuietStates';
import { SERIOUS_HINT } from '../../static/panel/src/components/Seriousness';
import { FAKE_LIMITS } from '../../static/panel/src/dev/fakeApi';
import { CHECKING, CLEAR, ERROR, H1, H3, LIMIT, NOT_CHECKED } from '../../static/panel/src/dev/fixtures';
import { mountPanel, readPanelCss, resetPanel } from './helpers';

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

  it('draws every section of a case, not only the clock and the cards, so nothing appears from nowhere', async () => {
    const real = mountPanel(H1);
    const sections = within(await screen.findByTestId('dz-case')).getAllByRole('heading', { level: 2 }).map((h) => h.textContent);
    expect(sections).toEqual(['The four details', 'Is it serious?', 'Ask the customer']);
    real.unmount();

    mountPanel(CHECKING);
    const checking = await screen.findByTestId('dz-checking');
    // The same headings in the same order, each with the one-line hint it has on a real case.
    expect(within(checking).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(sections);
    for (const hint of [FOUR_DETAILS_HELP, SERIOUS_HINT, ASK_HINT, DAY_ZERO_LINE]) expect(checking).toHaveTextContent(hint);
    expect(within(screen.getByTestId('dz-seriousness-skeleton')).queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByTestId('dz-seriousness-skeleton').children.length).toBeGreaterThan(0);
    expect(screen.getByTestId('dz-actions-skeleton').children).toHaveLength(3);
    // Placeholders only: nothing in the skeleton can be ticked or pressed.
    expect(within(checking).queryAllByRole('button')).toHaveLength(0);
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
  it('says once that the limit is reached, that the request is saved, and when it will be checked', async () => {
    mountPanel(LIMIT, { limits: () => ({ ...FAKE_LIMITS, usedTokens: FAKE_LIMITS.dailyLimit }) });
    const limit = await screen.findByTestId('dz-limit');
    expect(panel()).toHaveAttribute('data-state', 'limit');
    expect(LIMIT_LINE).toBe(
      "On Notice has used today's checking limit. This request is saved. On Notice will check it by itself after the limit resets, oldest requests first.",
    );
    // One message and nothing else. The kit's notice used to sit under it and say the same thing again.
    expect(limit.textContent).toBe(LIMIT_LINE);
    expect(within(limit).getByRole('status')).toHaveTextContent(LIMIT_LINE);
    expect(screen.queryByTestId('kit-sample-limit')).toBeNull();
    expect(document.body).not.toHaveTextContent('This sample');
    // A check cannot run now, so no button offers one.
    expect(within(limit).queryAllByRole('button')).toHaveLength(0);
    // When it resets is in the footer, on the viewer's clock.
    expect(await screen.findByTestId('dz-usage-line')).toHaveTextContent("AI used today: 100% of today's limit. Resets at 7:00 pm.");
  });

  it('says AI is off, not that the limit is used, when the request waits for Use AI', async () => {
    mountPanel({ ...LIMIT, limitReason: 'ai-off' }, { limits: () => ({ ...FAKE_LIMITS, aiOn: false }) });
    const limit = await screen.findByTestId('dz-limit');
    expect(AI_OFF_LINE).toBe(
      'AI is turned off for On Notice. This request is saved. On Notice will check it by itself once an admin turns Use AI back on in Settings, oldest requests first.',
    );
    expect(limit.textContent).toBe(AI_OFF_LINE);
    expect(limit).not.toHaveTextContent('limit');
  });
});

describe('errors', () => {
  it('shows the themed error for the error state, with a way to try again', async () => {
    const { api, user } = mountPanel(ERROR);
    const error = await screen.findByTestId('dz-error');
    expect(panel()).toHaveAttribute('data-state', 'error');
    expect(ERROR_LINE).toBe('On Notice could not check this request just now. It will try again in a few minutes. Nothing was lost.');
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

describe('the quiet states', () => {
  const quietStates: [string, PanelView][] = [
    ['dz-not-checked', NOT_CHECKED],
    ['dz-clear', CLEAR],
    ['dz-limit', LIMIT],
    ['dz-error', ERROR],
  ];

  it.each(quietStates)('%s uses the one shared layout, which starts at the left', async (id, view) => {
    mountPanel(view);
    const state = await screen.findByTestId(id);
    // The error used to be the kit's centered column, so the panel jumped sideways on a failure.
    expect(state).toHaveClass('dz-quiet');
    expect(state.querySelector(':scope > .dz-quiet-badge')).not.toBeNull();
    expect(state.querySelector(':scope > .dz-quiet-body')).not.toBeNull();
    expect(readPanelCss()).toMatch(/\.dz-quiet-body \{[^}]*align-items: flex-start;/);
  });
});

describe('the frame', () => {
  it('names the app in one small row, because Jira already titles the panel', async () => {
    mountPanel(H1);
    await screen.findByTestId('dz-case');
    const name = screen.getByRole('heading', { level: 1, name: 'On Notice' });
    expect(name).toHaveClass('dz-brand-name');
    // Small type, not the kit shell's 24px page title under an accent bar.
    expect(readPanelCss()).toMatch(/\.dz-brand-name \{[^}]*font: var\(--dz-font-small\);/);
    expect(screen.queryByTestId('kit-app-shell')).toBeNull();
    // The name comes first, then the content, then the footer.
    expect(Array.from(panel().children).map((c) => c.tagName)).toEqual(['STYLE', 'HEADER', 'MAIN', 'FOOTER']);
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
    // 12,400 of 400,000 is 3.1%. The line says it as a share and a local time, with no "tokens" and no "UTC".
    expect(await screen.findByTestId('dz-usage-line')).toHaveTextContent("AI used today: 3% of today's limit. Resets at 7:00 pm.");
    expect(screen.getByTestId('dz-footer')).not.toHaveTextContent(/token|UTC/i);
    expect(screen.queryByTestId('kit-limits-line')).toBeNull();
  });

  it('is there while the panel is still loading', () => {
    mountPanel(CLEAR, { delayMs: 40 });
    expect(panel()).toHaveAttribute('data-state', 'loading');
    expect(screen.getByTestId('dz-limits-line')).toHaveTextContent(LIMITS_LINE);
  });

  it('says AI is off in the usage line (the kit v0.1.0 words), leaves it out when the lookup fails, and keeps the limits line', async () => {
    mountPanel(CLEAR, { limits: () => ({ aiOn: false, usedTokens: 0, dailyLimit: 400_000 }) });
    await screen.findByTestId('dz-clear');
    expect(await screen.findByTestId('dz-usage-line')).toHaveTextContent(/^AI is turned off for this site\.$/);
    expect(screen.getByTestId('dz-footer').children).toHaveLength(2);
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
    await waitFor(() => expect(screen.getByTestId('dz-footer').children).toHaveLength(1));
    expect(screen.queryByTestId('dz-usage-line')).toBeNull();
    expect(document.body).not.toHaveTextContent(RAW);
    expect(screen.getByTestId('dz-limits-line')).toHaveTextContent(LIMITS_LINE);
  });
});

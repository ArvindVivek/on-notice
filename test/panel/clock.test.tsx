// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { DAY_ZERO_LINE } from '../../src/brand';
import type { PanelView } from '../../src/domain/api';
import { DEMO_LINE, POSSIBLE_HELP, URGENT_ASKED_LINE, URGENT_LINE } from '../../static/panel/src/components/ClockBlock';
import { EU, H1, H1_CONFIRMED, H2, H2_CLOSED, H3, H3_ASKED, H3_MISSING, LATE } from '../../static/panel/src/dev/fixtures';
import { bodyOf, mountPanel, readPanelCss, resetPanel, withBody } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from fakeBridge.setInvoke.

afterEach(resetPanel);

async function clockOf(view: PanelView) {
  const mounted = mountPanel(view);
  await screen.findByTestId('dz-case');
  return { ...mounted, clock: screen.getByTestId('dz-clock') };
}

describe('the status and the clock', () => {
  it('writes out day zero, the due date and the time left for H1', async () => {
    const { clock } = await clockOf(H1);
    expect(screen.getByTestId('dz-status')).toHaveTextContent('Possible case');
    expect(clock).toHaveTextContent(POSSIBLE_HELP);
    expect(clock).toHaveTextContent('Thu, Dec 3, 2026');
    expect(clock).toHaveTextContent('Message 2 of 2, 10:14 am');
    expect(clock).toHaveTextContent('Due if serious');
    expect(clock).toHaveTextContent('Thu, Dec 24, 2026');
    expect(clock).toHaveTextContent('15 business days after day zero');
    expect(screen.getByTestId('dz-days-left')).toHaveTextContent('5 business days left');
    expect(screen.getByTestId('dz-days-left')).toHaveAttribute('data-tone', 'accent');
    expect(clock).toHaveTextContent('10 of 15 business days used');
    // The meter is a picture of the count next to it, so a screen reader skips it.
    expect(clock.querySelector('.dz-meter')).toHaveAttribute('aria-hidden', 'true');
  });

  it('explains "day zero" in plain words, in view, whether or not the clock has started', async () => {
    expect(DAY_ZERO_LINE).toBe('Day zero is the day your company received the report. The legal clock starts then, even if nobody had read it yet.');
    for (const view of [H1, H3, LATE]) {
      const { clock } = await clockOf(view);
      // Text on the panel, not a tooltip behind a hover.
      expect(within(clock).getByTestId('dz-day-zero-note')).toHaveTextContent(DAY_ZERO_LINE);
      expect(within(clock).queryByRole('button', { name: 'What day zero means' })).toBeNull();
      resetPanel();
    }
  });

  it('never calls a request a case on its own: every open status reads "Possible case"', async () => {
    for (const status of ['possible', 'needs-details', 'valid'] as const) {
      const row = H1.caseRow;
      if (!row) throw new Error('H1 has no row');
      mountPanel({ ...H1, caseRow: { ...row, status } });
      await screen.findByTestId('dz-case');
      expect(screen.getByTestId('dz-status')).toHaveTextContent('Possible case');
      expect(screen.getByTestId('dz-status')).toHaveAttribute('data-tone', 'accent');
      resetPanel();
    }
  });

  it('turns red and says how far past due a late case is', async () => {
    const { clock } = await clockOf(LATE);
    expect(screen.getByTestId('dz-days-left')).toHaveTextContent('Past due by 2 business days');
    expect(screen.getByTestId('dz-days-left')).toHaveAttribute('data-tone', 'danger');
    expect(clock).toHaveTextContent('All 15 business days used');
    expect(clock).toHaveTextContent('Tue, Dec 15, 2026');
    // This is the longest value on the clock. It gets the smaller size and the wider third
    // column, which keeps it on one line from a 700px panel up (measured in the harness).
    expect(screen.getByTestId('dz-days-left')).toHaveClass('dz-stat-count');
    expect(readPanelCss()).toMatch(/\.dz-stats \{[^}]*grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) minmax\(0, 1\.17fr\);/);
    expect(readPanelCss()).toMatch(/\.dz-stat-count \{[^}]*font: var\(--dz-font-h-small\);/);
  });

  it('shows both EU dates until a person decides, in calendar days', async () => {
    const { clock } = await clockOf(EU);
    expect(clock).toHaveTextContent('Fri, Dec 18, 2026');
    expect(clock).toHaveTextContent('If not serious: Wed, Mar 3, 2027');
    expect(screen.getByTestId('dz-days-left')).toHaveTextContent('Due tomorrow');
    expect(clock).toHaveTextContent('14 of 15 days used');
    expect(clock).not.toHaveTextContent('business');
  });

  it('says the clock has not started when a detail is still open, and names it', async () => {
    const { clock } = await clockOf(H3);
    expect(clock).toHaveTextContent('Not set yet');
    expect(clock).toHaveTextContent('Still open: reaction.');
    expect(clock).toHaveTextContent('Not started');
    expect(clock).toHaveTextContent('It starts when the last of the four details arrives.');
    expect(clock).not.toHaveTextContent('Due if serious');
    expect(screen.queryByTestId('dz-days-left')).toBeNull();
  });

  it('says who confirmed or closed a case, and when', async () => {
    const confirmed = await clockOf(H1_CONFIRMED);
    expect(screen.getByTestId('dz-status')).toHaveTextContent('Confirmed by a person');
    expect(screen.getByTestId('dz-status')).toHaveAttribute('data-tone', 'success');
    expect(confirmed.clock).toHaveTextContent('Confirmed by you on Thu, Dec 17, 2026, 11:24 am.');
    resetPanel();

    const closed = await clockOf(H2_CLOSED);
    expect(screen.getByTestId('dz-status')).toHaveTextContent('Closed as not a case');
    expect(screen.getByTestId('dz-status')).toHaveAttribute('data-tone', 'neutral');
    await waitFor(() => expect(closed.clock).toHaveTextContent('Closed by Sam Okafor on Thu, Dec 10, 2026, 10:02 am. Reason: Duplicate of another request (SUP-118).'));
    expect(closed.clock).toHaveTextContent('Stopped');
    expect(closed.clock).toHaveTextContent('Closed as not a case.');
  });

  it('holds the place of a name while it loads, and falls back to plain words if it cannot be found', async () => {
    const body = bodyOf(H2_CLOSED);
    if (!body.notACase) throw new Error('H2_CLOSED has no reason');
    const { clock } = await clockOf(withBody(H2_CLOSED, { notACase: { ...body.notACase, by: 'acct-nobody-knows' } }));
    await waitFor(() => expect(clock).toHaveTextContent('Closed by a teammate on Thu, Dec 10, 2026, 10:02 am.'));
    expect(within(clock).queryByRole('img', { name: 'Loading a name' })).toBeNull();
    // The account id is for the record, never for the screen.
    expect(document.body).not.toHaveTextContent('acct-');
  });
});

describe('the demo-timeline badge', () => {
  it('is on sample requests whose dates were shifted, in the fixed words', async () => {
    await clockOf(H2);
    const badge = screen.getByTestId('dz-demo-timeline');
    expect(badge).toHaveTextContent(`Demo timeline: ${DEMO_LINE}`);
    expect(within(badge).getByText('Demo timeline:').tagName).toBe('STRONG');
    expect(badge.closest('[data-testid="dz-clock"]')).not.toBeNull();
  });

  it('is never on a request with real dates', async () => {
    await clockOf(H1);
    expect(screen.queryByTestId('dz-demo-timeline')).toBeNull();
    expect(document.body).not.toHaveTextContent('Demo timeline');
  });
});

describe('the urgent line for a reported death', () => {
  it('says to ask for details now when nobody has asked', async () => {
    await clockOf(H3);
    expect(screen.getByTestId('dz-urgent')).toHaveTextContent(URGENT_LINE);
    expect(URGENT_LINE).toBe('Treat as urgent: a death was reported. Ask for details now.');
  });

  it('says the customer has been asked once a follow-up is logged, and stays urgent', async () => {
    await clockOf(H3_ASKED);
    expect(screen.getByTestId('dz-urgent')).toHaveTextContent(URGENT_ASKED_LINE);
    expect(screen.getByTestId('dz-urgent')).not.toHaveTextContent('Ask for details now');
    resetPanel();

    await clockOf(H3_MISSING);
    expect(screen.getByTestId('dz-urgent')).toHaveTextContent(URGENT_ASKED_LINE);
  });

  it('is not shown without a death, once day zero is set, or on a finished case', async () => {
    const row = H3.caseRow;
    if (!row) throw new Error('H3 has no row');
    const others: PanelView[] = [
      H1,
      H2,
      withBody(H3, { seriousness: { suggested: [], decided: null } }),
      withBody(H3, { flags: { hearsay: false, outcomeOnly: false } }),
      { ...H3, caseRow: { ...row, status: 'not-a-case' }, body: { ...bodyOf(H3), notACase: { reason: 'test-or-spam', by: 'acct-712020-you', at: '2026-12-10T15:02:00.000Z' } } },
    ];
    for (const view of others) {
      await clockOf(view);
      expect(screen.queryByTestId('dz-urgent')).toBeNull();
      resetPanel();
    }
  });
});

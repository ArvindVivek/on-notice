// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DAY_ZERO_LINE } from '../../src/brand';
import type { CaseRow } from '../../src/domain/api';
import Cases, { DueSummary, NOT_ON_LIST, daysInReviewText, daysLeftText, dueSoonest, dueText, longDate, sortByDue } from '../../static/home/src/pages/Cases';
import { NavContext } from '../../static/home/src/nav';
import { fakeBridge } from '../../src/kit/testing';

function row(over: Partial<CaseRow> = {}): CaseRow {
  return {
    issueKey: 'SUP-1',
    summary: 'Rash after taking the gummies',
    product: 'Calm Gummies',
    status: 'possible',
    dayZero: '2026-12-03',
    due: '2026-12-24',
    dueIfSerious: '2026-12-24',
    daysLeft: { n: 5, unit: 'business', pastDue: false },
    daysInReview: 3,
    demoTimeline: false,
    ...over,
  };
}

afterEach(() => {
  cleanup();
  fakeBridge.setInvoke(async () => {
    throw new Error('invoke not mocked');
  });
});

describe('Cases computed text', () => {
  it('writes days left in the mode unit', () => {
    expect(daysLeftText(row())).toBe('5 business days left');
    expect(daysLeftText(row({ daysLeft: { n: 1, unit: 'business', pastDue: false } }))).toBe('1 business day left');
    expect(daysLeftText(row({ daysLeft: { n: 12, unit: 'calendar', pastDue: false } }))).toBe('12 days left');
    expect(daysLeftText(row({ daysLeft: { n: 1, unit: 'calendar', pastDue: false } }))).toBe('Due tomorrow');
    expect(daysLeftText(row({ daysLeft: { n: 0, unit: 'business', pastDue: false } }))).toBe('Due today');
    expect(daysLeftText(row({ daysLeft: { n: 2, unit: 'business', pastDue: true } }))).toBe('Past due by 2 business days');
    expect(daysLeftText(row({ daysLeft: { n: 1, unit: 'calendar', pastDue: true } }))).toBe('Past due by 1 day');
  });

  it('says what is known when there is no clock yet', () => {
    expect(daysLeftText(row({ daysLeft: null, due: null, dueIfSerious: '2026-12-24' }))).toBe('Due Thu, Dec 24, 2026 if serious');
    expect(daysLeftText(row({ daysLeft: null, due: null, dueIfSerious: null }))).toBe('No deadline yet');
    expect(daysLeftText(row({ status: 'not-a-case', daysLeft: null }))).toBe('Closed, no deadline');
  });

  it('writes days in review, and stops counting once a person decided', () => {
    expect(daysInReviewText(row({ daysInReview: 3 }))).toBe('In review 3 days');
    expect(daysInReviewText(row({ daysInReview: 1 }))).toBe('In review 1 day');
    expect(daysInReviewText(row({ daysInReview: 0 }))).toBe('In review since today');
    expect(daysInReviewText(row({ status: 'confirmed' }))).toBe('Decided by a person');
  });

  it('writes dates out and keeps an unreadable value as is', () => {
    expect(longDate('2026-12-03')).toBe('Thu, Dec 3, 2026');
    expect(longDate('2026-12-03T14:05:00.000Z')).toBe('Thu, Dec 3, 2026');
    expect(longDate(null)).toBe('Not set');
    expect(longDate('soon')).toBe('soon');
  });

  it('sorts by due date with undated rows last', () => {
    const rows = [
      row({ issueKey: 'SUP-3', due: null, daysLeft: null }),
      row({ issueKey: 'SUP-2', due: '2026-12-30' }),
      row({ issueKey: 'SUP-1', due: '2026-12-01' }),
    ];
    expect(sortByDue(rows).map((r) => r.issueKey)).toEqual(['SUP-1', 'SUP-2', 'SUP-3']);
  });

  it('sorts and shows an undecided row by its "if serious" date', () => {
    const undecided = row({ issueKey: 'SUP-4', due: null, dueIfSerious: '2026-12-15', daysLeft: { n: 2, unit: 'business', pastDue: true } });
    const rows = [row({ issueKey: 'SUP-2', due: '2026-12-30' }), undecided];
    expect(sortByDue(rows).map((r) => r.issueKey)).toEqual(['SUP-4', 'SUP-2']);
    expect(dueText(undecided)).toBe('Tue, Dec 15, 2026 if serious');
    expect(daysLeftText(undecided)).toBe('Past due by 2 business days');
    expect(dueText(row())).toBe('Thu, Dec 24, 2026');
  });

  it('picks the request that is due soonest, among those with a clock running', () => {
    const late = row({ issueKey: 'SUP-7', due: '2026-12-01', daysLeft: { n: 2, unit: 'business', pastDue: true } });
    const rows = [
      row({ issueKey: 'SUP-5', due: '2026-12-30' }),
      late,
      row({ issueKey: 'SUP-6', due: null, dueIfSerious: null, daysLeft: null }),
      // Closed with an old date: a closed request has no deadline to race.
      row({ issueKey: 'SUP-8', status: 'not-a-case', due: '2026-11-01' }),
    ];
    expect(dueSoonest(rows)?.issueKey).toBe('SUP-7');
    expect(dueSoonest([row({ due: null, dueIfSerious: null, daysLeft: null })])).toBeNull();
    expect(dueSoonest([])).toBeNull();
  });
});

describe('What is due soonest', () => {
  it('leads with the first deadline, then counts the late and the open requests', () => {
    render(
      <DueSummary
        rows={[
          row({ issueKey: 'SUP-2', summary: 'Second', due: '2026-12-30', status: 'needs-details' }),
          row({ issueKey: 'SUP-1', summary: 'First', due: '2026-12-01', daysLeft: { n: 2, unit: 'business', pastDue: true } }),
        ]}
      />,
    );
    const summary = screen.getByRole('region', { name: 'What is due soonest' });
    expect(within(summary).getByTestId('dz-due-soonest')).toHaveTextContent('Past due by 2 business days');
    expect(within(summary).getByTestId('dz-due-soonest')).toHaveAttribute('data-tone', 'danger');
    expect(within(summary).getByRole('link', { name: 'Open SUP-1' })).toHaveAttribute('href', '/browse/SUP-1');
    expect(summary).toHaveTextContent('SUP-1 First. Due Tue, Dec 1, 2026.');
    expect(within(summary).getByText('1 request')).toBeInTheDocument();
    expect(within(summary).getByText('Start with these.')).toBeInTheDocument();
    expect(within(summary).getByText('2 requests')).toBeInTheDocument();
    expect(within(summary).getByText('1 is missing details.')).toBeInTheDocument();
  });

  it('stays calm when nothing is late', () => {
    render(<DueSummary rows={[row()]} />);
    expect(screen.getByTestId('dz-due-soonest')).toHaveTextContent('5 business days left');
    expect(screen.getByTestId('dz-due-soonest')).toHaveAttribute('data-tone', 'accent');
    expect(screen.getByText('None')).toBeInTheDocument();
    expect(screen.getByText('No open request is late.')).toBeInTheDocument();
    expect(screen.getByText('1 request')).toBeInTheDocument();
    expect(screen.getByText('Each one waits for a person to decide.')).toBeInTheDocument();
  });

  it('says so when no request has a deadline yet', () => {
    render(<DueSummary rows={[row({ due: null, dueIfSerious: null, daysLeft: null })]} />);
    expect(screen.getByTestId('dz-due-soonest')).toHaveTextContent('No deadline yet');
    expect(screen.getByText('None of these requests has a due date yet.')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('Cases page', () => {
  it('shows the loading skeleton in the table layout until the cases arrive', async () => {
    let release: (rows: CaseRow[]) => void = () => undefined;
    fakeBridge.setInvoke(() => new Promise((resolve) => (release = resolve as typeof release)));
    render(<Cases />);
    expect(document.querySelector('[data-layout="table"]')).not.toBeNull();
    expect(screen.queryByTestId('dz-cases-table')).toBeNull();
    release([row()]);
    expect(await screen.findByTestId('dz-cases-table')).toBeInTheDocument();
    expect(document.querySelector('[data-layout="table"]')).toBeNull();
  });

  it('holds every part of the Open list in its skeleton: the three numbers above the table, then the table', async () => {
    // The parts whose place static/home/scripts/skeletons.mjs measures on the built page.
    const parts = ['.dz-page-head > *', '.dz-summary', '.dz-stat', '.dz-stat > *', '.dz-table-wrap'];
    const count = () => Object.fromEntries(parts.map((p) => [p, document.querySelectorAll(p).length]));
    let release: (rows: CaseRow[]) => void = () => undefined;
    fakeBridge.setInvoke(() => new Promise((resolve) => (release = resolve as typeof release)));
    render(<Cases />);
    const skeleton = document.querySelector('[data-layout="table"]') as HTMLElement;
    const whileLoading = count();
    expect(whileLoading['.dz-stat']).toBe(3);
    // Its words are there for their size only: nothing to read or to find.
    expect(skeleton.textContent).toBe('');
    release([row()]);
    await screen.findByTestId('dz-cases-table');
    expect(count()).toEqual(whileLoading);
  });

  it('lists the cases past due first, with computed text, the demo badge and an issue link', async () => {
    const invokeMock = vi.fn(async () => [
      row({ issueKey: 'SUP-2', summary: 'Second', due: '2026-12-30', demoTimeline: true }),
      row({
        issueKey: 'SUP-1',
        summary: 'First',
        due: '2026-12-01',
        daysLeft: { n: 2, unit: 'business', pastDue: true },
        daysInReview: 7,
      }),
    ]);
    fakeBridge.setInvoke(invokeMock);
    render(<Cases />);
    const table = await screen.findByTestId('dz-cases-table');
    expect(invokeMock).toHaveBeenCalledWith('listCases', { filter: 'open' });

    const bodyRows = within(table).getAllByRole('row').slice(1);
    expect(bodyRows[0]).toHaveTextContent('SUP-1');
    expect(bodyRows[0]).toHaveTextContent('Past due by 2 business days');
    expect(bodyRows[0]).toHaveTextContent('In review 7 days');
    expect(bodyRows[0]).toHaveTextContent('Thu, Dec 3, 2026');
    // Six columns fit the 1280 px Jira page; the days in review sit under the status instead.
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Request', 'Product', 'Status', 'Day zero', 'Due', 'Days left']);
    expect(within(bodyRows[0]!).getAllByRole('cell')[2]).toHaveTextContent('In review 7 days');
    expect(bodyRows[0]).not.toHaveTextContent('Demo timeline');
    expect(bodyRows[1]).toHaveTextContent('SUP-2');
    expect(bodyRows[1]).toHaveTextContent('5 business days left');
    expect(bodyRows[1]).toHaveTextContent('Demo timeline');
    expect(screen.getByRole('link', { name: 'SUP-1' })).toHaveAttribute('href', '/browse/SUP-1');
    // The "Day zero" column is explained in view, in plain words, with the table.
    expect(within(table).getByRole('columnheader', { name: 'Day zero' })).toBeInTheDocument();
    expect(within(table).getByTestId('dz-day-zero-note')).toHaveTextContent(DAY_ZERO_LINE);
  });

  it('shows a product name, the customer words marked when they match no product, or that none was found', async () => {
    fakeBridge.setInvoke(async () => [
      row({ issueKey: 'SUP-1', product: 'Restwell Sleep Gummies', productMatched: true }),
      row({ issueKey: 'SUP-2', product: 'the face cream', productMatched: false }),
      row({ issueKey: 'SUP-3', product: null }),
      // No product list in Settings: the words are all there is, and nothing is marked.
      row({ issueKey: 'SUP-4', product: 'the gummies' }),
    ]);
    render(<Cases />);
    const table = await screen.findByTestId('dz-cases-table');
    const cell = (key: string) => within(within(table).getByRole('link', { name: key }).closest('tr') as HTMLElement).getAllByRole('cell')[1] as HTMLElement;
    expect(cell('SUP-1').textContent).toBe('Restwell Sleep Gummies');
    expect(cell('SUP-2')).toHaveTextContent('“the face cream”');
    expect(within(cell('SUP-2')).getByText(NOT_ON_LIST)).toBeInTheDocument();
    expect(cell('SUP-3').textContent).toBe('Not found yet');
    expect(cell('SUP-4').textContent).toBe('the gummies');
    expect(within(table).getAllByText(NOT_ON_LIST)).toHaveLength(1);
  });

  it('asks for the picked filter', async () => {
    const invokeMock = vi.fn(async () => [row()]);
    fakeBridge.setInvoke(invokeMock);
    const user = userEvent.setup();
    render(<Cases />);
    await screen.findByTestId('dz-cases-table');
    await user.click(screen.getByRole('button', { name: 'Closed as not a case' }));
    await waitFor(() => expect(invokeMock).toHaveBeenLastCalledWith('listCases', { filter: 'not-a-case' }));
    await user.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(invokeMock).toHaveBeenLastCalledWith('listCases', { filter: 'all' }));
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Open' })).toHaveAttribute('aria-pressed', 'false');
  });

  it('shows the themed empty state', async () => {
    fakeBridge.setInvoke(async () => []);
    render(<Cases />);
    expect(await screen.findByText('No possible cases yet')).toBeInTheDocument();
    expect(
      screen.getByText('On Notice checks new requests as they arrive. To look back over older requests, open Sweep.'),
    ).toBeInTheDocument();
    // Outside the home page there is no tab to open, so no button is offered.
    expect(screen.queryByRole('button', { name: 'Open Sweep' })).toBeNull();
  });

  it('offers the Sweep tab from the empty Open list', async () => {
    fakeBridge.setInvoke(async () => []);
    const openTab = vi.fn();
    const user = userEvent.setup();
    render(
      <NavContext.Provider value={openTab}>
        <Cases />
      </NavContext.Provider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Open Sweep' }));
    expect(openTab).toHaveBeenCalledWith('sweep');
    // A list of closed requests is not a reason to run a sweep.
    await user.click(screen.getByRole('button', { name: 'Confirmed' }));
    expect(await screen.findByText('No confirmed cases yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open Sweep' })).toBeNull();
  });

  it('shows what is due soonest above the Open list only', async () => {
    fakeBridge.setInvoke(async () => [row()]);
    const user = userEvent.setup();
    render(<Cases />);
    await screen.findByTestId('dz-cases-table');
    expect(screen.getByTestId('dz-due-summary')).toBeInTheDocument();
    // Its link is named "Open SUP-1", so the table's "SUP-1" link stays the only one by that name.
    expect(screen.getByRole('link', { name: 'SUP-1' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'All' }));
    await waitFor(() => expect(screen.queryByTestId('dz-due-summary')).toBeNull());
    expect(await screen.findByTestId('dz-cases-table')).toBeInTheDocument();
  });

  it('shows a themed error, logs the raw one, and retries', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    fakeBridge.setInvoke(async () => {
      if (fail) throw new Error('boom: raw resolver text');
      return [row()];
    });
    const user = userEvent.setup();
    render(<Cases />);
    expect(await screen.findByRole('alert')).toHaveTextContent('On Notice could not load the cases.');
    expect(screen.queryByText(/raw resolver text/)).toBeNull();
    expect(consoleError).toHaveBeenCalled();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('dz-cases-table')).toBeInTheDocument();
  });
});

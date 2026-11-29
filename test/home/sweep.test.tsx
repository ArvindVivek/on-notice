// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CaseRow } from '../../src/domain/api';
import Sweep, { REFUSAL_TEXT } from '../../static/home/src/pages/Sweep';
import { setInvoke } from '../../static/shared/invoke';

const SETTINGS = {
  projectKey: 'SUP',
  mode: 'us-consumer',
  productType: 'supplement',
  timeZone: 'America/New_York',
  products: [],
  sampleDates: 'shifted',
  sampleCount: 0,
};

function caseRow(over: Partial<CaseRow> = {}): CaseRow {
  return {
    issueKey: 'SUP-7',
    summary: 'Hives after dinner',
    product: 'Calm Gummies',
    status: 'possible',
    dayZero: '2026-12-03',
    due: '2026-12-24',
    dueIfSerious: '2026-12-24',
    daysLeft: { n: 5, unit: 'business', pastDue: false },
    daysInReview: 2,
    demoTimeline: false,
    ...over,
  };
}

type Handlers = Record<string, (payload?: Record<string, unknown>) => unknown>;

function mock(handlers: Handlers) {
  const fn = vi.fn(async (key: string, payload?: Record<string, unknown>) => {
    const handler = handlers[key];
    if (!handler) throw new Error(`unexpected call ${key}`);
    return handler(payload);
  });
  setInvoke(fn);
  return fn;
}

const base: Handlers = {
  getSettings: () => SETTINGS,
  listProjects: () => [{ key: 'SUP', name: 'Calder Support' }],
};

afterEach(() => {
  cleanup();
  setInvoke(async () => {
    throw new Error('invoke not mocked');
  });
});

describe('Sweep page', () => {
  it('shows the loading skeleton in the final layout until the project is known', async () => {
    mock({ ...base, getSettings: () => new Promise(() => undefined) });
    render(<Sweep />);
    expect(document.querySelector('[data-layout="cards"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Check the last 30 days' })).toBeNull();
  });

  it('shows the button and a subtitle that names the project', async () => {
    mock(base);
    render(<Sweep />);
    expect(await screen.findByRole('button', { name: 'Check the last 30 days' })).toBeEnabled();
    expect(
      screen.getByText('Reads every request in Calder Support created in the last 30 days, up to 200 requests.'),
    ).toBeInTheDocument();
  });

  it('says to pick a project when none is saved', async () => {
    mock({ ...base, getSettings: () => ({ ...SETTINGS, projectKey: null }) });
    render(<Sweep />);
    expect(await screen.findByText('Pick a service project in Settings first. Nothing is read until you do.')).toBeInTheDocument();
  });

  it('shows a themed error when settings cannot load, and logs the raw one', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mock({
      ...base,
      getSettings: () => {
        throw new Error('raw: settings down');
      },
    });
    render(<Sweep />);
    expect(await screen.findByRole('alert')).toHaveTextContent('On Notice could not load the sweep.');
    expect(screen.queryByText(/raw: settings down/)).toBeNull();
    expect(consoleError).toHaveBeenCalled();
  });

  it.each(['running', 'hourly-limit', 'no-project'] as const)('explains the %s refusal in its own sentence', async (refused) => {
    mock({ ...base, startSweep: () => ({ refused }) });
    const user = userEvent.setup();
    render(<Sweep />);
    await user.click(await screen.findByRole('button', { name: 'Check the last 30 days' }));
    expect(await screen.findByTestId('dz-sweep-refusal')).toHaveTextContent(REFUSAL_TEXT[refused]);
    // The button is back so the person can try again.
    expect(screen.getByRole('button', { name: 'Check the last 30 days' })).toBeEnabled();
  });

  it('uses a different sentence for each refusal', () => {
    expect(new Set(Object.values(REFUSAL_TEXT)).size).toBe(3);
  });

  it('runs a sweep: progress, then the earliest day zero and its quote above the cases', async () => {
    const fn = mock({
      ...base,
      startSweep: () => ({ jobId: 'job-1' }),
      'kit.getJob': () => ({ status: 'done', step: 1, total: 1, message: 'Checked 40 of 40 requests' }),
      sweepResult: () => ({
        checked: 40,
        cases: [caseRow({ issueKey: 'SUP-9', due: '2026-12-30' }), caseRow()],
        earliest: { issueKey: 'SUP-7', dayZero: '2026-12-03', quote: 'My rash came back after the third gummy.' },
      }),
    });
    const user = userEvent.setup();
    render(<Sweep />);
    await user.click(await screen.findByRole('button', { name: 'Check the last 30 days' }));

    const card = await screen.findByTestId('dz-sweep-top-card');
    expect(card).toHaveTextContent(
      'The clock started on Thu, Dec 3, 2026, when this message arrived, not when someone noticed it.',
    );
    expect(card).toHaveTextContent('My rash came back after the third gummy.');
    expect(screen.getByText(/Checked 40 requests\. 2 possible side effects found\./)).toBeInTheDocument();
    expect(screen.getByTestId('dz-cases-table')).toBeInTheDocument();
    expect(fn).toHaveBeenCalledWith('sweepResult', { jobId: 'job-1' });
  });

  it('shows the job progress while the sweep runs', async () => {
    mock({
      ...base,
      startSweep: () => ({ jobId: 'job-2' }),
      'kit.getJob': () => ({ status: 'running', step: 22, total: 40, message: 'Checked 23 of 40 requests' }),
    });
    const user = userEvent.setup();
    render(<Sweep />);
    await user.click(await screen.findByRole('button', { name: 'Check the last 30 days' }));
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(await screen.findByText('Checked 23 of 40 requests')).toBeInTheDocument();
    // One sweep at a time: the button is off while it runs.
    expect(screen.getByRole('button', { name: 'Check the last 30 days' })).toBeDisabled();
  });

  it('shows the empty result sentence', async () => {
    mock({
      ...base,
      startSweep: () => ({ jobId: 'job-3' }),
      'kit.getJob': () => ({ status: 'done', step: 1, total: 1, message: '' }),
      sweepResult: () => ({ checked: 40, cases: [] }),
    });
    const user = userEvent.setup();
    render(<Sweep />);
    await user.click(await screen.findByRole('button', { name: 'Check the last 30 days' }));
    expect(await screen.findByText('Checked 40 requests. No possible side effects found.')).toBeInTheDocument();
    expect(screen.queryByTestId('dz-sweep-top-card')).toBeNull();
  });

  it('shows a themed error when the job fails, then lets the person start again', async () => {
    mock({
      ...base,
      startSweep: () => ({ jobId: 'job-4' }),
      'kit.getJob': () => ({ status: 'failed', step: 0, total: 1, message: 'raw failure detail' }),
    });
    const user = userEvent.setup();
    render(<Sweep />);
    await user.click(await screen.findByRole('button', { name: 'Check the last 30 days' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The check did not finish.');
    expect(screen.queryByText(/raw failure detail/)).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a themed error when the sweep cannot start', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mock({
      ...base,
      startSweep: () => {
        throw new Error('raw start failure');
      },
    });
    const user = userEvent.setup();
    render(<Sweep />);
    await user.click(await screen.findByRole('button', { name: 'Check the last 30 days' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The check did not finish.');
  });
});

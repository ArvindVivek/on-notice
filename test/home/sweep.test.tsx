// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CaseRow } from '../../src/domain/api';
import Sweep, {
  BEFORE_COUNT_TEXT,
  JOB_POLL_MS,
  REFUSAL_TEXT,
  RESULT_POLL_MAX,
  RESULT_POLL_MS,
  STILL_RUNNING_TEXT,
  SWEEP_STORAGE_KEY,
  leftOverText,
  resultHeadline,
  type SweepResult,
} from '../../static/home/src/pages/Sweep';
import { NavContext } from '../../static/home/src/nav';
import { fakeBridge, type FakeInvoke } from '../../src/kit/testing';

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
  fakeBridge.setInvoke(fn as FakeInvoke);
  return fn;
}

const base: Handlers = {
  getSettings: () => SETTINGS,
  listProjects: () => [{ key: 'SUP', name: 'Calder Support' }],
};

/** What `sweepResult` answers: every check finished unless the test says otherwise. */
function result(over: Partial<SweepResult> = {}): SweepResult {
  const total = over.total ?? 40;
  const pending = over.pending ?? 0;
  return { total, checked: total - pending, pending, waiting: 0, failed: 0, cases: [], ...over };
}

afterEach(() => {
  cleanup();
  // The page remembers the last sweep this browser started; one test must not hand it to the next.
  window.localStorage.clear();
  fakeBridge.setInvoke(async () => {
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

  it('holds every part of the page in its skeleton: the head with its sentence slot, the button and the three steps', async () => {
    // The parts whose place and size static/home/scripts/skeletons.mjs measures on the built page.
    const parts = ['.dz-page-head > *', '.dz-page-head > div > *', '.dz-sub-stack > *', '.dz-steps', '.dz-step', '.dz-step > *'];
    const count = () => Object.fromEntries(parts.map((p) => [p, document.querySelectorAll(p).length]));
    let release: (v: unknown) => void = () => undefined;
    mock({ ...base, getSettings: () => new Promise((r) => (release = r)) });
    render(<Sweep />);
    const skeleton = document.querySelector('[data-layout="cards"]') as HTMLElement;
    const whileLoading = count();
    expect(whileLoading['.dz-step']).toBe(3);
    // The slot under the title keeps room for the subtitle and each refusal, as the page does.
    expect(whileLoading['.dz-sub-stack > *']).toBe(4);
    // Its words are there for their size only: nothing to read, to find or to tab to.
    expect(skeleton.textContent).toBe('');
    expect(skeleton.querySelectorAll('button, a[href]')).toHaveLength(0);
    release(SETTINGS);
    await screen.findByRole('button', { name: 'Check the last 30 days' });
    expect(count()).toEqual(whileLoading);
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

  it('offers Settings instead of a check that would be refused when no project is picked', async () => {
    mock({ ...base, getSettings: () => ({ ...SETTINGS, projectKey: null }) });
    const openTab = vi.fn();
    const user = userEvent.setup();
    render(
      <NavContext.Provider value={openTab}>
        <Sweep />
      </NavContext.Provider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Open Settings' }));
    expect(openTab).toHaveBeenCalledWith('settings');
    expect(screen.queryByRole('button', { name: 'Check the last 30 days' })).toBeNull();
  });

  it('keeps the check as the one action once a project is picked', async () => {
    mock(base);
    render(
      <NavContext.Provider value={vi.fn()}>
        <Sweep />
      </NavContext.Provider>,
    );
    expect(await screen.findByRole('button', { name: 'Check the last 30 days' })).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Open Settings' })).toBeNull();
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

  it('shows a refusal in the place of the subtitle, so nothing under the head moves', async () => {
    let answer: (v: { refused: 'running' }) => void = () => undefined;
    mock({
      ...base,
      startSweep: () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
    });
    const user = userEvent.setup();
    render(<Sweep />);
    const button = await screen.findByRole('button', { name: 'Check the last 30 days' });
    const subtitle = screen.getByText('Reads every request in Calder Support created in the last 30 days, up to 200 requests.');
    const slot = subtitle.parentElement as HTMLElement;
    const head = slot.closest('.dz-page-head') as HTMLElement;
    const steps = screen.getByRole('list', { name: 'What the check does' });
    // Every sentence the slot can show is already laid out in it, hidden: that is what holds its height.
    for (const text of Object.values(REFUSAL_TEXT)) expect(within(slot).getByText(text)).toHaveAttribute('aria-hidden', 'true');
    expect(subtitle).not.toHaveAttribute('aria-hidden');
    expect(screen.queryByTestId('dz-sweep-refusal')).toBeNull();
    expect(head.nextElementSibling).toBe(steps);

    // Until the site answers, the page stays as it is: no progress box replaces the steps.
    await user.click(button);
    expect(screen.getByRole('list', { name: 'What the check does' })).toBe(steps);
    expect(screen.queryByTestId('dz-sweep-run')).toBeNull();

    answer({ refused: 'running' });
    const refusal = await screen.findByTestId('dz-sweep-refusal');
    expect(refusal).toHaveTextContent(REFUSAL_TEXT.running);
    expect(refusal.parentElement).toBe(slot);
    expect(refusal).toHaveAttribute('role', 'status');
    expect(refusal).not.toHaveAttribute('aria-hidden');
    expect(subtitle).toHaveAttribute('aria-hidden', 'true');
    // The same steps, still straight after the head: nothing was put between them.
    expect(screen.getByRole('list', { name: 'What the check does' })).toBe(steps);
    expect(head.nextElementSibling).toBe(steps);
  });

  it('clears the refusal when the check is started again', async () => {
    let refuse = true;
    mock({
      ...base,
      startSweep: () => (refuse ? { refused: 'hourly-limit' } : { jobId: 'job-1' }),
      'kit.getJob': () => ({ status: 'running', step: 1, total: 2, message: 'Finding requests from the last 30 days' }),
    });
    const user = userEvent.setup();
    render(<Sweep />);
    await user.click(await screen.findByRole('button', { name: 'Check the last 30 days' }));
    await screen.findByTestId('dz-sweep-refusal');
    refuse = false;
    await user.click(screen.getByRole('button', { name: 'Check the last 30 days' }));
    await screen.findByTestId('dz-sweep-run');
    expect(screen.queryByTestId('dz-sweep-refusal')).toBeNull();
    expect(screen.getByText('Reads every request in Calder Support created in the last 30 days, up to 200 requests.')).not.toHaveAttribute('aria-hidden');
  });

  it('runs a sweep: progress, then the earliest day zero and its quote above the cases', async () => {
    const fn = mock({
      ...base,
      startSweep: () => ({ jobId: 'job-1' }),
      'kit.getJob': () => ({ status: 'done', step: 1, total: 1, message: 'Checked 40 of 40 requests' }),
      sweepResult: () =>
        result({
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
      sweepResult: () => result(),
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

// The sweep job ends once it has queued one check per request. The page then reads the count
// until nothing is pending, so the result is never read before the checks have run.
describe('Sweep page while the checks run', () => {
  const queued: Handlers = {
    ...base,
    startSweep: () => ({ jobId: 'job-9' }),
    'kit.getJob': () => ({ status: 'done', step: 2, total: 2, message: 'Starting the checks: 40 of 40 requests' }),
  };
  const EARLIEST = { issueKey: 'SUP-7', dayZero: '2026-12-03', quote: 'My rash came back after the third gummy.' };

  /** Answers in order, repeating the last one. A thrown answer is a failed read. */
  function inTurn(answers: (SweepResult | Error)[]) {
    let n = 0;
    return vi.fn(() => {
      const answer = answers[Math.min(n, answers.length - 1)];
      n += 1;
      if (answer instanceof Error) throw answer;
      return answer;
    });
  }

  async function startSweep() {
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Check the last 30 days' }));
    return user;
  }

  it('reads the count every 3 seconds, for 10 minutes at most', () => {
    expect(RESULT_POLL_MS).toBe(3000);
    expect(RESULT_POLL_MS * RESULT_POLL_MAX).toBe(10 * 60 * 1000);
    // The sweep job, before the count, is asked at the kit's own pace.
    expect(JOB_POLL_MS).toBe(1500);
  });

  it('shows the count and the cases found so far, then the result when nothing is pending', async () => {
    let finish = false;
    const sweepResult = vi.fn(() =>
      finish
        ? result({ cases: [caseRow(), caseRow({ issueKey: 'SUP-9', due: '2026-12-30' })], earliest: EARLIEST })
        : result({ pending: 17, cases: [caseRow()], earliest: EARLIEST }),
    );
    mock({ ...queued, sweepResult });
    render(<Sweep pollMs={5} />);
    await startSweep();

    expect(await screen.findByText('Checked 23 of 40 requests')).toBeInTheDocument();
    expect(screen.getByTestId('dz-sweep-sub')).toHaveTextContent('1 possible side effect found so far.');
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(23 / 40));
    // The case found so far is already listed, and the button stays off while checks are pending.
    expect(within(screen.getByTestId('dz-cases-table')).getAllByRole('row')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Check the last 30 days' })).toBeDisabled();
    expect(screen.queryByText(/Checked 40 requests\./)).toBeNull();
    await waitFor(() => expect(sweepResult.mock.calls.length).toBeGreaterThan(2));

    finish = true;
    expect(await screen.findByText('Checked 40 requests. 2 possible side effects found.')).toBeInTheDocument();
    expect(within(screen.getByTestId('dz-cases-table')).getAllByRole('row')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Check the last 30 days' })).toBeEnabled();
    // Nothing is pending, so the page stops reading.
    const reads = sweepResult.mock.calls.length;
    await new Promise((r) => setTimeout(r, 40));
    expect(sweepResult.mock.calls.length).toBe(reads);
  });

  it('keeps one progress box and one bar from the start of the run to its result', async () => {
    let job: unknown = { status: 'running', step: 1, total: 2, message: 'Finding requests from the last 30 days' };
    let pending = 17;
    mock({ ...queued, 'kit.getJob': () => job, sweepResult: () => result({ pending }) });
    render(<Sweep pollMs={5} jobPollMs={5} />);
    await startSweep();

    // The sweep job is finding the requests: its own line is the headline, and the bar is at its start.
    expect(await screen.findByText('Finding requests from the last 30 days')).toBe(screen.getByTestId('dz-sweep-headline'));
    const box = screen.getByTestId('dz-sweep-run');
    const bar = screen.getByRole('progressbar');
    expect(box).toHaveAttribute('data-watch', 'queueing');
    expect(bar).toHaveAttribute('aria-valuenow', '0');
    expect(bar).toHaveAttribute('data-busy', 'true');
    expect(screen.getByTestId('dz-sweep-sub')).toHaveTextContent(BEFORE_COUNT_TEXT);
    expect(screen.getByRole('button', { name: 'Check the last 30 days' })).toBeDisabled();
    // The kit's own job box, with a bar of another kind, is not on this page.
    expect(screen.queryByTestId('kit-job-progress')).toBeNull();
    expect(screen.queryByText(/Step \d of \d/)).toBeNull();

    job = { status: 'running', step: 2, total: 2, message: 'Starting the checks: 20 of 40 requests' };
    expect(await screen.findByText('Starting the checks: 20 of 40 requests')).toBe(screen.getByTestId('dz-sweep-headline'));
    expect(screen.getByRole('progressbar')).toBe(bar);

    // The job is done, and the count takes over in the same box, on the same bar.
    job = { status: 'done', step: 2, total: 2, message: 'Done' };
    expect(await screen.findByText('Checked 23 of 40 requests')).toBe(screen.getByTestId('dz-sweep-headline'));
    expect(screen.getByTestId('dz-sweep-run')).toBe(box);
    expect(screen.getByRole('progressbar')).toBe(bar);
    expect(bar).toHaveAttribute('aria-valuenow', String(23 / 40));
    expect(bar).toHaveAttribute('data-busy', 'true');
    expect(screen.queryByText('Done')).toBeNull();

    pending = 0;
    expect(await screen.findByText('Checked 40 requests. No possible side effects found.')).toBeInTheDocument();
    expect(screen.getByTestId('dz-sweep-run')).toBe(box);
    expect(screen.getByRole('progressbar')).toBe(bar);
    expect(bar).toHaveAttribute('aria-valuenow', '1');
    expect(bar).toHaveAttribute('data-tone', 'success');
    expect(bar).not.toHaveAttribute('data-busy');
  });

  it('follows the sweep job through a failed read, and gives up after five in a row', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let n = 0;
    const blip = vi.fn(() => {
      n += 1;
      if (n === 2) throw new Error('raw: job store blip');
      return { status: 'running', step: 1, total: 2, message: `Finding requests, read ${n}` };
    });
    mock({ ...queued, 'kit.getJob': blip });
    const first = render(<Sweep jobPollMs={5} />);
    await startSweep();
    expect(await screen.findByText('Finding requests, read 3')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
    first.unmount();

    const down = vi.fn(() => {
      throw new Error('raw: job store down');
    });
    mock({ ...queued, 'kit.getJob': down });
    render(<Sweep jobPollMs={5} />);
    await startSweep();
    expect(await screen.findByRole('alert')).toHaveTextContent('The check did not finish.');
    expect(down).toHaveBeenCalledTimes(5);
    expect(screen.queryByText(/raw: job store down/)).toBeNull();
  });

  it('says how many wait for the AI limit and how many could not be checked', async () => {
    mock({ ...queued, sweepResult: () => result({ waiting: 3, failed: 1, cases: [caseRow()], earliest: EARLIEST }) });
    render(<Sweep pollMs={5} />);
    await startSweep();
    expect(await screen.findByText('Checked 36 of 40 requests. 1 possible side effect found.')).toBeInTheDocument();
    const sub = screen.getByTestId('dz-sweep-sub');
    expect(sub).toHaveTextContent('3 will be checked after the AI limit resets.');
    expect(sub).toHaveTextContent('1 request could not be checked this time.');
    // A run that left requests without an answer does not look like a clean finish.
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', String(36 / 40));
    expect(screen.getByTestId('dz-sweep-run').querySelector('.dz-progress-icon')).toHaveAttribute('data-tone', 'warning');
  });

  it('fills the bar and shows the tick only when every request got an answer', async () => {
    mock({ ...queued, sweepResult: () => result({ cases: [caseRow()], earliest: EARLIEST }) });
    render(<Sweep pollMs={5} />);
    await startSweep();
    expect(await screen.findByText('Checked 40 requests. 1 possible side effect found.')).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
    expect(screen.getByTestId('dz-sweep-run').querySelector('.dz-progress-icon')).not.toHaveAttribute('data-tone');
  });

  it('stops after the last read and says the check is still running', async () => {
    const sweepResult = vi.fn(() => result({ pending: 17 }));
    mock({ ...queued, sweepResult });
    render(<Sweep pollMs={5} maxPolls={3} />);
    await startSweep();
    expect(await screen.findByText(new RegExp(STILL_RUNNING_TEXT.replace(/\./g, '\\.')))).toBeInTheDocument();
    expect(screen.getByTestId('dz-sweep-headline')).toHaveTextContent('Checked 23 of 40 requests so far');
    expect(sweepResult).toHaveBeenCalledTimes(3);
    await new Promise((r) => setTimeout(r, 40));
    expect(sweepResult).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('button', { name: 'Check the last 30 days' })).toBeEnabled();
  });

  it('keeps counting through one failed read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mock({ ...queued, sweepResult: inTurn([result({ pending: 17 }), new Error('raw: timeout'), result()]) });
    render(<Sweep pollMs={5} />);
    await startSweep();
    expect(await screen.findByText('Checked 40 requests. No possible side effects found.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows a themed error when the count never arrives, and reads again on Try again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    mock({
      ...queued,
      sweepResult: () => {
        if (fail) throw new Error('raw: resolver down');
        return result();
      },
    });
    render(<Sweep pollMs={5} />);
    const user = await startSweep();
    expect(await screen.findByRole('alert')).toHaveTextContent('On Notice could not load the result.');
    expect(screen.queryByText(/raw: resolver down/)).toBeNull();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Checked 40 requests. No possible side effects found.')).toBeInTheDocument();
  });

  it('keeps the last result on screen when a new sweep is refused', async () => {
    let refuse = false;
    mock({
      ...queued,
      startSweep: () => (refuse ? { refused: 'hourly-limit' } : { jobId: 'job-9' }),
      sweepResult: () => result({ cases: [caseRow()], earliest: EARLIEST }),
    });
    render(<Sweep pollMs={5} />);
    const user = await startSweep();
    await screen.findByText('Checked 40 requests. 1 possible side effect found.');
    refuse = true;
    await user.click(screen.getByRole('button', { name: 'Check the last 30 days' }));
    expect(await screen.findByTestId('dz-sweep-refusal')).toHaveTextContent(REFUSAL_TEXT['hourly-limit']);
    expect(screen.getByText('Checked 40 requests. 1 possible side effect found.')).toBeInTheDocument();
    expect(screen.getByTestId('dz-cases-table')).toBeInTheDocument();
  });

  it('opens on the last sweep this browser started, with no click', async () => {
    window.localStorage.setItem(SWEEP_STORAGE_KEY, JSON.stringify({ jobId: 'job-5', at: new Date().toISOString() }));
    const fn = mock({ ...base, sweepResult: () => result({ cases: [caseRow()], earliest: EARLIEST }) });
    render(<Sweep />);
    expect(await screen.findByText('Checked 40 requests. 1 possible side effect found.')).toBeInTheDocument();
    expect(fn).toHaveBeenCalledWith('sweepResult', { jobId: 'job-5' });
    expect(screen.getByTestId('dz-sweep-sub')).toHaveTextContent(/Started on \w{3}, \w{3} \d{1,2}, \d{4}\./);
    expect(fn.mock.calls.map(([key]) => key)).not.toContain('startSweep');
  });

  it('remembers a sweep once it starts, and forgets one older than a day or unknown to the site', async () => {
    mock({ ...queued, sweepResult: () => result() });
    const first = render(<Sweep pollMs={5} />);
    await startSweep();
    await screen.findByText('Checked 40 requests. No possible side effects found.');
    expect(JSON.parse(window.localStorage.getItem(SWEEP_STORAGE_KEY) ?? '{}')).toMatchObject({ jobId: 'job-9' });
    first.unmount();

    // Older than a day: not read at all.
    const old = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
    window.localStorage.setItem(SWEEP_STORAGE_KEY, JSON.stringify({ jobId: 'job-old', at: old }));
    const fn = mock(base);
    const second = render(<Sweep />);
    expect(await screen.findByRole('list', { name: 'What the check does' })).toBeInTheDocument();
    expect(fn.mock.calls.map(([key]) => key)).not.toContain('sweepResult');
    second.unmount();

    // The site has no such run (total 0): the page opens ready for a new one.
    window.localStorage.setItem(SWEEP_STORAGE_KEY, JSON.stringify({ jobId: 'job-gone', at: new Date().toISOString() }));
    mock({ ...base, sweepResult: () => result({ total: 0 }) });
    render(<Sweep />);
    expect(await screen.findByRole('list', { name: 'What the check does' })).toBeInTheDocument();
    expect(screen.queryByTestId('dz-sweep-run')).toBeNull();
  });
});

describe('Sweep result text', () => {
  it('counts only answered requests as checked', () => {
    expect(resultHeadline(result({ total: 1 }))).toBe('Checked 1 request. No possible side effects found.');
    expect(resultHeadline(result({ cases: [caseRow(), caseRow()] }))).toBe('Checked 40 requests. 2 possible side effects found.');
    expect(resultHeadline(result({ waiting: 3, failed: 1 }))).toBe('Checked 36 of 40 requests. No possible side effects found.');
    expect(resultHeadline(result({ total: 0 }))).toBe('No requests from the last 30 days to check.');
  });

  it('names what is left over in plain words', () => {
    expect(leftOverText(result())).toEqual([]);
    expect(leftOverText(result({ waiting: 3, failed: 2 }))).toEqual([
      '3 will be checked after the AI limit resets.',
      '2 requests could not be checked this time.',
    ]);
  });
});

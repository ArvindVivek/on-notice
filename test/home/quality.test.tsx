// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Quality, { ADMIN_ONLY_RUN_MESSAGE, measures, proofText } from '../../static/home/src/pages/Quality';
import { CAREFUL_PROMPT_TEXT, PLAIN_PROMPT_TEXT } from '../../src/ai/promptText';
import { fakeBridge, type FakeInvoke } from '../../src/kit/testing';
import type { EvalRow, QualityView } from '../../src/domain/api';

const LABELS_HASH = '24c2880b0df6e3ecdc17546857b7f600d98456eabcf6d423f9e9ceb05a19a0ce';
const PROMPT_HASH = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

const dayZeroRow = (over: Partial<EvalRow> = {}): EvalRow => ({
  label: 'On Notice',
  ranAt: '2026-12-01T10:00:00Z',
  status: 'done',
  dayZeroRight: [18, 20],
  quotesChecked: [74, 74],
  trapsWronglyCleared: [1, 11],
  found: [19, 20],
  flagged: 21,
  falseAlarms: 2,
  quotesDropped: 3,
  ...over,
});

const baselineRow: EvalRow = {
  label: 'Plain prompt',
  ranAt: '2026-12-01T10:00:00Z',
  status: 'done',
  dayZeroRight: null,
  quotesChecked: null,
  trapsWronglyCleared: [5, 11],
  found: [14, 20],
  flagged: 30,
  falseAlarms: 16,
  quotesDropped: null,
};

const carefulRow: EvalRow = {
  ...baselineRow,
  label: 'Careful prompt',
  dayZeroRight: [12, 20],
  quotesChecked: [51, 60],
  trapsWronglyCleared: [3, 11],
  found: [17, 20],
  flagged: 25,
  falseAlarms: 8,
};

const view = (over: Partial<QualityView> = {}): QualityView => ({
  reference: dayZeroRow(),
  site: null,
  baseline: baselineRow,
  careful: carefulRow,
  traps: [
    { id: 'T1', label: 'Patient only in a later message', dayzero: 'pass', baseline: 'miss', careful: 'pass' },
    { id: 'T5', label: 'A case that has sat in review', dayzero: 'pass', baseline: 'n/a', careful: 'n/a' },
  ],
  labelsHash: LABELS_HASH,
  promptHash: PROMPT_HASH,
  canRerun: true,
  isAdmin: true,
  ...over,
});

type Handler = (payload?: Record<string, unknown>) => unknown;

function mock(handlers: Record<string, Handler>) {
  const fn = vi.fn(async (key: string, payload?: Record<string, unknown>) => {
    const h = handlers[key];
    if (!h) throw new Error(`unmocked ${key}`);
    return h(payload);
  });
  fakeBridge.setInvoke(fn as FakeInvoke);
  return fn;
}

afterEach(() => {
  cleanup();
  fakeBridge.setInvoke(async () => {
    throw new Error('invoke not mocked');
  });
});

describe('Check quality: states', () => {
  it('shows the kit loading state in the table layout until data arrives', async () => {
    let release: (v: QualityView) => void = () => undefined;
    mock({ getQuality: () => new Promise<QualityView>((r) => (release = r)) });
    render(<Quality />);
    expect(screen.getByRole('status', { name: 'Loading' })).toHaveAttribute('data-layout', 'table');
    expect(screen.queryByRole('table')).toBeNull();
    release(view());
    expect(await screen.findByText('On Notice (measured when built)')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: 'Loading' })).toBeNull();
  });

  it('holds every part of the page in its skeleton: the proof, the table and everything under it', async () => {
    // The parts whose place and size static/home/scripts/skeletons.mjs measures on the built page.
    const parts = [
      '.dz-page-head > div > *',
      '.dz-proof-head > *',
      '.dz-stat',
      '.dz-stat > *',
      '.dz-block',
      '.dz-block > *',
      '.dz-numbers thead th',
      '.dz-numbers tbody tr',
      '.dz-numbers td',
      '.dz-evidence > *',
    ];
    const count = () => Object.fromEntries(parts.map((p) => [p, document.querySelectorAll(p).length]));
    let release: (v: QualityView) => void = () => undefined;
    mock({ getQuality: () => new Promise<QualityView>((r) => (release = r)) });
    render(<Quality />);
    const skeleton = screen.getByRole('status', { name: 'Loading' });
    const whileLoading = count();
    expect(whileLoading['.dz-stat']).toBe(5);
    expect(whileLoading['.dz-stat > *']).toBe(20);
    expect(whileLoading['.dz-block']).toBe(3);
    // Its words are there for their size only: nothing to read, to find or to tab to.
    expect(skeleton.textContent).toBe('');
    expect(skeleton.querySelectorAll('button, a[href]')).toHaveLength(0);
    release(view());
    await screen.findByText('On Notice (measured when built)');
    expect(count()).toEqual(whileLoading);
  });

  it('shows a themed error, logs the raw error, and retries', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let calls = 0;
    mock({
      getQuality: () => {
        calls += 1;
        if (calls === 1) throw new Error('resolver exploded');
        return view();
      },
    });
    const user = userEvent.setup();
    render(<Quality />);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Check quality could not load.');
    expect(alert).not.toHaveTextContent('resolver exploded');
    expect(consoleError).toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('How well does On Notice find side effects?')).toBeInTheDocument();
  });
});

describe('Check quality: the proof, in plain words', () => {
  it('says what On Notice did and what a one-line prompt did, from the rows', () => {
    expect(proofText(dayZeroRow(), baselineRow)).toBe(
      'On Notice found 19 of 20 real cases and gave the right start date for 18. ' +
        'A one-line prompt on the same AI model found 14, with no start date and no quotes to check.',
    );
    // Nothing is claimed that the other row did not lack.
    expect(proofText(dayZeroRow(), carefulRow)).toBe(
      'On Notice found 19 of 20 real cases and gave the right start date for 18. A one-line prompt on the same AI model found 17.',
    );
    expect(proofText(dayZeroRow({ dayZeroRight: null }), baselineRow)).toBe(
      'On Notice found 19 of 20 real cases. A one-line prompt on the same AI model found 14, with no start date and no quotes to check.',
    );
  });

  it('pairs five numbers with the one-line prompt on the same measure', () => {
    expect(measures(dayZeroRow(), baselineRow)).toEqual([
      { label: 'Real cases found', ours: '19 of 20', plain: '14 of 20' },
      { label: 'Right start date', ours: '18 of 20', plain: 'no date' },
      { label: 'Quotes checked', ours: '74 of 74', plain: 'no quotes' },
      { label: 'Traps wrongly cleared', ours: '1 of 11', plain: '5 of 11', fewerIsBetter: true },
      { label: 'False alarms', ours: '2 of 21', plain: '16 of 30', fewerIsBetter: true },
    ]);
    expect(measures(dayZeroRow({ flagged: 0, falseAlarms: 0 }), baselineRow)[4]?.ours).toBe('no flags');
  });

  it('shows the proof above the table, with each number next to the one-line prompt', async () => {
    mock({ getQuality: () => view() });
    render(<Quality />);
    const proof = await screen.findByRole('region', { name: 'On Notice against a one-line prompt' });
    expect(within(proof).getByTestId('dz-proof-line')).toHaveTextContent(proofText(dayZeroRow(), baselineRow));
    const found = proof.querySelector('[data-measure="Real cases found"]') as HTMLElement;
    expect(within(found).getByText('19 of 20')).toBeInTheDocument();
    expect(within(found).getByText('One-line prompt: 14 of 20')).toBeInTheDocument();
    const dated = proof.querySelector('[data-measure="Right start date"]') as HTMLElement;
    expect(within(dated).getByText('18 of 20')).toBeInTheDocument();
    expect(within(dated).getByText('One-line prompt: no date')).toBeInTheDocument();
    expect(proof.querySelectorAll('[data-measure]')).toHaveLength(5);
    // Every tile says which way is good: the two counts of mistakes "Fewer", the three counts of hits "More".
    const traps = proof.querySelector('[data-measure="Traps wrongly cleared"]') as HTMLElement;
    expect(within(traps).getByText('Fewer is better.')).toBeInTheDocument();
    expect(within(proof).getAllByText('Fewer is better.')).toHaveLength(2);
    expect(within(found).queryByText('Fewer is better.')).toBeNull();
    expect(within(found).getByText('More is better.')).toBeInTheDocument();
    expect(within(proof).getAllByText('More is better.')).toHaveLength(3);
    expect(within(traps).queryByText('More is better.')).toBeNull();
    // So the five tiles are even: a label, our number, the one-line prompt's, and the direction. No tile has an empty line.
    for (const tile of proof.querySelectorAll('[data-measure]')) {
      expect(tile.children).toHaveLength(4);
      for (const part of tile.children) expect(part.textContent).not.toBe('');
    }
    // The proof comes before the evidence table in reading order.
    const table = screen.getAllByRole('table')[0] as HTMLElement;
    expect(proof.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('Check quality: the table', () => {
  it('shows the columns in the required order and the four rows', async () => {
    mock({ getQuality: () => view() });
    render(<Quality />);
    await screen.findByText('On Notice (measured when built)');
    const headers = within(screen.getAllByRole('table')[0] as HTMLElement)
      .getAllByRole('columnheader')
      .map((h) => h.textContent);
    expect(headers).toEqual([
      'Check',
      'Gives a start date',
      'Quotes checked against the text',
      'Trap tickets wrongly cleared',
      'Found',
      'False alarms',
    ]);
    const rowHeads = Array.from(document.querySelectorAll('tbody tr[data-row] > th')).map((h) => h.getAttribute('scope'));
    expect(rowHeads).toEqual(['row', 'row', 'row', 'row']);
    expect(screen.getByText('On Notice (measured when built)')).toBeInTheDocument();
    expect(screen.getByText(/Plain prompt \(one line\)/)).toBeInTheDocument();
    expect(screen.getByText(/^Careful prompt/)).toBeInTheDocument();
    expect(document.querySelectorAll('tr[data-row]')).toHaveLength(4);
  });

  it('writes each cell in plain words', async () => {
    mock({ getQuality: () => view() });
    render(<Quality />);
    await screen.findByText('On Notice (measured when built)');
    const ref = document.querySelector('tr[data-row="reference"]') as HTMLElement;
    expect(ref).toHaveTextContent('18 of 20 right');
    expect(ref).toHaveTextContent('All 74 checked word for word');
    expect(ref).toHaveTextContent('1 of 11');
    expect(ref).toHaveTextContent('19 of 20 real cases');
    expect(ref).toHaveTextContent('2 of 21 flags were not cases');
    // The precision number sits in the tooltip.
    expect(within(ref).getByText('2 of 21 flags were not cases')).toHaveAttribute('title', '19 of 21 flags were real cases.');
    expect(document.querySelector('tr[data-row="careful"]')).toHaveTextContent('51 of 60 were in the text');
  });

  it('shows "Cannot give a date" and "No quotes" in the plain row', async () => {
    mock({ getQuality: () => view() });
    render(<Quality />);
    await screen.findByText(/Plain prompt \(one line\)/);
    const row = document.querySelector('tr[data-row="baseline"]') as HTMLElement;
    expect(row).toHaveTextContent('Cannot give a date');
    expect(row).toHaveTextContent('No quotes');
  });

  it('shows the plain prompt in full and opens the careful prompt from "Show prompt"', async () => {
    mock({ getQuality: () => view() });
    const user = userEvent.setup();
    render(<Quality carefulPrompt="CAREFUL TEXT HERE" />);
    expect(await screen.findByText(PLAIN_PROMPT_TEXT)).toBeInTheDocument();
    expect(screen.queryByText('CAREFUL TEXT HERE')).toBeNull();
    const toggle = screen.getByRole('button', { name: 'Show prompt' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(screen.getByText('CAREFUL TEXT HERE')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Hide prompt' })).toHaveAttribute('aria-expanded', 'true');
    // The prompt opens in a row of its own, the full width, so it cannot squeeze the numbers.
    const detail = screen.getByTestId('careful-prompt').closest('tr') as HTMLElement;
    expect(detail).not.toHaveAttribute('data-row');
    expect(detail.querySelector('td')).toHaveAttribute('colspan', '6');
    expect(document.querySelectorAll('tr[data-row]')).toHaveLength(4);
    expect(screen.getByRole('button', { name: 'Hide prompt' })).toHaveAttribute('aria-controls', screen.getByTestId('careful-prompt').id);
  });

  it('shows the careful prompt the eval actually sends by default', async () => {
    mock({ getQuality: () => view() });
    const user = userEvent.setup();
    render(<Quality />);
    await user.click(await screen.findByRole('button', { name: 'Show prompt' }));
    expect(screen.getByText((_, el) => el?.textContent === CAREFUL_PROMPT_TEXT && el.children.length === 0)).toBeInTheDocument();
  });

  it('writes the quotes-dropped line and the AI-help footer line', async () => {
    mock({ getQuality: () => view() });
    render(<Quality />);
    expect(await screen.findByText('Quotes dropped because they were not in the text: 3.')).toBeInTheDocument();
    expect(screen.getByText('Sample tickets were written with AI help.')).toBeInTheDocument();
  });

  it('adds a quotes-dropped line for this site when it has run', async () => {
    mock({ getQuality: () => view({ site: dayZeroRow({ quotesDropped: 2 }) }) });
    render(<Quality />);
    expect(await screen.findByText('Quotes dropped because they were not in the text: 3.')).toBeInTheDocument();
    expect(screen.getByText('Quotes dropped because they were not in the text (this site): 2.')).toBeInTheDocument();
  });

  it('expands the trap list with a pass or miss for each row', async () => {
    mock({ getQuality: () => view() });
    const user = userEvent.setup();
    render(<Quality />);
    await screen.findByText('Quotes dropped because they were not in the text: 3.');
    expect(screen.queryByTestId('trap-list')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Trap tickets/ }));
    const t1 = document.querySelector('tr[data-trap="T1"]') as HTMLElement;
    expect(t1).toHaveTextContent('T1: Patient only in a later message');
    expect(Array.from(t1.querySelectorAll('td')).map((c) => c.textContent)).toEqual(['Pass', 'Miss', 'Pass']);
    expect(document.querySelector('tr[data-trap="T5"]')).toHaveTextContent('Not scored');
  });

  it('shows both hashes shortened to 12 characters with the full value on hover', async () => {
    mock({ getQuality: () => view() });
    render(<Quality />);
    const labels = await screen.findByText(LABELS_HASH.slice(0, 12));
    expect(labels).toHaveAttribute('title', LABELS_HASH);
    const prompt = screen.getByText(PROMPT_HASH.slice(0, 12));
    expect(prompt).toHaveAttribute('title', PROMPT_HASH);
  });
});

describe('Check quality: running it on this site', () => {
  it('shows the button with its cost line when the site has not run', async () => {
    mock({ getQuality: () => view() });
    render(<Quality />);
    expect(await screen.findByRole('button', { name: 'Run it on this site' })).toBeEnabled();
    expect(screen.getByText("Takes about 10 minutes and uses about half of today's AI limit.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Run again' })).toBeNull();
  });

  it('goes from the button to the progress bar to the finished row', async () => {
    let done = false;
    let finishJob: () => void = () => undefined;
    const jobDone = new Promise<void>((r) => (finishJob = r));
    const siteRow = dayZeroRow({ ranAt: '2026-12-03T15:00:00Z', quotesChecked: [70, 72], found: [20, 20], flagged: 22, falseAlarms: 2 });
    const invoke = mock({
      getQuality: () => view({ site: done ? siteRow : null, canRerun: !done }),
      rerunEval: () => ({ jobId: 'job-1' }),
      'kit.getJob': async () => {
        await jobDone;
        return { status: 'done', step: 3, total: 3, message: '' };
      },
    });
    const user = userEvent.setup();
    render(<Quality />);
    await user.click(await screen.findByRole('button', { name: 'Run it on this site' }));
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Run it on this site' })).toBeNull();
    expect(invoke).toHaveBeenCalledWith('rerunEval', undefined);

    done = true;
    finishJob();
    expect(await screen.findByText('On Notice (measured on your site, Thu, Dec 3, 2026)')).toBeInTheDocument();
    const row = document.querySelector('tr[data-row="site"]') as HTMLElement;
    expect(row).toHaveTextContent('20 of 20 real cases');
    expect(row).toHaveTextContent('70 of 72 were in the text');
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Run it on this site' })).toBeNull();
    // A finished run today leaves "Run again" off until tomorrow.
    expect(screen.getByRole('button', { name: 'Run again' })).toBeDisabled();
    expect(screen.getByText('Already run today. You can run it again tomorrow.')).toBeInTheDocument();
  });

  it('resumes the progress bar when a run is already in flight', async () => {
    mock({
      getQuality: () => view({ jobId: 'job-9' }),
      'kit.getJob': () => new Promise(() => undefined),
    });
    render(<Quality />);
    expect(await screen.findByRole('progressbar')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Run it on this site' })).toBeNull();
  });

  it('says plainly when a run did not finish and brings the button back', async () => {
    mock({
      getQuality: () => view(),
      rerunEval: () => ({ jobId: 'job-2' }),
      'kit.getJob': () => ({ status: 'failed', step: 1, total: 3, message: '' }),
    });
    const user = userEvent.setup();
    render(<Quality />);
    await user.click(await screen.findByRole('button', { name: 'Run it on this site' }));
    expect(await screen.findByText('The check did not finish. Nothing was lost, and you can try again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Run it on this site' })).toBeEnabled();
  });

  it.each([
    ['already-today', 'Already run today. You can run it again tomorrow.'],
    ['no-project', 'Pick a service project in Settings first. On Notice checks nothing until a project is chosen.'],
  ])('writes a plain sentence when the run is refused (%s)', async (refused, sentence) => {
    mock({ getQuality: () => view(), rerunEval: () => ({ refused }) });
    const user = userEvent.setup();
    render(<Quality />);
    await user.click(await screen.findByRole('button', { name: 'Run it on this site' }));
    expect(await screen.findByTestId('rerun-notice')).toHaveTextContent(sentence);
    expect(screen.queryByRole('progressbar')).toBeNull();
  });

  it('disables the button and explains why when the site cannot run yet', async () => {
    mock({ getQuality: () => view({ canRerun: false }) });
    render(<Quality />);
    expect(await screen.findByRole('button', { name: 'Run it on this site' })).toBeDisabled();
    expect(screen.getByText(/Pick a service project in Settings first/)).toBeInTheDocument();
  });

  it('disables both run buttons for a non-admin, with a tooltip saying why, and never starts a run', async () => {
    const fn = mock({ getQuality: () => view({ isAdmin: false }) });
    const user = userEvent.setup();
    render(<Quality />);
    expect(await screen.findByRole('button', { name: 'Run it on this site' })).toBeDisabled();
    const wrapper = screen.getByTestId('dz-admin-only-run');
    expect(wrapper).toHaveAttribute('aria-label', ADMIN_ONLY_RUN_MESSAGE);
    await user.hover(wrapper);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(ADMIN_ONLY_RUN_MESSAGE);
    expect(fn).not.toHaveBeenCalledWith('rerunEval', expect.anything());
    // The reason is also in view, next to the button, without a hover.
    expect(screen.getByTestId('dz-admin-only-note')).toHaveTextContent(ADMIN_ONLY_RUN_MESSAGE);
  });

  it('disables Run again for a non-admin when the site has a row', async () => {
    mock({ getQuality: () => view({ isAdmin: false, site: dayZeroRow() }) });
    render(<Quality />);
    expect(await screen.findByRole('button', { name: 'Run again' })).toBeDisabled();
    expect(screen.getByTestId('dz-admin-only-note')).toHaveTextContent(ADMIN_ONLY_RUN_MESSAGE);
  });

  it('shows an admin no admin-only note', async () => {
    mock({ getQuality: () => view() });
    render(<Quality />);
    expect(await screen.findByRole('button', { name: 'Run it on this site' })).toBeEnabled();
    expect(screen.queryByTestId('dz-admin-only-note')).toBeNull();
  });

  it('logs and explains an invoke failure when starting', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mock({
      getQuality: () => view(),
      rerunEval: () => {
        throw new Error('boom');
      },
    });
    const user = userEvent.setup();
    render(<Quality />);
    await user.click(await screen.findByRole('button', { name: 'Run it on this site' }));
    await waitFor(() => expect(screen.getByTestId('rerun-notice')).toHaveTextContent('could not start the check'));
    expect(screen.getByTestId('rerun-notice')).not.toHaveTextContent('boom');
    expect(consoleError).toHaveBeenCalled();
  });
});

describe('Check quality: a site run that hit the daily limit', () => {
  const stopped = (extra: object = {}) =>
    ({ ...dayZeroRow({ status: 'stopped-daily-limit', ranAt: '2026-12-03T15:00:00Z' }), ...extra }) as EvalRow;

  it('names how many tickets were checked when the row says so', async () => {
    mock({ getQuality: () => view({ site: stopped({ ticketsChecked: 64 }) }) });
    render(<Quality />);
    expect(await screen.findByText("Stopped at today's AI limit after 64 of 100 tickets.")).toBeInTheDocument();
  });

  it('does not invent a count when the row has none', async () => {
    mock({ getQuality: () => view({ site: stopped() }) });
    render(<Quality />);
    expect(await screen.findByText("Stopped at today's AI limit before all 100 tickets were checked.")).toBeInTheDocument();
  });
});

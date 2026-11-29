// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Settings, { AI_SAVE_FAILED, READ_ONLY_MESSAGE, productsToText, textToProducts } from '../../static/home/src/pages/Settings';
import { fakeBridge, type FakeInvoke } from '../../src/kit/testing';

const SAVED = {
  projectKey: 'SUP',
  mode: 'us-consumer',
  productType: 'supplement',
  timeZone: 'America/New_York',
  products: [{ name: 'Calm Gummies', nicknames: ['calm gummy', 'the gummies'] }],
  sampleDates: 'shifted',
};

const YOUR_DATA =
  'On Notice sends only the text of request descriptions and comments in the project you picked, and only to check them for side effects. It never sends names, emails, attachments or other projects. When Use AI below is off, nothing is sent; requests are then saved and wait for a person or for AI to be turned back on. Teams that need text to stay inside Atlassian can switch On Notice to Atlassian-hosted models (Forge LLMs), which run on the Atlassian platform; this option is off by default and is not yet tested at full quality.';

type Handlers = Record<string, (payload?: Record<string, unknown>) => unknown>;

function mock(handlers: Handlers = {}) {
  const all: Handlers = {
    getSettings: () => ({ ...SAVED, sampleCount: 40, canEdit: true }),
    listProjects: () => [
      { key: 'SUP', name: 'Calder Support' },
      { key: 'HELP', name: 'Help Desk' },
    ],
    'kit.limits': () => ({ aiOn: true, usedTokens: 0, dailyLimit: 400000, resetsAt: '2026-11-29T00:00:00.000Z' }),
    ...handlers,
  };
  const fn = vi.fn(async (key: string, payload?: Record<string, unknown>) => {
    const handler = all[key];
    if (!handler) throw new Error(`unexpected call ${key}`);
    return handler(payload);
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

describe('Settings products text', () => {
  it('round trips names and nicknames', () => {
    const text = productsToText(SAVED.products);
    expect(text).toBe('Calm Gummies: calm gummy, the gummies');
    expect(textToProducts(text)).toEqual(SAVED.products);
  });

  it('skips blank lines and allows a product with no nicknames', () => {
    expect(textToProducts('\nSleep Spray\n  \nDaily Magnesium : magnesium ,, pills')).toEqual([
      { name: 'Sleep Spray', nicknames: [] },
      { name: 'Daily Magnesium', nicknames: ['magnesium', 'pills'] },
    ]);
  });
});

describe('Settings page', () => {
  it('shows the loading skeleton in the final layout until settings arrive', () => {
    mock({ getSettings: () => new Promise(() => undefined) });
    render(<Settings />);
    expect(document.querySelector('[data-layout="detail"]')).not.toBeNull();
    expect(screen.queryByLabelText('Service project')).toBeNull();
  });

  it('holds every part of the page in its skeleton: three cards, their fields and buttons, and Advanced', async () => {
    // The parts whose place and size static/home/scripts/skeletons.mjs measures on the built page.
    const parts = ['.dz-settings > *', '.dz-form > *', '.dz-field > *', '.dz-form-row > *', '.dz-switch > *', '.dz-sent > *', '.dz-save-row > *', '.dz-buttons > *', '.dz-toggle'];
    const count = () => Object.fromEntries(parts.map((p) => [p, document.querySelectorAll(p).length]));
    let release: (v: unknown) => void = () => undefined;
    mock({ getSettings: () => new Promise((r) => (release = r)) });
    render(<Settings />);
    const skeleton = document.querySelector('[data-layout="detail"]') as HTMLElement;
    const whileLoading = count();
    expect(whileLoading['.dz-settings > *']).toBe(4);
    // Its words are there for their size only: nothing to read, to find or to tab to.
    expect(skeleton.textContent).toBe('');
    expect(skeleton.querySelectorAll('button:not([disabled]), input, select, textarea, a[href]')).toHaveLength(0);
    release({ ...SAVED, sampleCount: 40, canEdit: true });
    await screen.findByLabelText('Service project');
    expect(document.querySelector('[data-layout="detail"]')).toBeNull();
    expect(count()).toEqual(whileLoading);
  });

  it('shows a themed error, logs the raw one, and retries', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let fail = true;
    mock({
      getSettings: () => {
        if (fail) throw new Error('raw: kvs down');
        return { ...SAVED, sampleCount: 0, canEdit: true };
      },
    });
    const user = userEvent.setup();
    render(<Settings />);
    expect(await screen.findByRole('alert')).toHaveTextContent('On Notice could not load the settings.');
    expect(screen.queryByText(/raw: kvs down/)).toBeNull();
    expect(consoleError).toHaveBeenCalled();
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByLabelText('Service project')).toBeInTheDocument();
  });

  it('shows every saved value and the disclosure text word for word', async () => {
    mock();
    render(<Settings />);
    expect(await screen.findByLabelText('Service project')).toHaveValue('SUP');
    expect(screen.getByLabelText('Reporting rules')).toHaveValue('us-consumer');
    expect(screen.getByLabelText('Product type')).toHaveValue('supplement');
    expect(screen.getByLabelText('Time zone')).toHaveValue('America/New_York');
    expect(screen.getByLabelText('Products and nicknames')).toHaveValue('Calm Gummies: calm gummy, the gummies');
    expect(screen.getByTestId('dz-your-data').textContent).toBe(YOUR_DATA);
    expect(screen.getByTestId('dz-disclosure').textContent).toBe(
      'The text of requests and comments in Calder Support goes to Anthropic (api.anthropic.com) to be checked. On Notice does not add names, emails or attachments. Anthropic does not train on API data by default.',
    );
    expect(screen.getByRole('checkbox', { name: 'Use AI' })).toBeChecked();
    expect(screen.getByText('40 sample requests on this site.')).toBeInTheDocument();
  });

  it('saves a change and shows the saved values (round trip)', async () => {
    const saveSettings = vi.fn((payload?: Record<string, unknown>) => payload);
    const fn = mock({ saveSettings });
    const user = userEvent.setup();
    render(<Settings />);
    const save = await screen.findByRole('button', { name: 'Save settings' });
    expect(save).toBeDisabled();

    await user.selectOptions(screen.getByLabelText('Service project'), 'HELP');
    await user.selectOptions(screen.getByLabelText('Reporting rules'), 'eu-medicine');
    await user.selectOptions(screen.getByLabelText('Product type'), 'cosmetic');
    await user.selectOptions(screen.getByLabelText('Time zone'), 'Europe/London');
    const products = screen.getByLabelText('Products and nicknames');
    await user.clear(products);
    await user.type(products, 'Glow Cream: the cream, glow');
    expect(save).toBeEnabled();
    await user.click(save);

    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(fn).toHaveBeenCalledWith('saveSettings', {
      projectKey: 'HELP',
      mode: 'eu-medicine',
      productType: 'cosmetic',
      timeZone: 'Europe/London',
      products: [{ name: 'Glow Cream', nicknames: ['the cream', 'glow'] }],
      sampleDates: 'shifted',
    });
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled();
    expect(screen.getByLabelText('Service project')).toHaveValue('HELP');
  });

  it('shows a themed message when saving fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mock({
      saveSettings: () => {
        throw new Error('raw: write failed');
      },
    });
    const user = userEvent.setup();
    render(<Settings />);
    await user.selectOptions(await screen.findByLabelText('Product type'), 'medicine');
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('On Notice could not save the settings. Try again.');
    expect(screen.queryByText(/raw: write failed/)).toBeNull();
  });

  it('keeps Advanced collapsed, and saves the sample dates choice once opened', async () => {
    const saveSettings = vi.fn((payload?: Record<string, unknown>) => payload);
    const fn = mock({ saveSettings });
    const user = userEvent.setup();
    render(<Settings />);
    const toggle = await screen.findByRole('button', { name: 'Advanced' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Sample dates')).toBeNull();
    expect(screen.queryByLabelText('Real dates, for recordings')).toBeNull();

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Sample dates')).toBeInTheDocument();
    expect(screen.getByLabelText('Shifted back to show a late case')).toBeChecked();
    await user.click(screen.getByLabelText('Real dates, for recordings'));
    await user.click(screen.getByRole('button', { name: 'Save settings' }));
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
    expect(fn).toHaveBeenCalledWith('saveSettings', expect.objectContaining({ sampleDates: 'real' }));

    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByText('Sample dates')).toBeNull();
  });

  // Kit v0.1.0 has the setter (kit.setAiEnabled). An admin turns AI off and on from here; the
  // switch shows the kit's answer, never just the click.
  it('lets an admin turn Use AI off and back on through the kit', async () => {
    let aiOn = true;
    const fn = mock({
      'kit.setAiEnabled': (payload) => {
        aiOn = payload?.enabled === true;
        return { ok: true, aiOn };
      },
    });
    const user = userEvent.setup();
    render(<Settings />);
    const aiSwitch = await screen.findByRole('checkbox', { name: 'Use AI' });
    expect(aiSwitch).toBeChecked();
    expect(aiSwitch).toBeEnabled();
    expect(screen.getByText('On. Requests in the picked project are checked.')).toBeInTheDocument();
    expect(screen.queryByText(/Only a Jira admin can change this/)).toBeNull();

    await user.click(aiSwitch);
    await waitFor(() => expect(aiSwitch).not.toBeChecked());
    expect(fn).toHaveBeenCalledWith('kit.setAiEnabled', { enabled: false });
    expect(screen.getByText('Off. Nothing is sent. New requests are saved and checked by themselves once AI is back on.')).toBeInTheDocument();

    await user.click(aiSwitch);
    await waitFor(() => expect(aiSwitch).toBeChecked());
    expect(fn).toHaveBeenLastCalledWith('kit.setAiEnabled', { enabled: true });
  });

  it('leaves Use AI as it was, with a plain message, when the kit refuses the change', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mock({ 'kit.setAiEnabled': () => ({ ok: false }) });
    const user = userEvent.setup();
    render(<Settings />);
    const aiSwitch = await screen.findByRole('checkbox', { name: 'Use AI' });
    await user.click(aiSwitch);
    expect(await screen.findByRole('alert')).toHaveTextContent(AI_SAVE_FAILED);
    expect(aiSwitch).toBeChecked();
    expect(logged).toHaveBeenCalled();
  });

  it('shows Use AI as off, read-only with who can change it, to a person who is not an admin', async () => {
    const fn = mock({
      getSettings: () => ({ ...SAVED, sampleCount: 40, canEdit: false }),
      'kit.limits': () => ({ aiOn: false, usedTokens: 0, dailyLimit: 400000, resetsAt: '2026-11-29T00:00:00.000Z' }),
    });
    const user = userEvent.setup();
    render(<Settings />);
    const aiSwitch = await screen.findByRole('checkbox', { name: 'Use AI' });
    expect(aiSwitch).not.toBeChecked();
    expect(aiSwitch).toBeDisabled();
    expect(
      screen.getByText(
        'Off. Nothing is sent. New requests are saved and checked by themselves once AI is back on. Only a Jira admin can change this.',
      ),
    ).toBeInTheDocument();
    await user.click(aiSwitch);
    expect(aiSwitch).not.toBeChecked();
    expect(fn.mock.calls.map(([key]) => key)).not.toContain('kit.setAiEnabled');
  });

  it('marks the Use AI switch "View only" for a person who is not an admin, and never for an admin', async () => {
    mock({ getSettings: () => ({ ...SAVED, sampleCount: 40, canEdit: false }) });
    render(<Settings />);
    await screen.findByRole('checkbox', { name: 'Use AI' });
    expect(screen.getByTestId('dz-ai-view-only')).toHaveTextContent('View only');
    cleanup();

    mock();
    render(<Settings />);
    await screen.findByRole('checkbox', { name: 'Use AI' });
    expect(screen.queryByTestId('dz-ai-view-only')).toBeNull();
  });

  it('puts the project, the rules and the products in one card, with one "Service project" on the page', async () => {
    mock();
    render(<Settings />);
    await screen.findByLabelText('Service project');
    expect(screen.getAllByText('Service project')).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
      'What On Notice checks',
      'Your data',
      'Sample data',
    ]);
  });

  it('disables the Use AI switch with a plain note when its state cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mock({
      'kit.limits': () => {
        throw new Error('raw: no such function');
      },
    });
    render(<Settings />);
    expect(await screen.findByRole('checkbox', { name: 'Use AI' })).toBeDisabled();
    expect(screen.getByText('On Notice could not read this setting right now.')).toBeInTheDocument();
  });

  it('removes sample data after a confirmation and shows the counts', async () => {
    const fn = mock({ removeSampleData: () => ({ removed: 40, cases: 6 }) });
    const user = userEvent.setup();
    render(<Settings />);
    await user.click(await screen.findByRole('button', { name: 'Remove sample data' }));
    expect(fn).not.toHaveBeenCalledWith('removeSampleData', undefined);
    expect(screen.getByText('Remove the 40 sample requests and any cases made from them?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Yes, remove them' }));
    expect(await screen.findByText('Removed 40 sample requests and 6 cases.')).toBeInTheDocument();
    expect(screen.getByText('No sample data on this site.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove sample data' })).toBeDisabled();
  });

  it('adds sample data with progress, then refreshes the count', async () => {
    let count = 0;
    mock({
      getSettings: () => ({ ...SAVED, sampleCount: count, canEdit: true }),
      addSampleData: () => ({ jobId: 'seed-1' }),
      'kit.getJob': () => {
        count = 40;
        return { status: 'done', step: 1, total: 1, message: '' };
      },
    });
    const user = userEvent.setup();
    render(<Settings />);
    expect(await screen.findByText('No sample data on this site.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add sample data' }));
    expect(await screen.findByText('Sample data added.')).toBeInTheDocument();
    expect(await screen.findByText('40 sample requests on this site.')).toBeInTheDocument();
  });

  it('asks for a saved project before adding sample data', async () => {
    mock({ getSettings: () => ({ ...SAVED, projectKey: null, sampleCount: 0, canEdit: true }) });
    render(<Settings />);
    expect(await screen.findByRole('button', { name: 'Add sample data' })).toBeDisabled();
    expect(screen.getByText('Pick and save a service project to add sample data.')).toBeInTheDocument();
    expect(screen.getByTestId('dz-disclosure')).toHaveTextContent('The text of requests and comments in the project you pick goes to Anthropic');
  });

  it('shows every control read-only to a person who is not an admin', async () => {
    const fn = mock({ getSettings: () => ({ ...SAVED, sampleCount: 40, canEdit: false }) });
    const user = userEvent.setup();
    render(<Settings />);
    expect(await screen.findByTestId('dz-read-only')).toHaveTextContent(READ_ONLY_MESSAGE);
    // The values stay visible.
    expect(screen.getByLabelText('Service project')).toHaveValue('SUP');
    for (const label of ['Service project', 'Reporting rules', 'Product type', 'Time zone']) {
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    expect(screen.getByLabelText('Products and nicknames')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add sample data' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove sample data' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'Use AI' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Advanced' }));
    for (const radio of screen.getAllByRole('radio')) expect(radio).toBeDisabled();
    expect(fn).not.toHaveBeenCalledWith('saveSettings', expect.anything());
  });

  it('stays read-only when the answer does not say the person can edit', async () => {
    mock({ getSettings: () => ({ ...SAVED, sampleCount: 0 }) });
    render(<Settings />);
    expect(await screen.findByTestId('dz-read-only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save settings' })).toBeDisabled();
  });

  it('shows no read-only note to an admin', async () => {
    mock();
    render(<Settings />);
    expect(await screen.findByLabelText('Service project')).toBeEnabled();
    expect(screen.queryByTestId('dz-read-only')).toBeNull();
  });
});

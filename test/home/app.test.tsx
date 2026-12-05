// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App, TAB_STORAGE_KEY } from '../../static/home/src/App';
import { api } from '../../static/home/src/api';
import { fakeBridge } from '../../src/kit/testing';
import { LIMITS_LINE } from '../../src/brand';

const TAB_NAMES = ['Cases', 'Sweep', 'Check quality', 'Settings'];

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe('home page shell', () => {
  it('shows the four tabs in order, with Cases selected by default', async () => {
    render(<App />);
    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((t) => t.textContent)).toEqual(TAB_NAMES);
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true');
    // The lazy Cases slot shows its skeleton in the final layout.
    await waitFor(() => expect(document.querySelector('[data-page="cases"] [data-layout="table"]')).not.toBeNull());
  });

  it('switches tabs and remembers the last one', async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole('tab', { name: 'Sweep' }));
    expect(screen.getByRole('tab', { name: 'Sweep' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Cases' })).toHaveAttribute('aria-selected', 'false');
    await waitFor(() => expect(document.querySelector('[data-page="sweep"] [data-layout="cards"]')).not.toBeNull());
    expect(window.localStorage.getItem(TAB_STORAGE_KEY)).toBe('sweep');

    await user.click(screen.getByRole('tab', { name: 'Check quality' }));
    expect(window.localStorage.getItem(TAB_STORAGE_KEY)).toBe('quality');
  });

  // Live on a fresh install (2026-12-04): Cases kept "No possible cases yet" after a Sweep found 6.
  it('reloads the cases each time the Cases tab opens', async () => {
    const list = vi.spyOn(api, 'listCases').mockResolvedValue({ ok: true, data: [] } as never);
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(list).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole('tab', { name: 'Sweep' }));
    await user.click(screen.getByRole('tab', { name: 'Cases' }));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    list.mockRestore();
  });

  it('opens on the remembered tab', async () => {
    window.localStorage.setItem(TAB_STORAGE_KEY, 'settings');
    render(<App />);
    expect(screen.getByRole('tab', { name: 'Settings' })).toHaveAttribute('aria-selected', 'true');
    await waitFor(() => expect(document.querySelector('[data-page="settings"] [data-layout="detail"]')).not.toBeNull());
  });

  it('ignores a saved value that is not a tab', () => {
    window.localStorage.setItem(TAB_STORAGE_KEY, 'nonsense');
    render(<App />);
    expect(screen.getByRole('tab', { name: 'Cases' })).toHaveAttribute('aria-selected', 'true');
  });

  it('still works when storage throws on read and write', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage blocked');
    });
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByRole('tab', { name: 'Cases' })).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('tab', { name: 'Check quality' }));
    expect(screen.getByRole('tab', { name: 'Check quality' })).toHaveAttribute('aria-selected', 'true');
  });

  it('shows the limits line as the footer on every tab', async () => {
    const user = userEvent.setup();
    render(<App />);
    for (const name of TAB_NAMES) {
      await user.click(screen.getByRole('tab', { name }));
      const footer = screen.getByTestId('dz-footer');
      expect(footer).toHaveTextContent(LIMITS_LINE);
    }
  });

  it('shows today’s AI use under it in plain words: a share and a local time, no "tokens" and no "UTC"', async () => {
    fakeBridge.setInvoke(async (key) => (key === 'kit.limits' ? { aiOn: true, usedTokens: 12_400, dailyLimit: 400_000, resetsAt: '2026-12-18T00:00:00.000Z' } : []));
    render(<App />);
    // The time is on the viewer's clock, so the hour depends on where the test runs.
    expect(await screen.findByTestId('dz-usage-line')).toHaveTextContent(/^AI used today: 3% of today's limit\. Resets at \d{1,2}:\d{2} [ap]m\.$/);
    expect(screen.getByTestId('dz-footer')).not.toHaveTextContent(/token|UTC/i);
    expect(screen.queryByTestId('kit-limits-line')).toBeNull();
  });
});

describe('api wrappers', () => {
  afterEach(() => {
    fakeBridge.setInvoke(async () => {
      throw new Error('invoke not mocked');
    });
  });

  it('returns the data when the resolver answers', async () => {
    const invokeMock = vi.fn(async () => [{ key: 'SUP', name: 'Support' }]);
    fakeBridge.setInvoke(invokeMock);
    const result = await api.listProjects();
    expect(result).toEqual({ ok: true, data: [{ key: 'SUP', name: 'Support' }] });
    expect(invokeMock).toHaveBeenCalledWith('listProjects', undefined);
  });

  it('passes the payload through', async () => {
    const invokeMock = vi.fn(async () => []);
    fakeBridge.setInvoke(invokeMock);
    await api.listCases({ filter: 'open' });
    expect(invokeMock).toHaveBeenCalledWith('listCases', { filter: 'open' });
  });

  it('logs the raw error and returns an error result instead of throwing', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const boom = new Error('resolver exploded');
    fakeBridge.setInvoke(async () => {
      throw boom;
    });
    const result = await api.getQuality();
    expect(result).toEqual({ ok: false, error: 'error' });
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('getQuality'), boom);
  });
});

// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App, TAB_STORAGE_KEY } from '../../static/home/src/App';
import { api } from '../../static/home/src/api';
import { setInvoke } from '../../static/shared/invoke';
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
    // The lazy Cases slot resolves to the kit loading state in its final layout.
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
});

describe('api wrappers', () => {
  afterEach(() => {
    setInvoke(async () => {
      throw new Error('invoke not mocked');
    });
  });

  it('returns the data when the resolver answers', async () => {
    const invokeMock = vi.fn(async () => [{ key: 'SUP', name: 'Support' }]);
    setInvoke(invokeMock);
    const result = await api.listProjects();
    expect(result).toEqual({ ok: true, data: [{ key: 'SUP', name: 'Support' }] });
    expect(invokeMock).toHaveBeenCalledWith('listProjects', undefined);
  });

  it('passes the payload through', async () => {
    const invokeMock = vi.fn(async () => []);
    setInvoke(invokeMock);
    await api.listCases({ filter: 'open' });
    expect(invokeMock).toHaveBeenCalledWith('listCases', { filter: 'open' });
  });

  it('logs the raw error and returns an error result instead of throwing', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const boom = new Error('resolver exploded');
    setInvoke(async () => {
      throw boom;
    });
    const result = await api.getQuality();
    expect(result).toEqual({ ok: false, error: 'error' });
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('getQuality'), boom);
  });
});

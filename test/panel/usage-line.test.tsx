// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
// The AI usage line in the footer of both screens (static/shared/UsageLine.tsx): plain words
// in place of the kit's "sample tokens" and "midnight UTC".
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { UsageLine, resetTime, usageText, usedShare } from '../../static/shared/UsageLine';
import { fakeBridge } from '../../src/kit/testing';

afterEach(cleanup);

const LIMIT = 400_000;
const MIDNIGHT_UTC = '2026-12-18T00:00:00.000Z';
const answer = (usedTokens: number, more: Record<string, unknown> = {}) => ({ aiOn: true, usedTokens, dailyLimit: LIMIT, resetsAt: MIDNIGHT_UTC, ...more });

describe('usedShare', () => {
  it.each([
    [0, '0%'],
    [-5, '0%'],
    [1, 'less than 1%'],
    [3_999, 'less than 1%'],
    [4_000, '1%'],
    [12_400, '3%'],
    [200_000, '50%'],
    // Rounded down: it never claims the limit is reached before it is.
    [399_999, '99%'],
    [400_000, '100%'],
    [450_000, '100%'],
  ])('%i of 400,000 reads "%s"', (used, text) => {
    expect(usedShare(used, LIMIT)).toBe(text);
  });
});

describe('resetTime', () => {
  it('shows the reset on the viewer’s clock, not in UTC', () => {
    expect(resetTime(MIDNIGHT_UTC, 'America/New_York')).toBe('7:00 pm');
    expect(resetTime(MIDNIGHT_UTC, 'America/Los_Angeles')).toBe('4:00 pm');
    expect(resetTime(MIDNIGHT_UTC, 'Europe/Berlin')).toBe('1:00 am');
    expect(resetTime(MIDNIGHT_UTC, 'UTC')).toBe('12:00 am');
  });

  it('is empty when the time cannot be read, so the sentence can leave it out', () => {
    expect(resetTime(null, 'America/New_York')).toBe('');
    expect(resetTime('not a time', 'America/New_York')).toBe('');
    expect(resetTime(MIDNIGHT_UTC, 'Not/AZone')).toBe('');
  });
});

describe('usageText', () => {
  it('is in plain words, with no "tokens" and no "UTC"', () => {
    const text = usageText({ usedTokens: 12_400, dailyLimit: LIMIT, resetsAt: MIDNIGHT_UTC }, 'America/New_York');
    expect(text).toBe("AI used today: 3% of today's limit. Resets at 7:00 pm.");
    expect(text).not.toMatch(/token|UTC/i);
  });

  it('leaves the reset time out when the kit did not send one', () => {
    expect(usageText({ usedTokens: 12_400, dailyLimit: LIMIT, resetsAt: null }, 'America/New_York')).toBe("AI used today: 3% of today's limit.");
  });
});

describe('UsageLine', () => {
  it('reads kit.limits and shows the sentence', async () => {
    const asked: string[] = [];
    fakeBridge.setInvoke(async (key) => {
      asked.push(key);
      return answer(12_400);
    });
    render(<UsageLine timeZone="America/New_York" />);
    expect(await screen.findByTestId('dz-usage-line')).toHaveTextContent("AI used today: 3% of today's limit. Resets at 7:00 pm.");
    expect(asked).toEqual(['kit.limits']);
  });

  it('says 100% at the limit', async () => {
    fakeBridge.setInvoke(async () => answer(LIMIT));
    render(<UsageLine timeZone="America/New_York" />);
    expect(await screen.findByTestId('dz-usage-line')).toHaveTextContent("AI used today: 100% of today's limit. Resets at 7:00 pm.");
  });

  it('holds its height while loading, so the footer does not move when the text lands', () => {
    fakeBridge.setInvoke(() => new Promise(() => undefined));
    const { container } = render(<UsageLine />);
    expect(screen.queryByTestId('dz-usage-line')).toBeNull();
    expect((container.firstElementChild as HTMLElement).style.minHeight).toBe('16px');
    expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true');
  });

  it('says AI is off in plain words, with no console line, when a site admin turned it off', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fakeBridge.setInvoke(async () => ({ aiOn: false, usedTokens: 0, dailyLimit: LIMIT }));
    render(<UsageLine />);
    expect(await screen.findByTestId('dz-usage-line')).toHaveTextContent(/^AI is turned off for this site\.$/);
    expect(logged).not.toHaveBeenCalled();
  });

  it.each([
    ['the answer has the wrong shape', { used: 5 }],
    ['there is no answer', null],
    ['the daily limit is zero', { aiOn: true, usedTokens: 5, dailyLimit: 0 }],
  ])('shows nothing, and logs, when %s', async (_what, reply) => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fakeBridge.setInvoke(async () => reply);
    const { container } = render(<UsageLine />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    // A wrong shape is a bug worth a console line.
    expect(logged).toHaveBeenCalled();
  });

  it('shows nothing, and keeps the raw error off the screen, when the lookup fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fakeBridge.setInvoke(async () => {
      throw new Error('this text must never reach the screen');
    });
    const { container } = render(<UsageLine />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(document.body).not.toHaveTextContent('this text must never reach the screen');
    expect(logged).toHaveBeenCalled();
  });
});

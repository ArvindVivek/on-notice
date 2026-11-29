// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { DETAIL_COLORS, DETAIL_NAMES, themeCss } from '../../static/home/src/theme';
import { ASK_FIRST, REQUESTER_TEXT, writerIsPatient } from '../../static/panel/src/components/DetailCards';
import { H1, H2, H3, H3_ASKED, SAM } from '../../static/panel/src/dev/fixtures';
import { mountPanel, readPanelCss, resetPanel, withBody } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from fakeBridge.setInvoke.

afterEach(resetPanel);

const card = (k: string) => screen.getByTestId(`dz-detail-${k}`);
const markMissing = (k: string) => screen.getByTestId(`dz-mark-missing-${k}`);

describe('the four detail cards', () => {
  it('shows one card per detail, in order, each tagged with its own color', async () => {
    mountPanel(H1);
    const cards = within(await screen.findByTestId('dz-details')).getAllByRole('article');
    expect(cards.map((c) => c.getAttribute('data-detail'))).toEqual(['patient', 'reporter', 'reaction', 'product']);
    expect(cards.map((c) => c.getAttribute('aria-label'))).toEqual(['Patient', 'Reporter', 'Reaction', 'Product']);
    expect(cards.every((c) => c.getAttribute('data-state') === 'found')).toBe(true);
  });

  it('gives each detail its own color token, with a light and a dark value', () => {
    const css = themeCss();
    const panelCss = readPanelCss();
    const seen = new Set<string>();
    for (const name of DETAIL_NAMES) {
      const { light, dark } = DETAIL_COLORS[name];
      // Light is the default; dark is its own block with its own values.
      expect(css).toContain(`--dz-${name}-fg: ${light.fg}`);
      expect(css).toContain(`--dz-${name}-bg: ${light.bg}`);
      expect(css).toContain(`--dz-${name}-fg: ${dark.fg}`);
      expect(css).toContain(`--dz-${name}-bg: ${dark.bg}`);
      expect(dark.fg).not.toBe(light.fg);
      expect(dark.bg).not.toBe(light.bg);
      seen.add(light.fg).add(dark.fg);
      // The stylesheet maps the card (and its highlight in the messages) to that token.
      const rule = new RegExp(`\\[data-detail='${name}'\\],\\s*\\[data-kind='${name}'\\]\\s*\\{[^}]*--d-fg: var\\(--dz-${name}-fg\\);[^}]*--d-bg: var\\(--dz-${name}-bg\\);`);
      expect(panelCss).toMatch(rule);
    }
    // Four details, two modes: eight different text colors.
    expect(seen.size).toBe(8);
  });

  it('puts the theme on the page with the panel, so the tokens resolve', async () => {
    mountPanel(H1);
    await screen.findByTestId('dz-case');
    const sheet = screen.getByTestId('dz-panel').querySelector('style');
    expect(sheet?.textContent).toBe(themeCss());
  });

  it('shows the exact words the customer wrote, and where they are', async () => {
    mountPanel(H1);
    await screen.findByTestId('dz-case');
    expect(within(card('patient')).getByText('“my husband, 64”')).toBeInTheDocument();
    expect(within(card('patient')).getByRole('button', { name: /message 2/i })).toBeInTheDocument();
    expect(card('patient')).toHaveTextContent('Thu, Dec 3, 2026, 10:14 am');
    expect(within(card('reaction')).getByText('“woke up with hives all over”')).toBeInTheDocument();
    expect(within(card('product')).getByText('“the gummies”')).toBeInTheDocument();
  });

  it('draws a quote that wraps as one block, not one chip per line', async () => {
    mountPanel(H1);
    await screen.findByTestId('dz-case');
    // One highlight per quote in the markup: the whole quote, quotation marks included.
    const marks = card('reaction').querySelectorAll('.dz-quote mark.dz-hl');
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent('“woke up with hives all over”');
    // An inline highlight paints each wrapped line as its own rounded chip. A block is one shape.
    const rule = /\.dz-quote \.dz-hl \{([^}]*)\}/.exec(readPanelCss())?.[1] ?? '';
    expect(rule).toMatch(/display: block;/);
    // As wide as its words and no wider, so a short quote does not fill the card.
    expect(rule).toMatch(/width: fit-content;/);
    expect(rule).toMatch(/max-width: 100%;/);
  });

  it('names the customer as the reporter when nobody else is named, without inventing a quote', async () => {
    mountPanel(H1);
    await screen.findByTestId('dz-case');
    expect(card('reporter')).toHaveTextContent(REQUESTER_TEXT);
    expect(card('reporter').querySelector('.dz-quote')).toBeNull();
  });

  it('names the customer as the patient when they write about themself, and keeps their words as the evidence', async () => {
    mountPanel(H2);
    await screen.findByTestId('dz-case');
    // A person, not a quote on its own: "I'm 29" says who only once you know who wrote it.
    expect(card('patient')).toHaveTextContent(REQUESTER_TEXT);
    const quote = card('patient').querySelector('.dz-quote mark');
    expect(quote).toHaveTextContent("“I'm 29”");
    expect(quote).toHaveAttribute('data-kind', 'patient');
    // The plain words come first, the customer's words second.
    expect(card('patient').querySelector('.dz-detail-text + .dz-quote')).not.toBeNull();
    expect(within(card('patient')).getByRole('button', { name: /message 1/i })).toBeInTheDocument();
  });

  it('shows only the quote when the patient is somebody else', async () => {
    mountPanel(H1);
    await screen.findByTestId('dz-case');
    expect(card('patient')).not.toHaveTextContent(REQUESTER_TEXT);
    expect(card('patient').querySelector('.dz-detail-text')).toBeNull();
  });

  it.each([
    ["I'm 29", 'customer', true],
    ['I am 41 and pregnant', 'customer', true],
    ['i’m 67', 'customer', true],
    // Somebody else is named, or the words are not the customer's own.
    ['my husband, 64', 'customer', false],
    ['My daughter (9)', 'customer', false],
    ["it's my husband", 'customer', false],
    ['I gave my son two', 'customer', false],
    ['In her 60s', 'customer', false],
    ["I'm 29", 'agent', false],
    ["I'm 29", undefined, false],
  ])('writerIsPatient(%j, %s) is %s', (quote, role, expected) => {
    expect(writerIsPatient(quote, role)).toBe(expected);
  });

  it('says where it looked when a detail is not found', async () => {
    mountPanel(H3);
    await screen.findByTestId('dz-case');
    expect(card('reaction')).toHaveAttribute('data-state', 'not-found-yet');
    expect(card('reaction')).toHaveTextContent('Not found yet');
    expect(card('reaction')).toHaveTextContent('Looked in: description');
  });
});

describe('"Mark confirmed missing"', () => {
  it('is disabled until a follow-up is logged, and says why', async () => {
    const { api, user } = mountPanel(H3);
    await screen.findByTestId('dz-case');
    const button = markMissing('reaction');
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent('Mark confirmed missing');
    // A screen reader hears the reason with the button.
    expect(button).toHaveAccessibleDescription(ASK_FIRST);
    // A disabled button takes no hover or focus, so the wrapper carries the tooltip.
    const why = screen.getByTestId('dz-mark-missing-why-reaction');
    expect(why).toHaveAttribute('tabindex', '0');

    await user.click(button);
    expect(api.calls.some((c) => c.method === 'confirmMissing')).toBe(false);
    expect(card('reaction')).toHaveAttribute('data-state', 'not-found-yet');
  });

  it('shows the reason in a tooltip on hover', async () => {
    const { user } = mountPanel(H3);
    await screen.findByTestId('dz-case');
    expect(document.querySelector('.Tooltip')).toBeNull();
    await user.hover(screen.getByTestId('dz-mark-missing-why-reaction'));
    await waitFor(() => expect(document.querySelector('.Tooltip')).toHaveTextContent(ASK_FIRST));
  });

  it('stays locked when the follow-up asked for a different detail', async () => {
    const asked = withBody(H3, { followUps: [{ at: '2026-12-08T14:02:00.000Z', byAccountId: SAM, commentId: '10466', askedFor: ['patient'] }] });
    mountPanel(asked);
    await screen.findByTestId('dz-case');
    expect(markMissing('reaction')).toBeDisabled();
  });

  it('unlocks once a follow-up asked for that detail, and records who confirmed it', async () => {
    const { api, user } = mountPanel(H3_ASKED);
    await screen.findByTestId('dz-case');
    const button = markMissing('reaction');
    expect(button).toBeEnabled();
    expect(button).not.toHaveAccessibleDescription();
    expect(screen.queryByTestId('dz-mark-missing-why-reaction')).toBeNull();

    await user.click(button);
    await waitFor(() => expect(card('reaction')).toHaveAttribute('data-state', 'confirmed-missing'));
    expect(api.calls.filter((c) => c.method === 'confirmMissing').map((c) => c.payload)).toEqual([{ issueKey: 'SUP-142', detail: 'reaction' }]);
    expect(card('reaction')).toHaveTextContent('Confirmed missing');
    expect(card('reaction')).toHaveTextContent('By you');
    expect(card('reaction')).toHaveTextContent('Thu, Dec 17, 2026, 2:05 pm');
    expect(screen.queryByTestId('dz-mark-missing-reaction')).toBeNull();
  });

  it('shows a plain message, never the raw error, when saving fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { user } = mountPanel(H3_ASKED, { failOn: ['confirmMissing'] });
    await screen.findByTestId('dz-case');
    await user.click(markMissing('reaction'));
    expect(await within(card('reaction')).findByRole('alert')).toHaveTextContent('That was not saved. Try again.');
    expect(card('reaction')).toHaveAttribute('data-state', 'not-found-yet');
    expect(document.body).not.toHaveTextContent('this text must never reach the screen');
    expect(logged).toHaveBeenCalled();
  });

  it('offers a draft reply from the card that is missing', async () => {
    const { api, user } = mountPanel(H3);
    await screen.findByTestId('dz-case');
    await user.click(screen.getByTestId('dz-draft-reaction'));
    const box = await screen.findByTestId('dz-reply-text');
    expect((box as HTMLTextAreaElement).value).not.toBe('');
    expect(api.calls.filter((c) => c.method === 'draftReply')).toHaveLength(1);
  });
});

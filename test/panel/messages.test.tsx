// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import type { PanelView } from '../../src/domain/api';
import { normalize, verify } from '../../src/domain/quotes';
import type { Segment } from '../../src/domain/types';
import { EU, H1, H2, H3, LATE } from '../../static/panel/src/dev/fixtures';
import { highlight, marksFor, quoteRange, type Mark } from '../../static/panel/src/highlight';
import { bodyOf, mountPanel, resetPanel, withDisfigurementSuggestion } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from fakeBridge.setInvoke.

afterEach(resetPanel);

const CASES: [string, PanelView][] = [
  ['H1', H1],
  ['H2', H2],
  ['H3', H3],
  ['late', LATE],
  ['EU', EU],
];

/**
 * A made-up request whose quotes sit inside one another, to check the layering. No fixture has
 * three quotes on the same words: the real extract quotes an age ("I'm 29"), not a body part
 * inside the reaction.
 */
const LAYERED_TEXT = 'My son, 16, had a seizure after Pollenward and was kept in the hospital for two nights.';
const LAYERED: PanelView = (() => {
  const body = bodyOf(H2);
  const [message] = H2.segments;
  if (!message) throw new Error('H2 has no message');
  const longest = 'My son, 16, had a seizure after Pollenward and was kept in the hospital for two nights';
  return {
    ...H2,
    segments: [{ ...message, text: LAYERED_TEXT }],
    body: {
      ...body,
      details: {
        ...body.details,
        patient: { ...body.details.patient, quote: 'My son, 16' },
        reaction: { ...body.details.reaction, quote: 'My son, 16, had a seizure' },
        product: { ...body.details.product, quote: 'Pollenward' },
      },
      reactions: [{ term: 'seizure', quote: 'My son, 16, had a seizure', segmentId: message.id }],
      seriousness: { suggested: [{ criterion: 'hospitalization', quote: longest, segmentId: message.id }], decided: null },
      reporterView: null,
      screenQuotes: [{ segmentId: message.id, text: longest }],
    },
  };
})();

const asSegment = (s: PanelView['segments'][number]): Segment => ({ id: s.id, text: s.text, authorRole: 'customer', createdAt: s.createdAt });
const segmentOf = (view: PanelView, id: string) => {
  const found = view.segments.find((s) => s.id === id);
  if (!found) throw new Error(`No message ${id}`);
  return found;
};

describe('quote highlights use the verify offsets', () => {
  it.each(CASES)('%s: every mark sits exactly where verify says the quote is', (_name, view) => {
    const marks = marksFor(bodyOf(view));
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      const segment = segmentOf(view, mark.segmentId);
      const checked = verify(mark.quote, asSegment(segment));
      expect(checked.ok).toBe(true);
      if (!checked.ok) continue;
      expect(quoteRange(mark.quote, segment)).toEqual({ start: checked.start, end: checked.end });
      // The marked words are the customer's own, from the original text.
      expect(normalize(segment.text.slice(checked.start, checked.end))).toBe(normalize(mark.quote));
    }
  });

  it.each(CASES)('%s: the pieces add back up to the message, letter for letter', (_name, view) => {
    const marks = marksFor(bodyOf(view));
    for (const segment of view.segments) {
      expect(highlight(segment, marks).map((p) => p.text).join('')).toBe(segment.text);
    }
  });

  it('follows verify through curly quotes and extra spaces, where a plain search would miss', () => {
    const segment = { id: 'desc', text: 'After the  serum’s  first night my cheek swelled.' };
    const quote = "the serum's first night";
    expect(segment.text.indexOf(quote)).toBe(-1);
    const range = quoteRange(quote, segment);
    expect(range).toEqual({ start: 6, end: 31 });
    const pieces = highlight(segment, [{ kind: 'product', segmentId: 'desc', quote }]);
    expect(pieces).toEqual([
      { text: 'After ', fill: null, under: [] },
      { text: 'the  serum’s  first night', fill: 'product', under: [] },
      { text: ' my cheek swelled.', fill: null, under: [] },
    ]);
  });

  it('does not mark a quote that fails verify, or one from another message', () => {
    const segment = { id: 'desc', text: 'The box arrived late.' };
    const marks: Mark[] = [
      { kind: 'reaction', segmentId: 'desc', quote: 'gave me a rash' },
      { kind: 'product', segmentId: '10412', quote: 'The box' },
    ];
    expect(quoteRange('gave me a rash', segment)).toBeNull();
    expect(highlight(segment, marks)).toEqual([{ text: 'The box arrived late.', fill: null, under: [] }]);
  });

  it('fills the shorter quote where quotes overlap, and keeps the longer ones as underlines', () => {
    const [segment] = LAYERED.segments;
    if (!segment) throw new Error('The layered view has no message');
    const marked = highlight(segment, marksFor(bodyOf(LAYERED))).filter((p) => p.fill !== null || p.under.length > 0);
    expect(marked).toEqual([
      { text: 'My son, 16', fill: 'patient', under: ['reaction', 'serious'] },
      { text: ', had a seizure', fill: 'reaction', under: ['serious'] },
      { text: ' after ', fill: null, under: ['serious'] },
      { text: 'Pollenward', fill: 'product', under: ['serious'] },
      { text: ' and was kept in the hospital for two nights', fill: null, under: ['serious'] },
    ]);
  });

  it('marks H2 the way the real extract quotes it: the age is the patient, apart from the reaction', () => {
    const [segment] = H2.segments;
    if (!segment) throw new Error('H2 has no message');
    const marked = highlight(segment, marksFor(bodyOf(H2))).filter((p) => p.fill !== null || p.under.length > 0);
    expect(marked).toEqual([
      { text: "I'm sure it's unrelated", fill: 'view', under: [] },
      { text: 'the serum', fill: 'product', under: [] },
      // No seriousness underline: the real extract gives H2 no seriousness hint (live check, Nov 28).
      { text: 'my cheek blistered and swelled shut', fill: 'reaction', under: [] },
      { text: "I'm 29", fill: 'patient', under: [] },
    ]);
  });

  it('keeps a real overlap in H3: the patient sits inside the words behind the seriousness cue', () => {
    const [segment] = H3.segments;
    if (!segment) throw new Error('H3 has no message');
    const marked = highlight(segment, marksFor(bodyOf(H3))).filter((p) => p.fill !== null || p.under.length > 0);
    expect(marked).toEqual([
      { text: 'My father', fill: 'patient', under: ['serious'] },
      { text: ' died last week', fill: null, under: ['serious'] },
      { text: 'Pollenward', fill: 'product', under: [] },
    ]);
  });

  it('never gives the reporter a mark when the reporter is the customer who wrote in', () => {
    for (const [, view] of CASES) expect(marksFor(bodyOf(view)).some((m) => m.kind === 'reporter')).toBe(false);
  });
});

describe('the Messages drawer', () => {
  async function open(view: PanelView) {
    const mounted = mountPanel(view);
    await screen.findByTestId('dz-case');
    await mounted.user.click(screen.getByTestId('dz-toggle-messages'));
    return { ...mounted, drawer: screen.getByTestId('dz-messages') };
  }

  it('is closed at first, and the toggle says what it will do', async () => {
    const { user } = mountPanel(H1);
    await screen.findByTestId('dz-case');
    const toggle = screen.getByTestId('dz-toggle-messages');
    expect(screen.queryByTestId('dz-messages')).toBeNull();
    expect(toggle).toHaveTextContent('View messages');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);
    expect(screen.getByTestId('dz-messages')).toBeInTheDocument();
    expect(toggle).toHaveTextContent('Hide messages');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle.getAttribute('aria-controls')).toBe(screen.getByTestId('dz-messages').id);

    await user.click(toggle);
    expect(screen.queryByTestId('dz-messages')).toBeNull();
  });

  it('marks the quoted words in each detail color, in the original text', async () => {
    const { drawer } = await open(withDisfigurementSuggestion(H2));
    const message = within(drawer).getByTestId('dz-message-desc');
    const marks = [...message.querySelectorAll('mark.dz-hl')];
    expect(marks.map((m) => [m.getAttribute('data-kind'), m.textContent])).toEqual([
      ['view', "I'm sure it's unrelated"],
      ['product', 'the serum'],
      ['reaction', 'my cheek blistered and swelled shut'],
      ['patient', "I'm 29"],
    ]);
    expect(marks[2]).toHaveAttribute('data-under', 'serious');
    expect(marks[2]).toHaveAttribute('title', 'Reaction, seriousness cue');
    // The message itself is untouched: the marks only wrap it.
    expect(message.querySelector('.dz-message-text')?.textContent).toBe(H2.segments[0]?.text);
  });

  it('layers three overlapping quotes: the shortest fills, the longer ones are named and underlined', async () => {
    const { drawer } = await open(LAYERED);
    const message = within(drawer).getByTestId('dz-message-desc');
    const marks = [...message.querySelectorAll('mark.dz-hl')];
    expect(marks.map((m) => [m.getAttribute('data-kind'), m.textContent])).toEqual([
      ['patient', 'My son, 16'],
      ['reaction', ', had a seizure'],
      ['product', 'Pollenward'],
    ]);
    expect(marks[0]).toHaveAttribute('data-under', 'reaction serious');
    expect(marks[0]).toHaveAttribute('title', 'Patient, reaction, seriousness cue');
    expect(marks[1]).toHaveAttribute('data-under', 'serious');
    // Words only the longest quote covers carry its underline and no fill.
    const underlined = [...message.querySelectorAll('span[data-under]')];
    expect(underlined.map((s) => [s.getAttribute('data-under'), s.textContent, s.getAttribute('title')])).toEqual([
      ['serious', ' after ', 'Seriousness cue'],
      ['serious', ' and was kept in the hospital for two nights', 'Seriousness cue'],
    ]);
    expect(message.querySelector('.dz-message-text')?.textContent).toBe(LAYERED_TEXT);
  });

  it('explains the colors that are in use, and only those', async () => {
    const chipsOf = (drawer: HTMLElement) => [...drawer.querySelectorAll('.dz-chip')].map((c) => [c.getAttribute('data-kind'), c.textContent]);
    const plain = await open(H2);
    // H2 has no seriousness cue, so no chip for one.
    expect(chipsOf(plain.drawer)).toEqual([
      ['patient', 'Patient'],
      ['reaction', 'Reaction'],
      ['product', 'Product'],
      ['view', "Customer's view"],
    ]);
    plain.unmount();

    const cued = await open(withDisfigurementSuggestion(H2));
    expect(chipsOf(cued.drawer)).toEqual([
      ['patient', 'Patient'],
      ['reaction', 'Reaction'],
      ['product', 'Product'],
      ['view', "Customer's view"],
      ['serious', 'Seriousness cue'],
    ]);
  });

  it('lists every message in order, with who wrote it and when, and says where day zero starts', async () => {
    const { drawer } = await open(H1);
    const items = within(drawer).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Message 1');
    expect(items[0]).toHaveTextContent('Wed, Dec 2, 2026, 4:41 pm');
    expect(items[0]).not.toHaveTextContent('Day zero');
    expect(items[1]).toHaveTextContent('Message 2');
    expect(items[1]).toHaveTextContent('Customer');
    expect(items[1]).toHaveTextContent('Thu, Dec 3, 2026, 10:14 am');
    expect(within(items[1] as HTMLElement).getByText('Day zero')).toHaveClass('dz-pill');
    // Each quote is marked in the message it came from.
    expect([...(items[0] as HTMLElement).querySelectorAll('mark')].map((m) => m.getAttribute('data-kind'))).toEqual(['product', 'reaction']);
    expect([...(items[1] as HTMLElement).querySelectorAll('mark')].map((m) => m.getAttribute('data-kind'))).toEqual(['patient']);
  });

  it('opens at the right message from a detail card and from the day zero line', async () => {
    const { user } = mountPanel(H1);
    await screen.findByTestId('dz-case');
    await user.click(within(screen.getByTestId('dz-detail-reaction')).getByRole('button', { name: /message 1/i }));
    expect(screen.getByTestId('dz-message-desc')).toHaveAttribute('data-focus');
    expect(screen.getByTestId('dz-message-desc')).toHaveFocus();

    await user.click(within(screen.getByTestId('dz-clock')).getByRole('button', { name: 'View message 2, where day zero starts' }));
    expect(screen.getByTestId('dz-message-10412')).toHaveAttribute('data-focus');
    expect(screen.getByTestId('dz-message-desc')).not.toHaveAttribute('data-focus');
  });
});

// @vitest-environment jsdom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import Cases from '../../static/home/src/pages/Cases';
import { CasesSkeleton, SweepSkeleton } from '../../static/home/src/components/Skeletons';
import { CASE_FILTERS, CASES_SUB, CASES_TITLE, REFUSAL_TEXT, SWEEP_STEPS, SWEEP_TITLE } from '../../static/home/src/pageText';
import { fakeBridge } from '../../src/kit/testing';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  fakeBridge.setInvoke(async () => {
    throw new Error('invoke not mocked');
  });
});

/** jsdom lays nothing out, so a test says how tall the unseen words are and how tall one line is. */
function layout(height: () => number, line = '20px') {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => ({ height: height() }) as DOMRect);
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el, pseudo) => {
    const style = real(el, pseudo);
    return new Proxy(style, {
      get: (target, key) => {
        if (key === 'lineHeight') return line;
        const value: unknown = Reflect.get(target, key);
        return typeof value === 'function' ? (value as (...args: unknown[]) => unknown).bind(target) : value;
      },
    });
  });
}

const barsIn = (el: Element): HTMLElement[] => [...el.querySelectorAll<HTMLElement>('.dz-lines-bars > .dz-skel')];

describe('a skeleton keeps the room of the words it stands for', () => {
  it("lays out the page's own words unseen: CSS content, with no text a reader, a screen reader or a search could find", () => {
    render(<SweepSkeleton />);
    const skeleton = screen.getByRole('status', { name: 'Loading' });
    expect(skeleton).toHaveAttribute('aria-busy', 'true');
    // Every word of the head and the steps is there, in the class the page will show it in...
    const words = (selector: string) => [...skeleton.querySelectorAll(selector)].map((el) => el.getAttribute('data-text'));
    expect(words('.dz-page-title .dz-ghost')).toEqual([SWEEP_TITLE]);
    expect(words('.dz-step-title .dz-ghost')).toEqual(SWEEP_STEPS.map((s) => s.title));
    expect(words('.dz-step-text .dz-ghost')).toEqual(SWEEP_STEPS.map((s) => s.text));
    // ...and the slot under the title keeps room for each sentence the page can put there.
    expect(words('.dz-sub-stack > .dz-refusal .dz-ghost')).toEqual(Object.values(REFUSAL_TEXT));
    // ...but as an attribute only: there is no text node, and all of it is hidden from assistive technology.
    expect(skeleton.textContent).toBe('');
    expect(screen.queryByText(SWEEP_TITLE)).toBeNull();
    for (const ghost of skeleton.querySelectorAll('.dz-ghost')) expect(ghost.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('draws one bar for a line of words that fits', () => {
    layout(() => 20);
    render(<SweepSkeleton />);
    const title = document.querySelector('.dz-page-title') as HTMLElement;
    expect(barsIn(title)).toHaveLength(1);
    expect(barsIn(title)[0]?.style.width).toBe('100%');
  });

  it('draws one bar over each line the words wrap to, the last one shorter, and follows the width as it changes', () => {
    let height = 60;
    layout(() => height);
    const watchers: (() => void)[] = [];
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(onResize: () => void) {
          watchers.push(onResize);
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<SweepSkeleton />);
    const text = document.querySelector('.dz-step-text') as HTMLElement;
    expect(barsIn(text).map((bar) => bar.style.width)).toEqual(['100%', '100%', '60%']);
    // A wider page: the same words now take two lines.
    height = 40;
    act(() => {
      for (const onResize of watchers) onResize();
    });
    expect(barsIn(text).map((bar) => bar.style.width)).toEqual(['100%', '60%']);
  });
});

describe('the Cases skeleton App shows before the Cases code arrives', () => {
  it("has the page's title, sentence and filter, so the page that replaces it starts in the same place", () => {
    // The parts whose place and size static/home/scripts/skeletons.mjs measures on the built page.
    const parts = ['.dz-page-head > *', '.dz-page-head > div > *', '.dz-seg > button', '.dz-summary', '.dz-stat', '.dz-stat > *', '.dz-table-wrap'];
    const count = () => Object.fromEntries(parts.map((p) => [p, document.querySelectorAll(p).length]));

    const first = render(<CasesSkeleton />);
    const skeleton = screen.getByRole('status', { name: 'Loading' });
    expect(skeleton).toHaveAttribute('data-layout', 'table');
    expect(skeleton.querySelector('.dz-page-title .dz-ghost')).toHaveAttribute('data-text', CASES_TITLE);
    expect(skeleton.querySelector('.dz-page-sub .dz-ghost')).toHaveAttribute('data-text', CASES_SUB);
    // The filter is real buttons, so its own style sizes them, but off, unnamed and out of the tab order.
    const filter = [...skeleton.querySelectorAll<HTMLButtonElement>('.dz-seg > button')];
    expect(filter.map((b) => b.getAttribute('data-text'))).toEqual(CASE_FILTERS.map((f) => f.label));
    for (const button of filter) {
      expect(button).toBeDisabled();
      expect(button).toHaveAttribute('tabindex', '-1');
      expect(button.textContent).toBe('');
    }
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(skeleton.textContent).toBe('');
    const beforeCode = count();
    first.unmount();

    // The page itself, still waiting for its rows: its real head, then the same numbers and table bars.
    fakeBridge.setInvoke(() => new Promise(() => undefined));
    render(<Cases />);
    expect(screen.getByRole('heading', { name: CASES_TITLE })).toBeInTheDocument();
    expect(count()).toEqual(beforeCode);
  });
});

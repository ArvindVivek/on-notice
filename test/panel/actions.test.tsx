// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import type { PanelView } from '../../src/domain/api';
import { handoffText } from '../../src/domain/summary';
import type { Segment } from '../../src/domain/types';
import { stillOpen } from '../../static/panel/src/components/Actions';
import { H1, H1_CONFIRMED, H1_DECIDED, H2, H2_CLOSED, H3, H3_MISSING } from '../../static/panel/src/dev/fixtures';
import { bodyOf, mountPanel, readPanelCss, resetPanel } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from fakeBridge.setInvoke.

afterEach(resetPanel);

const RAW = 'this text must never reach the screen';

async function mount(...args: Parameters<typeof mountPanel>) {
  const mounted = mountPanel(...args);
  await screen.findByTestId('dz-case');
  return mounted;
}

function summaryOf(view: PanelView): string {
  const segments = view.segments.map((s) => ({ id: s.id, authorRole: s.authorRole, createdAt: s.createdAt, text: s.text }) as Segment);
  return handoffText(bodyOf(view), segments, view.caseRow?.issueKey ?? '', view.ruleText);
}

describe('"Confirm case"', () => {
  it('lists what is still open, in words', () => {
    expect(stillOpen(bodyOf(H1))).toEqual(['seriousness is decided']);
    expect(stillOpen(bodyOf(H3))).toEqual(['the reaction is found or confirmed missing', 'seriousness is decided']);
    expect(stillOpen(bodyOf(H3_MISSING))).toEqual(['seriousness is decided']);
    expect(stillOpen(bodyOf(H1_DECIDED))).toEqual([]);
  });

  it('stays locked, and says why, until the details and seriousness are settled', async () => {
    const { api, user } = await mount(H3);
    expect(screen.getByTestId('dz-confirm-case')).toBeDisabled();
    expect(screen.getByTestId('dz-confirm-needs')).toHaveTextContent('Confirm case unlocks once the reaction is found or confirmed missing and seriousness is decided.');
    await user.click(screen.getByTestId('dz-confirm-case'));
    expect(api.calls.some((c) => c.method === 'confirmCase')).toBe(false);
  });

  it('is a person’s decision: it records who confirmed, and the case becomes a record', async () => {
    const { api, user } = await mount(H1_DECIDED);
    expect(screen.queryByTestId('dz-confirm-needs')).toBeNull();
    await user.click(screen.getByTestId('dz-confirm-case'));

    await waitFor(() => expect(screen.getByTestId('dz-status')).toHaveTextContent('Confirmed by a person'));
    expect(api.calls.filter((c) => c.method === 'confirmCase').map((c) => c.payload)).toEqual([{ issueKey: 'SUP-140' }]);
    expect(screen.getByTestId('dz-clock')).toHaveTextContent('Confirmed by you on Thu, Dec 17, 2026, 2:05 pm.');
    expect(screen.queryByTestId('dz-confirm-case')).toBeNull();
    expect(screen.queryByTestId('dz-save-seriousness')).toBeNull();
    expect(screen.getByTestId('dz-seriousness')).toHaveAttribute('data-read-only');
    // The deadline is still on screen after confirming.
    expect(screen.getByTestId('dz-days-left')).toHaveTextContent('5 business days left');
  });

  it('shows a plain message, never the raw error, when confirming fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { user } = await mount(H1_DECIDED, { failOn: ['confirmCase'] });
    await user.click(screen.getByTestId('dz-confirm-case'));
    expect(await within(screen.getByTestId('dz-actions')).findByRole('alert')).toHaveTextContent('The case was not confirmed. Try again.');
    expect(screen.getByTestId('dz-status')).toHaveTextContent('Possible case');
    expect(document.body).not.toHaveTextContent(RAW);
    expect(logged).toHaveBeenCalled();
  });
});

describe('"Copy handoff summary"', () => {
  it('copies the backend summary and shows exactly what was copied', async () => {
    const { api, user } = await mount(H1);
    await user.click(screen.getByTestId('dz-copy-summary'));
    const summary = await screen.findByTestId('dz-summary');
    const expected = summaryOf(H1);
    expect(within(summary).getByRole('status')).toHaveTextContent('Copied. This is what is on your clipboard.');
    const box = within(summary).getByLabelText('Handoff summary') as HTMLTextAreaElement;
    expect(box.value).toBe(expected);
    expect(box).toHaveAttribute('readonly');
    expect(await navigator.clipboard.readText()).toBe(expected);
    expect(api.calls.filter((c) => c.method === 'handoffSummary').map((c) => c.payload)).toEqual([{ issueKey: 'SUP-140' }]);
  });

  it('shows the summary to select when the frame may not use the clipboard', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { user } = await mount(H1);
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error(RAW));
    await user.click(screen.getByTestId('dz-copy-summary'));
    const summary = await screen.findByTestId('dz-summary');
    expect(within(summary).getByRole('status')).toHaveTextContent('Copying is blocked here. Select the text below and copy it.');
    expect((within(summary).getByLabelText('Handoff summary') as HTMLTextAreaElement).value).toBe(summaryOf(H1));
    expect(summary).not.toHaveTextContent('Copied');
    expect(document.body).not.toHaveTextContent(RAW);
    expect(logged).toHaveBeenCalled();
  });

  it('grows the box to fit the whole summary, in a wrapper that lets it', async () => {
    const { user } = await mount(H1);
    await user.click(screen.getByTestId('dz-copy-summary'));
    const box = within(await screen.findByTestId('dz-summary')).getByLabelText('Handoff summary');
    // No cap on the height: the Atlaskit default is half the frame, and a panel frame can be short.
    expect(box.style.maxHeight).toBe('none');
    // The Atlaskit text box carries "flex: 1 1 100%". In a flex column that basis replaces the
    // height it sets to fit its text, and the last line of the summary was cut in half.
    const css = readPanelCss();
    for (const wrapper of ['dz-summary', 'dz-draft', 'dz-dialog-extra']) {
      const rule = new RegExp(`\\.${wrapper} \\{([^}]*)\\}`).exec(css)?.[1] ?? '';
      expect(rule, wrapper).toMatch(/display: grid;/);
      expect(rule, wrapper).not.toMatch(/flex/);
    }
  });

  it('is still there on a closed case, where it is the only action left', async () => {
    await mount(H2_CLOSED);
    const buttons = within(screen.getByTestId('dz-actions')).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Copy handoff summary']);
  });

  it('keeps "Not a case" open on a confirmed case, so a person can still correct it', async () => {
    await mount(H1_CONFIRMED);
    const buttons = within(screen.getByTestId('dz-actions')).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Not a case...', 'Copy handoff summary']);
  });

  it('shows a plain message, never the raw error, when the summary cannot be made', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { user } = await mount(H1, { failOn: ['handoffSummary'] });
    await user.click(screen.getByTestId('dz-copy-summary'));
    expect(await within(screen.getByTestId('dz-actions')).findByRole('alert')).toHaveTextContent('The summary could not be made. Try again.');
    expect(screen.queryByTestId('dz-summary')).toBeNull();
    expect(document.body).not.toHaveTextContent(RAW);
    expect(logged).toHaveBeenCalled();
  });
});

describe('the words on the panel', () => {
  it.each([
    ['H1', H1],
    ['H2', H2],
    ['H3', H3],
  ])('%s: says "side effect", never "adverse event", outside the handoff summary', async (_name, view) => {
    await mount(view);
    expect(document.body).toHaveTextContent('side effect');
    expect(document.body).not.toHaveTextContent(/adverse event/i);
    // The one allowed use is in the summary a safety team reads.
    expect(summaryOf(view).match(/adverse event/gi)).toHaveLength(1);
  });
});

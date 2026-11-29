// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { MIN_NOTE } from '../../static/panel/src/components/Actions';
import { H2 } from '../../static/panel/src/dev/fixtures';
import { bodyOf, mountPanel, resetPanel } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from fakeBridge.setInvoke.

afterEach(resetPanel);

const REASONS = ['No health effect is described', 'Not one of our products', 'Duplicate of another request', 'Test or spam message', 'Other'];

const labelOf = (radio: HTMLElement): string => radio.closest('label')?.textContent ?? '';

async function openDialog(options: Parameters<typeof mountPanel>[1] = {}) {
  const mounted = mountPanel(H2, options);
  await screen.findByTestId('dz-case');
  await mounted.user.click(screen.getByTestId('dz-not-a-case'));
  const dialog = screen.getByRole('dialog', { name: 'Close as not a case' });
  const pick = (label: string) => mounted.user.click(within(dialog).getByRole('radio', { name: label }));
  return { ...mounted, dialog, pick, save: screen.getByTestId('dz-not-a-case-save'), need: screen.getByTestId('dz-not-a-case-need') };
}

describe('the "Not a case" dialog', () => {
  it('offers exactly five reasons, and none of them is "unrelated"', async () => {
    const { dialog } = await openDialog();
    const radios = within(dialog).getAllByRole('radio') as HTMLInputElement[];
    expect(radios.map(labelOf)).toEqual(REASONS);
    expect(radios.map((r) => r.value)).toEqual(['no-health-effect', 'not-our-product', 'duplicate', 'test-or-spam', 'other']);
    // What the customer thinks caused it is never a way to close a case (design 1.3 A).
    for (const radio of radios) expect(labelOf(radio)).not.toMatch(/unrelated|not related|not caused|customer (thinks|says|believes)/i);
    expect(within(dialog).queryByRole('radio', { name: /unrelated/i })).toBeNull();
    expect(dialog).toHaveTextContent("The customer's own view of the cause is not a reason to close.");
    // H2's customer wrote exactly that, and it is still not on offer.
    const theirView = bodyOf(H2).reporterView?.quote ?? '';
    expect(theirView).toBe("I'm sure it's unrelated");
    expect(dialog).not.toHaveTextContent(theirView);
  });

  it('needs a reason before it can be saved, and never picks one for you', async () => {
    const { dialog, pick, save, need, api } = await openDialog();
    const radios = within(dialog).getAllByRole('radio') as HTMLInputElement[];
    expect(radios.some((r) => r.checked)).toBe(false);
    expect(save).toBeDisabled();
    expect(need).toHaveTextContent('Choose a reason.');

    await pick('Test or spam message');
    expect(save).toBeEnabled();
    expect(need).toHaveTextContent('The case stays in Cases under "Closed as not a case".');
    expect(api.calls.some((c) => c.method === 'markNotACase')).toBe(false);
  });

  it(`asks for at least ${MIN_NOTE} characters when the reason is "Other"`, async () => {
    const { dialog, pick, save, need, api, user } = await openDialog();
    await pick('Other');
    expect(save).toBeDisabled();
    expect(need).toHaveTextContent('Write at least 10 characters. 0 so far.');

    const note = within(dialog).getByLabelText('Reason, in your own words');
    await user.type(note, 'Sent to  ');
    // Spaces at the ends do not count.
    expect(need).toHaveTextContent('Write at least 10 characters. 7 so far.');
    expect(save).toBeDisabled();

    await user.type(note, 'billing by mistake');
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() => expect(screen.getByTestId('dz-status')).toHaveTextContent('Closed as not a case'));
    expect(api.calls.filter((c) => c.method === 'markNotACase').map((c) => c.payload)).toEqual([
      { issueKey: 'SUP-141', reason: 'other', note: 'Sent to  billing by mistake' },
    ]);
  });

  it('asks for the key of a different request when the reason is a duplicate', async () => {
    const { dialog, pick, save, need, api, user } = await openDialog();
    await pick('Duplicate of another request');
    expect(save).toBeDisabled();
    expect(need).toHaveTextContent('Enter the key of the other request, such as SUP-118.');

    const key = within(dialog).getByLabelText('Request key');
    await user.type(key, 'sup-141');
    expect(need).toHaveTextContent('Enter a different request, not this one.');
    expect(save).toBeDisabled();

    await user.clear(key);
    await user.type(key, 'sup-118');
    expect(save).toBeEnabled();
    await user.click(save);
    await waitFor(() => expect(screen.getByTestId('dz-status')).toHaveTextContent('Closed as not a case'));
    expect(api.calls.filter((c) => c.method === 'markNotACase').map((c) => c.payload)).toEqual([
      { issueKey: 'SUP-141', reason: 'duplicate', duplicateOf: 'SUP-118' },
    ]);
  });

  it('closes the case for a person, with the reason on record, and stops the clock', async () => {
    const { pick, save, user } = await openDialog();
    await pick('Not one of our products');
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    const clock = screen.getByTestId('dz-clock');
    expect(screen.getByTestId('dz-status')).toHaveTextContent('Closed as not a case');
    expect(clock).toHaveTextContent('Closed by you on Thu, Dec 17, 2026, 2:05 pm. Reason: Not one of our products.');
    expect(clock).toHaveTextContent('Stopped');
    // A closed case is a record: nothing on it can be decided again from here.
    expect(screen.queryByTestId('dz-confirm-case')).toBeNull();
    expect(screen.queryByTestId('dz-not-a-case')).toBeNull();
    expect(screen.queryByTestId('dz-save-seriousness')).toBeNull();
    expect(screen.queryByTestId('dz-draft-reply')).toBeNull();
    expect(screen.getByTestId('dz-seriousness-status')).toHaveTextContent('Not decided. The case was closed first.');
    expect(screen.getByTestId('dz-copy-summary')).toBeEnabled();
  });

  it('closes without saving on Cancel or Escape, and gives the focus back', async () => {
    const { api, user, dialog } = await openDialog();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('dz-not-a-case')).toHaveFocus());

    await user.click(screen.getByTestId('dz-not-a-case'));
    expect(screen.getByRole('dialog')).toHaveFocus();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(api.calls.some((c) => c.method === 'markNotACase')).toBe(false);
    expect(screen.getByTestId('dz-status')).toHaveTextContent('Possible case');
  });

  it('shows a plain message, never the raw error, when saving fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { pick, save, need, user } = await openDialog({ failOn: ['markNotACase'] });
    await pick('Test or spam message');
    await user.click(save);
    await waitFor(() => expect(need).toHaveTextContent('That was not saved. Try again.'));
    expect(need).toHaveAttribute('role', 'alert');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent('this text must never reach the screen');
    expect(logged).toHaveBeenCalled();
  });
});

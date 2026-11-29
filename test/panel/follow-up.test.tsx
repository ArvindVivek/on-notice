// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { draftFollowUp } from '../../src/domain/followup';
import { URGENT_ASKED_LINE } from '../../static/panel/src/components/ClockBlock';
import { H1, H1_CONFIRMED, H3, H3_ASKED, H3_MISSING } from '../../static/panel/src/dev/fixtures';
import { bodyOf, mountPanel, resetPanel } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from fakeBridge.setInvoke.

afterEach(resetPanel);

const RAW = 'this text must never reach the screen';
const section = () => screen.getByTestId('dz-follow-up');
const replyBox = () => screen.getByTestId('dz-reply-text') as HTMLTextAreaElement;

async function mount(...args: Parameters<typeof mountPanel>) {
  const mounted = mountPanel(...args);
  await screen.findByTestId('dz-case');
  return mounted;
}

describe('"Ask the customer"', () => {
  it('says what is still missing, and that the reply is a fixed template', async () => {
    await mount(H3);
    expect(section()).toHaveTextContent('A fixed template that asks only for what is still missing. Not written by AI.');
    expect(section()).toHaveTextContent('Still to ask for: the reaction.');
    expect(screen.queryByTestId('dz-follow-ups')).toBeNull();
  });

  it('says a reply is optional when nothing is open, without claiming a missing detail was found', async () => {
    const found = await mount(H1);
    expect(section()).toHaveTextContent('All four details are found, so a reply is optional.');
    found.unmount();

    await mount(H3_MISSING);
    expect(section()).toHaveTextContent('Nothing is left to ask for, so a reply is optional.');
    expect(section()).not.toHaveTextContent('All four details are found');
  });

  it('drafts the template from the backend, word for word, in a box the person can edit', async () => {
    const { api, user } = await mount(H3);
    await user.click(screen.getByTestId('dz-draft-reply'));
    await screen.findByTestId('dz-reply-text');
    const expected = draftFollowUp(bodyOf(H3), 'Pollenward');
    expect(expected.askedFor).toEqual(['reaction']);
    expect(replyBox().value).toBe(expected.text);
    expect(screen.getByLabelText('Reply to the customer')).toBe(replyBox());
    await waitFor(() => expect(replyBox()).toHaveFocus());
    expect(section()).toHaveTextContent('Posts a public comment on this request, as you. Asks for the reaction.');
    // Drafting only reads. Nothing is posted until "Send reply".
    expect(api.calls.some((c) => c.method === 'sendReply')).toBe(false);
  });

  it('sends the edited reply, logs the follow-up, and unlocks "Mark confirmed missing"', async () => {
    const { api, user } = await mount(H3);
    expect(screen.getByTestId('dz-mark-missing-reaction')).toBeDisabled();

    await user.click(screen.getByTestId('dz-draft-reply'));
    await screen.findByTestId('dz-reply-text');
    await user.type(replyBox(), ' PS: take your time.');
    const sent = replyBox().value;
    await user.click(screen.getByTestId('dz-send-reply'));

    expect(await within(section()).findByRole('status')).toHaveTextContent('Reply sent and logged.');
    expect(api.calls.filter((c) => c.method === 'sendReply').map((c) => c.payload)).toEqual([{ issueKey: 'SUP-142', text: sent, askedFor: ['reaction'] }]);
    expect(sent.endsWith(' PS: take your time.')).toBe(true);
    expect(screen.queryByTestId('dz-reply-text')).toBeNull();
    expect(screen.getByTestId('dz-follow-ups')).toHaveTextContent('Thu, Dec 17, 2026, 2:05 pm by you: asked for the reaction');

    // The rule: confirmed missing is allowed only after a recorded attempt.
    expect(screen.getByTestId('dz-mark-missing-reaction')).toBeEnabled();
    expect(screen.getByTestId('dz-urgent')).toHaveTextContent(URGENT_ASKED_LINE);
  });

  it('cannot send an empty reply, and "Discard" throws the draft away', async () => {
    const { api, user } = await mount(H3);
    await user.click(screen.getByTestId('dz-draft-reply'));
    await screen.findByTestId('dz-reply-text');
    await user.clear(replyBox());
    expect(screen.getByTestId('dz-send-reply')).toBeDisabled();

    await user.click(within(section()).getByRole('button', { name: 'Discard' }));
    expect(screen.queryByTestId('dz-reply-text')).toBeNull();
    expect(screen.getByTestId('dz-draft-reply')).toBeInTheDocument();
    expect(api.calls.some((c) => c.method === 'sendReply')).toBe(false);
  });

  it('keeps the text and says so plainly when sending fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { user } = await mount(H3, { failOn: ['sendReply'] });
    await user.click(screen.getByTestId('dz-draft-reply'));
    await screen.findByTestId('dz-reply-text');
    const text = replyBox().value;
    await user.click(screen.getByTestId('dz-send-reply'));
    expect(await within(section()).findByRole('alert')).toHaveTextContent('The reply was not sent. Try again.');
    expect(replyBox().value).toBe(text);
    expect(screen.queryByTestId('dz-follow-ups')).toBeNull();
    expect(screen.getByTestId('dz-mark-missing-reaction')).toBeDisabled();
    expect(document.body).not.toHaveTextContent(RAW);
    expect(logged).toHaveBeenCalled();
  });

  it('says so plainly when the draft cannot be made', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { user } = await mount(H3, { failOn: ['draftReply'] });
    await user.click(screen.getByTestId('dz-draft-reply'));
    expect(await within(section()).findByRole('alert')).toHaveTextContent('The draft could not be made. Try again.');
    expect(screen.queryByTestId('dz-reply-text')).toBeNull();
    expect(document.body).not.toHaveTextContent(RAW);
    expect(logged).toHaveBeenCalled();
  });

  it('lists earlier follow-ups with who sent them and what they asked for', async () => {
    await mount(H3_ASKED);
    const log = screen.getByTestId('dz-follow-ups');
    await waitFor(() => expect(log).toHaveTextContent('Tue, Dec 8, 2026, 9:02 am by Sam Okafor: asked for the reaction'));
    expect(within(log).getAllByRole('listitem')).toHaveLength(1);
  });

  it('shows the record but offers no reply on a finished case', async () => {
    await mount(H1_CONFIRMED);
    expect(screen.queryByTestId('dz-draft-reply')).toBeNull();
    expect(section()).toHaveTextContent('No follow-up was sent.');
    expect(section()).not.toHaveTextContent('Not written by AI');
  });
});

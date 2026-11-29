// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { KEEP_RECORD, NO_US_DEADLINE } from '../../static/panel/src/components/ClockBlock';
import { COSMETIC_NOTE, NOT_SERIOUS_LABEL, SERIOUS_HINT, SUGGESTIONS_NOTE, criteriaColumns } from '../../static/panel/src/components/Seriousness';
import { H1, H1_CONFIRMED, H1_DECIDED, H2, H2_CLOSED, LATE } from '../../static/panel/src/dev/fixtures';
import { mountPanel, readPanelCss, resetPanel, withDisfigurementSuggestion } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from fakeBridge.setInvoke.

afterEach(resetPanel);

const criterion = (c: string) => screen.getByTestId(`dz-criterion-${c}`);
const box = (name: string) => screen.getByRole('checkbox', { name }) as HTMLInputElement;
const status = () => screen.getByTestId('dz-seriousness-status');
const saveButton = () => screen.getByTestId('dz-save-seriousness');

async function mount(...args: Parameters<typeof mountPanel>) {
  const mounted = mountPanel(...args);
  await screen.findByTestId('dz-case');
  return mounted;
}

describe('seriousness suggestions', () => {
  it('are dashed, say "Suggested", and show the words On Notice read', async () => {
    await mount(H1);
    const hospital = criterion('hospitalization');
    expect(hospital).toHaveAttribute('data-suggested');
    expect(within(hospital).getByText('Suggested')).toHaveClass('dz-pill');
    expect(hospital).toHaveTextContent('“kept him in the hospital overnight”');
    expect(within(hospital).getByRole('button', { name: 'View message 2' })).toBeInTheDocument();
    // The suggestion is ticked for the person to check, and it is first in the list.
    expect(box('Hospital stay').checked).toBe(true);
    expect(within(screen.getByTestId('dz-seriousness')).getAllByRole('checkbox')[0]).toBe(box('Hospital stay'));
    expect(status()).toHaveTextContent(`Not decided yet. ${SUGGESTIONS_NOTE}`);

    // The dashed outline is what the stylesheet gives a suggestion, and only a suggestion.
    const css = readPanelCss();
    expect(css).toMatch(/\.dz-criterion\[data-suggested\],\s*\.dz-decision-item\[data-suggested\]\s*\{[^}]*border: 1px dashed/);
    expect(css).not.toMatch(/\[data-evidence\][^{]*\{[^}]*dashed/);
  });

  it('mark only what was suggested: every other box is plain and empty', async () => {
    await mount(H1);
    for (const c of ['death', 'life-threatening', 'disability', 'birth-defect', 'important-medical-event']) {
      expect(criterion(c)).not.toHaveAttribute('data-suggested');
      expect(criterion(c)).not.toHaveTextContent('Suggested');
      expect((within(criterion(c)).getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
    }
    expect(box(NOT_SERIOUS_LABEL).checked).toBe(false);
  });

  it('are not shown when On Notice has none, and nothing can be saved until a person ticks a box', async () => {
    const { user } = await mount(LATE);
    expect(screen.getByTestId('dz-seriousness').querySelector('[data-suggested]')).toBeNull();
    expect(status()).toHaveTextContent('Not decided yet.');
    expect(status()).not.toHaveTextContent(SUGGESTIONS_NOTE);
    expect(saveButton()).toBeDisabled();
    await user.click(box('Hospital stay'));
    expect(saveButton()).toBeEnabled();
  });

  it('offers the two cosmetics criteria only for a cosmetic', async () => {
    const supplement = await mount(H1);
    expect(screen.queryByRole('checkbox', { name: 'Infection' })).toBeNull();
    expect(screen.queryByRole('checkbox', { name: 'Significant disfigurement' })).toBeNull();
    supplement.unmount();

    await mount(withDisfigurementSuggestion(H2));
    expect(box('Infection').checked).toBe(false);
    expect(box('Significant disfigurement').checked).toBe(true);
    expect(criterion('disfigurement')).toHaveAttribute('data-suggested');
  });

  it('says in one line why a cosmetic has a longer list, and says nothing on any other product', async () => {
    const supplement = await mount(H1);
    expect(screen.queryByTestId('dz-cosmetic-note')).toBeNull();
    expect(screen.getByTestId('dz-seriousness')).not.toHaveTextContent('cosmetic');
    supplement.unmount();

    const cosmetic = await mount(H2);
    expect(COSMETIC_NOTE).toBe('The product type is cosmetic, so this list adds Infection and Significant disfigurement.');
    expect(screen.getByTestId('dz-cosmetic-note')).toHaveTextContent(COSMETIC_NOTE);
    // It sits with the section's own hint, above the list it explains.
    expect(screen.getByTestId('dz-cosmetic-note').closest('.dz-section-hint')).toHaveTextContent(`${SERIOUS_HINT} ${COSMETIC_NOTE}`);
    cosmetic.unmount();

    // A closed case shows the decision as text, with no list to explain.
    await mount(H2_CLOSED);
    expect(screen.queryByTestId('dz-cosmetic-note')).toBeNull();
  });

  it('leave no option alone in its row: five plain options go three across', async () => {
    // Two columns unless that strands the last option; seven end on a lone option either way.
    expect([1, 2, 3, 4, 5, 6, 7, 8].map(criteriaColumns)).toEqual([2, 2, 3, 2, 3, 2, 2, 2]);

    // One suggestion takes its own row and leaves five plain options (H1 and H3 both).
    const one = await mount(H1);
    expect(screen.getByTestId('dz-criteria')).toHaveAttribute('data-columns', '3');
    // The last of the five takes the two columns left in its row, so the columns come out even.
    expect(criterion('important-medical-event')).toHaveAttribute('data-wide');
    expect(document.querySelectorAll('[data-testid="dz-criteria"] [data-wide]')).toHaveLength(1);
    // A saved decision keeps the quote on its own row, so the count does not change.
    await one.user.click(saveButton());
    await waitFor(() => expect(criterion('hospitalization')).toHaveAttribute('data-evidence'));
    expect(screen.getByTestId('dz-criteria')).toHaveAttribute('data-columns', '3');
    one.unmount();

    // No suggestion: six plain options, three rows of two.
    await mount(LATE);
    expect(screen.getByTestId('dz-criteria')).toHaveAttribute('data-columns', '2');
    expect(document.querySelector('[data-testid="dz-criteria"] [data-wide]')).toBeNull();

    // Three across only where the panel is wide enough, and a full-row option never sizes the columns.
    const css = readPanelCss();
    expect(css).toMatch(/@media \(min-width: 660px\) \{\s*\.dz-criteria\[data-columns='3'\] \{\s*grid-template-columns: repeat\(3, auto\);/);
    expect(css).toMatch(/\.dz-criterion\[data-none\] \{\s*contain: inline-size;/);
    expect(css).toMatch(/\.dz-criteria\[data-columns='3'\] > \.dz-criterion\[data-wide\] \{\s*grid-column: span 2;/);
  });

  it('link to the message they came from', async () => {
    const { user } = await mount(H1);
    expect(screen.queryByTestId('dz-messages')).toBeNull();
    await user.click(within(criterion('hospitalization')).getByRole('button', { name: 'View message 2' }));
    expect(screen.getByTestId('dz-messages')).toBeInTheDocument();
    expect(screen.getByTestId('dz-message-10412')).toHaveAttribute('data-focus');
    expect(screen.getByTestId('dz-message-desc')).not.toHaveAttribute('data-focus');
  });
});

describe('deciding seriousness', () => {
  it('saves what the person ticked, then shows it as a decision with its evidence, not a suggestion', async () => {
    const { api, user } = await mount(H1);
    expect(screen.getByTestId('dz-confirm-case')).toBeDisabled();
    await user.click(saveButton());

    await waitFor(() => expect(status()).toHaveTextContent('Decided by you on Thu, Dec 17, 2026, 2:05 pm.'));
    expect(api.calls.filter((c) => c.method === 'saveSeriousness').map((c) => c.payload)).toEqual([{ issueKey: 'SUP-140', decided: ['hospitalization'] }]);
    const hospital = criterion('hospitalization');
    expect(hospital).not.toHaveAttribute('data-suggested');
    expect(hospital).toHaveAttribute('data-evidence');
    expect(hospital).not.toHaveTextContent('Suggested');
    expect(hospital).toHaveTextContent('“kept him in the hospital overnight”');
    expect(box('Hospital stay').checked).toBe(true);
    // Nothing has changed since the save, so there is nothing to save.
    expect(saveButton()).toBeDisabled();

    // The clock now has one date, and the case can be confirmed.
    const clock = screen.getByTestId('dz-clock');
    expect(clock).toHaveTextContent('Due');
    expect(clock).not.toHaveTextContent('Due if serious');
    expect(clock).toHaveTextContent('Thu, Dec 24, 2026');
    expect(clock).toHaveTextContent('Serious report: 15 business days after day zero');
    expect(screen.getByTestId('dz-confirm-case')).toBeEnabled();
    expect(screen.queryByTestId('dz-confirm-needs')).toBeNull();
  });

  it('keeps "Not serious" apart from the criteria: ticking one clears the other', async () => {
    const { api, user } = await mount(H1);
    await user.click(box(NOT_SERIOUS_LABEL));
    expect(box(NOT_SERIOUS_LABEL).checked).toBe(true);
    expect(box('Hospital stay').checked).toBe(false);

    await user.click(box('Death'));
    expect(box(NOT_SERIOUS_LABEL).checked).toBe(false);
    expect(box('Death').checked).toBe(true);

    await user.click(box(NOT_SERIOUS_LABEL));
    await user.click(saveButton());
    await waitFor(() => expect(status()).toHaveTextContent('Decided by you'));
    expect(api.calls.filter((c) => c.method === 'saveSeriousness').map((c) => c.payload)).toEqual([{ issueKey: 'SUP-140', decided: 'not-serious' }]);
    // A non-serious US report has no deadline, and the panel says so in words.
    const clock = screen.getByTestId('dz-clock');
    expect(clock).toHaveTextContent(NO_US_DEADLINE);
    expect(clock).toHaveTextContent(KEEP_RECORD);
    expect(screen.queryByTestId('dz-days-left')).toBeNull();
  });

  it('says when a saved decision has been changed but not saved again', async () => {
    const { user } = await mount(H1_DECIDED);
    expect(status()).toHaveTextContent('Decided by you on Thu, Dec 17, 2026, 11:20 am.');
    expect(status()).not.toHaveTextContent('not saved');
    expect(criterion('hospitalization')).toHaveAttribute('data-evidence');
    expect(saveButton()).toBeDisabled();

    await user.click(box('Life-threatening'));
    expect(status()).toHaveTextContent('You have changes that are not saved.');
    expect(saveButton()).toBeEnabled();
    expect(saveButton()).toHaveTextContent('Save decision');

    await user.click(box('Life-threatening'));
    await user.click(box('Hospital stay'));
    // Nothing ticked on a decided case: the only thing left to do is clear the decision.
    expect(saveButton()).toHaveTextContent('Clear decision');
  });

  it('shows a plain message, never the raw error, when saving fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { user } = await mount(H1, { failOn: ['saveSeriousness'] });
    await user.click(saveButton());
    expect(await within(screen.getByTestId('dz-seriousness')).findByRole('alert')).toHaveTextContent('The decision was not saved. Try again.');
    expect(criterion('hospitalization')).toHaveAttribute('data-suggested');
    expect(document.body).not.toHaveTextContent('this text must never reach the screen');
    expect(logged).toHaveBeenCalled();
  });
});

describe('seriousness on a finished case', () => {
  it('shows the decision as text, with no boxes to tick', async () => {
    await mount(H1_CONFIRMED);
    const section = screen.getByTestId('dz-seriousness');
    expect(section).toHaveAttribute('data-read-only');
    expect(within(section).queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByTestId('dz-save-seriousness')).toBeNull();

    const rows = within(screen.getByTestId('dz-decision')).getAllByRole('listitem');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Hospital stay');
    expect(rows[0]).toHaveTextContent('“kept him in the hospital overnight”');
    expect(rows[0]).not.toHaveAttribute('data-suggested');
    expect(section).not.toHaveTextContent('Suggested');
    expect(status()).toHaveTextContent('Decided by you on Thu, Dec 17, 2026, 11:20 am.');
  });

  it('never passes a suggestion off as a decision when the case was closed first', async () => {
    await mount(withDisfigurementSuggestion(H2_CLOSED));
    const section = screen.getByTestId('dz-seriousness');
    expect(within(section).queryAllByRole('checkbox')).toHaveLength(0);
    const row = criterion('disfigurement');
    expect(row).toHaveAttribute('data-suggested');
    expect(within(row).getByText('Suggested')).toBeInTheDocument();
    expect(status()).toHaveTextContent('Not decided. The case was closed first.');
    expect(section).not.toHaveTextContent('Decided by');
  });
});

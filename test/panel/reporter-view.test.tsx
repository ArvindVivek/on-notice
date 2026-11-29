// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
import { afterEach, describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { VIEW_RECORDED } from '../../static/panel/src/components/CasePanel';
import { H1, H2, H2_CLOSED } from '../../static/panel/src/dev/fixtures';
import { mountPanel, resetPanel, withDisfigurementSuggestion } from './helpers';

// `@forge/bridge` is the shared fake (vitest.config.ts): the kit UI answers from fakeBridge.setInvoke.

afterEach(resetPanel);

describe("the customer's view of the cause", () => {
  it('is quoted and marked "Recorded", in the fixed words', async () => {
    mountPanel(H2);
    await screen.findByTestId('dz-case');
    const view = screen.getByTestId('dz-reporter-view');
    expect(VIEW_RECORDED).toBe('Recorded. That does not change whether this is a case.');
    expect(view).toHaveTextContent('The customer wrote: “I\'m sure it\'s unrelated”');
    expect(within(view).getByText(VIEW_RECORDED)).toBeInTheDocument();
  });

  it('has no control of any kind: it can be read, never acted on', async () => {
    mountPanel(H2);
    await screen.findByTestId('dz-case');
    const view = screen.getByTestId('dz-reporter-view');
    expect(view.querySelectorAll('button, a, input, select, textarea, [role="button"], [role="checkbox"], [tabindex]')).toHaveLength(0);
  });

  it('changes nothing about the case: same status, same clock, same four details', async () => {
    mountPanel(withDisfigurementSuggestion(H2));
    await screen.findByTestId('dz-case');
    expect(screen.getByTestId('dz-status')).toHaveTextContent('Possible case');
    expect(screen.getByTestId('dz-days-left')).toHaveTextContent('9 business days left');
    for (const k of ['patient', 'reporter', 'reaction', 'product']) expect(screen.getByTestId(`dz-detail-${k}`)).toHaveAttribute('data-state', 'found');
    // The suggestion to look at seriousness is still there, and so is the way to confirm.
    expect(screen.getByTestId('dz-criterion-disfigurement')).toHaveAttribute('data-suggested');
    expect(screen.getByTestId('dz-confirm-case')).toBeInTheDocument();
  });

  it('is left out when the customer gave no view', async () => {
    mountPanel(H1);
    await screen.findByTestId('dz-case');
    expect(screen.queryByTestId('dz-reporter-view')).toBeNull();
    expect(document.body).not.toHaveTextContent(VIEW_RECORDED);
  });

  it('stays on the record after the case is closed for another reason', async () => {
    mountPanel(H2_CLOSED);
    await screen.findByTestId('dz-case');
    expect(screen.getByTestId('dz-reporter-view')).toHaveTextContent(VIEW_RECORDED);
    expect(screen.getByTestId('dz-clock')).toHaveTextContent('Reason: Duplicate of another request (SUP-118).');
  });
});

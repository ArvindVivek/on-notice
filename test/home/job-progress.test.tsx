// @vitest-environment happy-dom
/// <reference types="@testing-library/jest-dom/vitest" />
// The kit's JobProgress, as the Sweep, Settings (sample data) and Check quality pages use it.
// The words come from the job's own `ctx.progress` messages; the kit adds only "Step N of M"
// (since v0.2.7 the running step, finished plus one, and "Done" once finished) and its
// lost-touch line. Since v0.3.3 it says "Waiting to start…" before the first answer; it hands
// onDone the whole final status.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { JobProgress } from '@kit/ui';
import { fakeBridge } from '../../src/kit/testing';

afterEach(cleanup);

describe('JobProgress on the home pages', () => {
  it('says it is waiting before the first answer, and shows no step', () => {
    fakeBridge.setInvoke(() => new Promise(() => undefined));
    render(<JobProgress jobId="job-1" onDone={() => undefined} />);
    expect(screen.getByRole('status')).toHaveTextContent(/^Waiting to start…$/);
    expect(screen.getByTestId('kit-job-progress')).not.toHaveTextContent('Step');
  });

  it("shows the job's own message and the step it is on", async () => {
    // One step finished, so step 2 is running.
    fakeBridge.setInvoke(async () => ({ status: 'running', step: 1, total: 3, message: 'Checking 40 requests' }));
    render(<JobProgress jobId="job-2" onDone={() => undefined} />);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Checking 40 requests'));
    expect(screen.getByTestId('kit-job-progress')).toHaveTextContent('Step 2 of 3');
  });

  it('reports the end once, with the outcome', async () => {
    const onDone = vi.fn();
    fakeBridge.setInvoke(async () => ({ status: 'done', step: 3, total: 3, message: 'All checked' }));
    render(<JobProgress jobId="job-3" onDone={onDone} />);
    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ status: 'done', step: 3, total: 3, message: 'All checked' }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('kit-job-progress')).toHaveTextContent('Done');
    expect(screen.getByTestId('kit-job-progress')).not.toHaveTextContent('Step');
  });
});

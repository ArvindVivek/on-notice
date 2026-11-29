/**
 * The Sweep tab (design 1.3 C): one button reads the last 30 days of requests in the picked
 * project, a progress line shows the job, then the result lists the cases found. The top card
 * says when the clock started for the earliest one.
 */
import { useCallback, useEffect, useState } from 'react';
import Button from '@atlaskit/button/new';
import SectionMessage from '@atlaskit/section-message';
import { EmptyState, ErrorState, JobProgress, LoadingState } from '@kit/ui';
import type { HomeApi } from '../../../../src/domain/api';
import { api } from '../api';
import { CaseTable, longDate } from './Cases';

type Refusal = 'running' | 'hourly-limit' | 'no-project';
type SweepResult = Awaited<ReturnType<HomeApi['sweepResult']>>;

/** One plain sentence per refusal. */
export const REFUSAL_TEXT: Record<Refusal, string> = {
  running: 'A check is already running on this site. Wait for it to finish, then try again.',
  'hourly-limit': 'On Notice checks the last 30 days once an hour, and one has already started this hour. Try again in the next hour.',
  'no-project': 'Pick a service project in Settings first. On Notice reads nothing until you do.',
};

type Head = { state: 'loading' } | { state: 'error' } | { state: 'ready'; projectName: string | null };

type Run =
  | { phase: 'idle'; refusal?: Refusal }
  | { phase: 'starting' }
  | { phase: 'running'; jobId: string }
  | { phase: 'loading-result' }
  | { phase: 'result'; result: SweepResult }
  | { phase: 'error' };

function sweepSentence(dayZero: string): string {
  return `The clock started on ${longDate(dayZero)}, when this message arrived, not when someone noticed it.`;
}

function ResultView({ result }: { result: SweepResult }) {
  const { checked, cases, earliest } = result;
  const checkedText = `Checked ${checked} ${checked === 1 ? 'request' : 'requests'}.`;
  if (cases.length === 0) {
    return <EmptyState title={`${checkedText} No possible side effects found.`} body="Nothing in the last 30 days needs a look." />;
  }
  return (
    <div>
      {earliest ? (
        <section
          aria-label="Earliest day zero"
          data-testid="dz-sweep-top-card"
          style={{
            border: '1px solid var(--ds-border, #DCDFE4)',
            borderLeft: '4px solid var(--dz-accent)',
            borderRadius: 4,
            padding: 16,
            margin: '16px 0',
          }}
        >
          <p style={{ margin: '0 0 8px', fontWeight: 600 }}>{sweepSentence(earliest.dayZero)}</p>
          <blockquote style={{ margin: '0 0 8px', paddingLeft: 12, borderLeft: '2px solid var(--ds-border, #DCDFE4)' }}>
            {earliest.quote}
          </blockquote>
          <a href={`/browse/${earliest.issueKey}`} target="_top">
            {earliest.issueKey}
          </a>
        </section>
      ) : null}
      <p style={{ margin: '16px 0' }}>
        {checkedText} {cases.length} possible {cases.length === 1 ? 'side effect' : 'side effects'} found. A person decides
        on each one.
      </p>
      <CaseTable rows={cases} />
    </div>
  );
}

export default function Sweep() {
  const [head, setHead] = useState<Head>({ state: 'loading' });
  const [run, setRun] = useState<Run>({ phase: 'idle' });

  const loadHead = useCallback(async () => {
    setHead({ state: 'loading' });
    const [settings, projects] = await Promise.all([api.getSettings(), api.listProjects()]);
    if (!settings.ok) {
      setHead({ state: 'error' });
      return;
    }
    const key = settings.data.projectKey;
    const name = key ? ((projects.ok ? projects.data.find((p) => p.key === key)?.name : undefined) ?? key) : null;
    setHead({ state: 'ready', projectName: name });
  }, []);

  useEffect(() => {
    void loadHead();
  }, [loadHead]);

  const start = useCallback(async () => {
    setRun({ phase: 'starting' });
    const result = await api.startSweep();
    if (!result.ok) {
      setRun({ phase: 'error' });
    } else if ('refused' in result.data) {
      setRun({ phase: 'idle', refusal: result.data.refused });
    } else {
      setRun({ phase: 'running', jobId: result.data.jobId });
    }
  }, []);

  const finish = useCallback(async (jobId: string, status: 'done' | 'failed') => {
    if (status === 'failed') {
      setRun({ phase: 'error' });
      return;
    }
    setRun({ phase: 'loading-result' });
    const result = await api.sweepResult({ jobId });
    setRun(result.ok ? { phase: 'result', result: result.data } : { phase: 'error' });
  }, []);

  if (head.state === 'loading') return <LoadingState layout="cards" rows={3} />;
  if (head.state === 'error') {
    return <ErrorState title="On Notice could not load the sweep." onRetry={() => void loadHead()} />;
  }

  const subtitle = head.projectName
    ? `Reads every request in ${head.projectName} created in the last 30 days, up to 200 requests.`
    : 'Pick a service project in Settings first. Nothing is read until you do.';
  const busy = run.phase === 'starting' || run.phase === 'running' || run.phase === 'loading-result';

  let below = null;
  if (run.phase === 'idle' && run.refusal) {
    below = (
      <div style={{ margin: '16px 0' }}>
        <SectionMessage appearance="warning">
          <p data-testid="dz-sweep-refusal">{REFUSAL_TEXT[run.refusal]}</p>
        </SectionMessage>
      </div>
    );
  } else if (run.phase === 'starting') {
    below = <LoadingState layout="cards" rows={1} />;
  } else if (run.phase === 'running') {
    const { jobId } = run;
    below = (
      <div style={{ margin: '16px 0' }}>
        <JobProgress jobId={jobId} onDone={(job) => void finish(jobId, job.status === 'done' ? 'done' : 'failed')} />
      </div>
    );
  } else if (run.phase === 'loading-result') {
    below = <LoadingState layout="cards" rows={3} />;
  } else if (run.phase === 'result') {
    below = <ResultView result={run.result} />;
  } else if (run.phase === 'error') {
    below = <ErrorState title="The check did not finish." onRetry={() => setRun({ phase: 'idle' })} />;
  }

  return (
    <div>
      <div style={{ margin: '16px 0' }}>
        <Button appearance="primary" isDisabled={busy} onClick={() => void start()}>
          Check the last 30 days
        </Button>
        <p style={{ margin: '8px 0 0' }}>{subtitle}</p>
      </div>
      {below}
    </div>
  );
}

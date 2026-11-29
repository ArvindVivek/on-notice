/**
 * The Sweep tab (design 1.3 C): one button reads the last 30 days of requests in the picked
 * project. A run has two parts on the server and one progress box on the page, with one bar
 * from the click to the result. First the sweep job finds the requests and starts one check
 * each; the page reads `kit.getJob` and shows the job's own line. That job ends there, so the
 * page then reads `sweepResult` every few seconds: "Checked 23 of 40 requests", with the cases
 * listed below as they are found. The box turns into the result line when nothing is pending.
 * The top card says when the clock started for the earliest case.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Button from '@atlaskit/button/new';
import type { JobStatus } from '@kit/ui';
import type { HomeApi } from '../../../../src/domain/api';
import { CheckCircleIcon, ClockIcon, WarningIcon } from '../../../shared/icons';
import { api, call } from '../api';
import { SweepSkeleton } from '../components/Skeletons';
import { Failed } from '../components/States';
import { useOpenTab } from '../nav';
import { REFUSAL_TEXT, SWEEP_BUTTON, SWEEP_STEPS, SWEEP_TITLE, sweepSubtitle, type SweepRefusal as Refusal } from '../pageText';
import { CaseTable, longDate } from './Cases';

export type SweepResult = Awaited<ReturnType<HomeApi['sweepResult']>>;

/** One plain sentence per refusal; the words are in pageText.ts, where the loading skeleton reads them too. */
export { REFUSAL_TEXT };
const REFUSALS = Object.keys(REFUSAL_TEXT) as Refusal[];

/**
 * How often the page asks how the sweep job is doing while it finds the requests and starts
 * their checks. The kit's own pace for a job: live enough, without a resolver call every moment.
 */
export const JOB_POLL_MS = 1500;
/** A few failed reads in a row is a blip; this many means the job cannot be reached, and the page says the check did not finish. */
const JOB_MISSES_ALLOWED = 5;

/** Under the headline until the first count arrives, so the wait is explained. */
export const BEFORE_COUNT_TEXT = 'Each request gets its own check. This can take a few minutes.';

function isJobStatus(v: unknown): v is JobStatus {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (s.status === 'queued' || s.status === 'running' || s.status === 'done' || s.status === 'failed') && typeof s.message === 'string';
}

/**
 * How often the page reads the count while checks are pending. One check takes a few seconds
 * and several run at once, so at 3 seconds the count moves on most reads without the page
 * calling the resolver more than it needs to.
 */
export const RESULT_POLL_MS = 3000;
/** 200 reads at 3 seconds is 10 minutes. A full sweep of 200 requests is done well inside that; past it something is stuck, and the checks still finish on their own. */
export const RESULT_POLL_MAX = 200;
/** One slow resolver call should not end the count, so a failed read is tried again; three in a row is not a blip. */
const RESULT_MISSES_ALLOWED = 3;

/** Shown when the page stops reading after 10 minutes. The checks keep running in the queue. */
export const STILL_RUNNING_TEXT = 'The check is still running. Come back later to see the rest.';

/** The last sweep this browser started, so the result is still here after a visit to another tab or page. */
export const SWEEP_STORAGE_KEY = 'dz:home:sweep';
/** After a day the Cases tab is the place to look; an older result would read as news. */
const SAVED_RUN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface SavedRun {
  jobId: string;
  /** When this browser started it, as an ISO time. */
  at: string;
}

/** Storage can be missing or throw (private window, blocked site data): then there is no saved run. */
function readSavedRun(): SavedRun | null {
  try {
    const raw = window.localStorage.getItem(SWEEP_STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SavedRun> | null;
    if (!v || typeof v.jobId !== 'string' || typeof v.at !== 'string') return null;
    const age = Date.now() - Date.parse(v.at);
    return age >= 0 && age < SAVED_RUN_MAX_AGE_MS ? { jobId: v.jobId, at: v.at } : null;
  } catch {
    return null;
  }
}

function saveRun(run: SavedRun | null): void {
  try {
    if (run) window.localStorage.setItem(SWEEP_STORAGE_KEY, JSON.stringify(run));
    else window.localStorage.removeItem(SWEEP_STORAGE_KEY);
  } catch {
    // The sweep still runs; its result just will not be here after leaving the page.
  }
}

/** The viewer's own calendar day for an ISO time, as "Thu, Dec 3, 2026". */
function localDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  return longDate(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`);
}

type Head = { state: 'loading' } | { state: 'error' } | { state: 'ready'; projectName: string | null };

type Run =
  | { phase: 'idle' }
  /** The sweep job is finding the requests and starting a check for each. */
  | { phase: 'queueing'; jobId: string }
  /**
   * The checks are running or done. `polling` reads the count until nothing is pending,
   * `stalled` stopped reading with checks still pending, and `unread` never got an answer.
   */
  | { phase: 'watching'; jobId: string; watch: 'polling' | 'done' | 'stalled' | 'unread'; result: SweepResult | null; startedAt: string | null }
  | { phase: 'error' };

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function sweepSentence(dayZero: string): string {
  return `The clock started on ${longDate(dayZero)}, when this message arrived, not when someone noticed it.`;
}

/** "3 will be checked after the AI limit resets." and "1 request could not be checked this time.", when there are any. */
export function leftOverText(result: SweepResult): string[] {
  const lines: string[] = [];
  if (result.waiting > 0) lines.push(`${result.waiting} will be checked after the AI limit resets.`);
  if (result.failed > 0) lines.push(`${plural(result.failed, 'request', 'requests')} could not be checked this time.`);
  return lines;
}

/** "Checked 40 requests. 2 possible side effects found." Requests that got no answer are not counted as checked. */
export function resultHeadline(result: SweepResult): string {
  if (result.total === 0) return 'No requests from the last 30 days to check.';
  const answered = result.checked - result.waiting - result.failed;
  const checked = answered === result.total ? `Checked ${plural(result.total, 'request', 'requests')}.` : `Checked ${answered} of ${plural(result.total, 'request', 'requests')}.`;
  const found = result.cases.length;
  return `${checked} ${found === 0 ? 'No possible side effects found.' : `${plural(found, 'possible side effect', 'possible side effects')} found.`}`;
}

/**
 * The one bar of a run: the share of the requests checked, from 0 at the click to full at the
 * result. It is the same element in every stage, so it only grows; it is never swapped for
 * another kind of bar. Size and colors are the Atlaskit bar's (home.css).
 */
function RunBar({ share, complete, busy }: { share: number; complete: boolean; busy: boolean }) {
  const value = Math.min(1, Math.max(0, share));
  return (
    <div
      className="dz-bar"
      role="progressbar"
      aria-label="Progress"
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={value}
      data-tone={complete ? 'success' : undefined}
      data-busy={busy ? 'true' : undefined}
    >
      <span className="dz-bar-fill" style={{ width: `${value * 100}%` }} />
    </div>
  );
}

type Watching = Extract<Run, { phase: 'watching' }>;

/**
 * The progress and result box, the same one from the start of a run to its result. Three rows
 * in every state (a line, a small line, the bar), so it keeps its height. `run` is null while
 * the sweep job is still finding the requests and starting their checks; `line` is that job's
 * latest line.
 */
function RunBox({ run, line }: { run: Watching | null; line: string }) {
  const r = run?.result ?? null;
  let icon = null;
  let head: string;
  let sub: string[] = [];
  let share = 0;
  let complete = false;

  if (!run || !r) {
    // No count yet. The sweep job's own line leads once it has one, and stays until the count takes over.
    head = line || (run ? 'Checking the requests' : 'Starting the check');
    sub = [BEFORE_COUNT_TEXT];
  } else if (run.watch === 'done') {
    // The run is over, but a request with no answer keeps the box from looking like a clean finish:
    // the bar stops at the answered share and the tick becomes a warning sign.
    const answered = r.checked - r.waiting - r.failed;
    complete = answered >= r.total;
    share = complete ? 1 : r.total > 0 ? answered / r.total : 0;
    icon = (
      <span className="dz-progress-icon" data-tone={complete ? undefined : 'warning'} aria-hidden="true">
        {complete ? <CheckCircleIcon label="" /> : <WarningIcon label="" />}
      </span>
    );
    head = resultHeadline(r);
    if (r.cases.length > 0) sub.push('A person decides on each one.');
    else if (r.total > 0 && complete) sub.push('Nothing in the last 30 days needs a look.');
    sub = [...sub, ...leftOverText(r)];
  } else {
    const found = r.cases.length;
    const soFar = found === 0 ? 'No possible side effects found so far.' : `${plural(found, 'possible side effect', 'possible side effects')} found so far.`;
    if (run.watch === 'stalled') {
      icon = (
        <span className="dz-progress-icon" data-tone="quiet" aria-hidden="true">
          <ClockIcon label="" />
        </span>
      );
      head = `Checked ${r.checked} of ${plural(r.total, 'request', 'requests')} so far`;
      sub = [STILL_RUNNING_TEXT, soFar];
    } else {
      head = `Checked ${r.checked} of ${plural(r.total, 'request', 'requests')}`;
      sub = [soFar, ...leftOverText(r)];
    }
    share = r.total > 0 ? r.checked / r.total : 0;
  }
  if (run?.startedAt && r && run.watch !== 'polling') {
    const day = localDay(run.startedAt);
    if (day) sub.push(`Started on ${day}.`);
  }

  return (
    <div className="dz-card dz-progress" data-testid="dz-sweep-run" data-watch={run?.watch ?? 'queueing'}>
      <div className="dz-progress-head">
        {icon}
        <p role="status" aria-live="polite" data-testid="dz-sweep-headline">
          {head}
        </p>
      </div>
      <p className="dz-progress-sub" data-testid="dz-sweep-sub">
        {sub.join(' ')}
      </p>
      <RunBar share={share} complete={complete} busy={!run || run.watch === 'polling'} />
    </div>
  );
}

function Found({ result }: { result: SweepResult }) {
  const { cases, earliest } = result;
  if (cases.length === 0) return null;
  return (
    <>
      {earliest ? (
        <section className="dz-card dz-earliest" aria-label="Earliest day zero" data-testid="dz-sweep-top-card">
          <p className="dz-label">Earliest start</p>
          <p className="dz-earliest-line">{sweepSentence(earliest.dayZero)}</p>
          <blockquote className="dz-quote">{earliest.quote}</blockquote>
          <a className="dz-link" href={`/browse/${earliest.issueKey}`} target="_top">
            Open {earliest.issueKey}
          </a>
        </section>
      ) : null}
      <CaseTable rows={cases} />
    </>
  );
}

export interface SweepProps {
  /** Milliseconds between reads of the count. Tests pass a short one. */
  pollMs?: number;
  /** Reads before the page stops and says the check is still running. */
  maxPolls?: number;
  /** Milliseconds between reads of the sweep job, before the count. Tests pass a short one. */
  jobPollMs?: number;
}

export default function Sweep({ pollMs = RESULT_POLL_MS, maxPolls = RESULT_POLL_MAX, jobPollMs = JOB_POLL_MS }: SweepProps = {}) {
  const [head, setHead] = useState<Head>({ state: 'loading' });
  const [run, setRun] = useState<Run>({ phase: 'idle' });
  const [starting, setStarting] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  /** The sweep job's latest line ("Finding requests from the last 30 days"), shown until the first count. */
  const [jobLine, setJobLine] = useState('');
  const openTab = useOpenTab();
  /** The job whose first count came with the page load, so the first read can wait one interval. */
  const countedJob = useRef<string | null>(null);

  // The page opens in its final shape: a sweep this browser started earlier is read with the
  // settings, so the result is there from the first paint instead of landing a moment later.
  const loadHead = useCallback(async () => {
    setHead({ state: 'loading' });
    const saved = readSavedRun();
    const [settings, projects, last] = await Promise.all([
      api.getSettings(),
      api.listProjects(),
      saved ? api.sweepResult({ jobId: saved.jobId }) : null,
    ]);
    if (!settings.ok) {
      setHead({ state: 'error' });
      return;
    }
    const key = settings.data.projectKey;
    const name = key ? ((projects.ok ? projects.data.find((p) => p.key === key)?.name : undefined) ?? key) : null;
    if (saved && last?.ok && last.data.total > 0) {
      countedJob.current = saved.jobId;
      setRun({ phase: 'watching', jobId: saved.jobId, watch: last.data.pending > 0 ? 'polling' : 'done', result: last.data, startedAt: saved.at });
    }
    setHead({ state: 'ready', projectName: name });
  }, []);

  useEffect(() => {
    void loadHead();
  }, [loadHead]);

  const start = useCallback(async () => {
    setStarting(true);
    setRefusal(null);
    setJobLine('');
    setRun((prev) => (prev.phase === 'error' ? { phase: 'idle' } : prev));
    const result = await api.startSweep();
    setStarting(false);
    if (!result.ok) {
      setRun({ phase: 'error' });
    } else if ('refused' in result.data) {
      // The last result, if there is one, stays where it is.
      setRefusal(result.data.refused);
    } else {
      saveRun({ jobId: result.data.jobId, at: new Date().toISOString() });
      setRun({ phase: 'queueing', jobId: result.data.jobId });
    }
  }, []);

  const queued = useCallback((jobId: string, ok: boolean) => {
    if (!ok) {
      saveRun(null);
      setRun({ phase: 'error' });
      return;
    }
    setRun({ phase: 'watching', jobId, watch: 'polling', result: null, startedAt: null });
  }, []);

  // Follows the sweep job while it finds the requests and starts their checks. Only its line
  // changes on the page: the progress box and its bar stay as they are. A failed job's own
  // message is never shown (it is in the console); the page says the check did not finish.
  const queueingJob = run.phase === 'queueing' ? run.jobId : null;
  useEffect(() => {
    if (!queueingJob) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let misses = 0;
    const read = async (): Promise<void> => {
      const answer = await call<unknown>('kit.getJob', { jobId: queueingJob });
      if (cancelled) return;
      const job = answer.ok && isJobStatus(answer.data) ? answer.data : null;
      if (job) {
        misses = 0;
        if (job.status === 'done' || job.status === 'failed') {
          queued(queueingJob, job.status === 'done');
          return;
        }
        if (job.message) setJobLine(job.message);
      } else {
        misses += 1;
        if (misses >= JOB_MISSES_ALLOWED) {
          queued(queueingJob, false);
          return;
        }
      }
      timer = setTimeout(() => void read(), jobPollMs);
    };
    void read();
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [queueingJob, jobPollMs, queued]);

  // Reads the count until nothing is pending. Keyed by the job, so a new count does not restart it.
  const pollingJob = run.phase === 'watching' && run.watch === 'polling' ? run.jobId : null;
  useEffect(() => {
    if (!pollingJob) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reads = 0;
    let misses = 0;
    const update = (change: (prev: Watching) => Watching): void => {
      setRun((prev) => (prev.phase === 'watching' && prev.jobId === pollingJob ? change(prev) : prev));
    };
    const read = async (): Promise<void> => {
      const answer = await api.sweepResult({ jobId: pollingJob });
      if (cancelled) return;
      reads += 1;
      if (answer.ok) {
        misses = 0;
        const result = answer.data;
        if (result.pending <= 0) {
          update((prev) => ({ ...prev, watch: 'done', result }));
          return;
        }
        if (reads >= maxPolls) {
          update((prev) => ({ ...prev, watch: 'stalled', result }));
          return;
        }
        update((prev) => ({ ...prev, result }));
      } else {
        misses += 1;
        if (misses >= RESULT_MISSES_ALLOWED || reads >= maxPolls) {
          update((prev) => ({ ...prev, watch: prev.result ? 'stalled' : 'unread' }));
          return;
        }
      }
      timer = setTimeout(() => void read(), pollMs);
    };
    // A run read with the page already has its first count; a new one reads at once.
    const hasCount = countedJob.current === pollingJob;
    countedJob.current = null;
    timer = setTimeout(() => void read(), hasCount ? pollMs : 0);
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [pollingJob, pollMs, maxPolls]);

  if (head.state === 'loading') return <SweepSkeleton />;
  if (head.state === 'error') {
    return <Failed title="On Notice could not load the sweep." onRetry={() => void loadHead()} />;
  }

  const subtitle = sweepSubtitle(head.projectName);
  const watching = run.phase === 'watching' ? run : null;
  /** One sweep at a time: the button is off from the start of a run until nothing is pending. */
  const checking = run.phase === 'queueing' || watching?.watch === 'polling';

  let below;
  if (watching?.watch === 'unread') {
    below = (
      <Failed
        title="On Notice could not load the result."
        body="The check keeps running by itself. Try again in a moment."
        onRetry={() => {
          setJobLine('');
          setRun({ ...watching, watch: 'polling' });
        }}
      />
    );
  } else if (run.phase === 'error') {
    below = <Failed title="The check did not finish." onRetry={() => setRun({ phase: 'idle' })} />;
  } else if (run.phase === 'queueing' || watching) {
    // One box in the same place from the start of the run to its result, so its bar is one element throughout.
    below = (
      <>
        <RunBox run={watching} line={jobLine} />
        {watching?.result ? <Found result={watching.result} /> : null}
      </>
    );
  } else {
    below = (
      <ol className="dz-card dz-steps" aria-label="What the check does">
        {SWEEP_STEPS.map((s) => (
          <li className="dz-step" key={s.title}>
            <p className="dz-step-title">{s.title}</p>
            <p className="dz-step-text">{s.text}</p>
          </li>
        ))}
      </ol>
    );
  }

  return (
    <>
      <div className="dz-page-head">
        <div>
          <h2 className="dz-page-title">{SWEEP_TITLE}</h2>
          {/* A refusal takes the subtitle's place, next to the button that was pressed. Every sentence
              that can show here sits in one grid cell (the unused ones hidden), so the slot is always as
              tall as the tallest and nothing under the head moves when one appears. */}
          <div className="dz-sub-stack">
            <p className="dz-page-sub" aria-hidden={refusal ? true : undefined}>
              {subtitle}
            </p>
            {REFUSALS.map((r) => (
              <p
                key={r}
                className="dz-refusal"
                role={r === refusal ? 'status' : undefined}
                aria-hidden={r === refusal ? undefined : true}
                data-testid={r === refusal ? 'dz-sweep-refusal' : undefined}
              >
                <span aria-hidden="true">
                  <WarningIcon label="" />
                </span>
                {REFUSAL_TEXT[r]}
              </p>
            ))}
          </div>
        </div>
        {/* With no project picked the check would only be refused, so the one action is the way to fix that. */}
        {head.projectName === null && openTab ? (
          <Button appearance="primary" onClick={() => openTab('settings')}>
            Open Settings
          </Button>
        ) : (
          // Until the site answers the click the page stays as it is and the button shows it is working:
          // a refused check then changes one sentence and nothing else.
          <Button appearance="primary" isDisabled={checking} isLoading={starting} onClick={() => void start()}>
            {SWEEP_BUTTON}
          </Button>
        )}
      </div>
      {below}
    </>
  );
}

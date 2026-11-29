/**
 * Every panel state that is not a case (design 1.3 A, "Panel states"): not checked yet,
 * checking, clear, the daily limit, and an error. Each is a calm, themed message; raw errors
 * only ever go to the console. The quiet ones share one small layout, and the first-load
 * placeholder is drawn in that same layout so nothing jumps when the answer arrives.
 */
import type { ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import Spinner from '@atlaskit/spinner';
import { clockTime, longDate } from '../format';
import { CheckCircleIcon, ClockIcon } from '../icons';
import { ErrorState, LoadingState, SampleLimitReached } from '../kit';
import { DetailCardsSkeleton } from './DetailCards';

export const NOT_CHECKED_LINE = 'Not checked yet.';
export const CLEAR_RESULT = 'No possible side effect found.';
export const LIMIT_LINE =
  "On Notice has used today's checking limit. This request is saved and will be checked tomorrow, or when you run a sweep.";
export const ERROR_LINE = 'On Notice could not check this request just now. It will try again in a few minutes. Nothing was lost.';
export const CHECKING_LINE = 'Checking this request. This usually takes a few seconds.';

function Quiet(props: { icon: ReactNode; testId: string; children: ReactNode }) {
  return (
    <div className="dz-quiet" data-testid={props.testId}>
      <span className="dz-quiet-badge" aria-hidden="true">
        {props.icon}
      </span>
      <div className="dz-quiet-body">{props.children}</div>
    </div>
  );
}

function StartFailed() {
  return (
    <p className="dz-alert" role="alert">
      The check did not start. Try again.
    </p>
  );
}

export function NotChecked(props: { busy: boolean; failed: boolean; onCheck: () => void }) {
  return (
    <Quiet icon={<ClockIcon label="" />} testId="dz-not-checked">
      <p>{NOT_CHECKED_LINE}</p>
      <p>On Notice has not read this request. It may be from before the app was installed.</p>
      <Button isLoading={props.busy} onClick={props.onCheck} testId="dz-check-now">
        Check now
      </Button>
      {props.failed ? <StartFailed /> : null}
    </Quiet>
  );
}

export function Clear(props: { checkedAt: string | undefined; timeZone: string; busy: boolean; failed: boolean; onCheck: () => void }) {
  const { checkedAt, timeZone } = props;
  const time = checkedAt ? clockTime(checkedAt, timeZone) : '';
  const when = checkedAt ? ` on ${longDate(checkedAt, timeZone)}${time ? ` at ${time}` : ''}` : '';
  return (
    <Quiet icon={<CheckCircleIcon label="" />} testId="dz-clear">
      <p>
        On Notice checked this request{when}. {CLEAR_RESULT}
      </p>
      <p>
        A new message is checked when it arrives.{' '}
        <button type="button" className="dz-link" disabled={props.busy} onClick={props.onCheck} data-testid="dz-check-again">
          Check again
        </button>
      </p>
      {props.failed ? <StartFailed /> : null}
    </Quiet>
  );
}

export function LimitReached() {
  return (
    <div className="dz-stack" data-testid="dz-limit">
      <Quiet icon={<ClockIcon label="" />} testId="dz-limit-line">
        <p>{LIMIT_LINE}</p>
      </Quiet>
      <SampleLimitReached />
    </div>
  );
}

export function Failed(props: { onRetry: () => void }) {
  return (
    <div data-testid="dz-error">
      <ErrorState title={ERROR_LINE} onRetry={props.onRetry} />
    </div>
  );
}

/** The first load of a request that was quiet last time (or was never seen): one compact row, like the quiet states. */
export function QuietSkeleton() {
  return (
    <div className="dz-quiet" data-testid="dz-loading">
      <LoadingState layout="list" rows={1} />
    </div>
  );
}

/**
 * A check is running, or a known case is loading: the final case layout, drawn as a skeleton.
 * The clock block and the four cards keep their real frames, colors and labels.
 */
export function CaseSkeleton(props: { checking: boolean }) {
  return (
    <div className="dz-stack" data-testid={props.checking ? 'dz-checking' : 'dz-loading-case'} aria-busy="true">
      {props.checking ? (
        <p className="dz-checking-line" role="status">
          <Spinner size="small" label="" />
          {CHECKING_LINE}
        </p>
      ) : null}
      <div className="dz-clock" aria-hidden="true">
        <div className="dz-clock-status">
          <span className="dz-skel" style={{ width: 96, height: 20 }} />
          <span className="dz-skel" style={{ width: '52%', height: 12 }} />
        </div>
        <div className="dz-stats">
          {['Day zero', 'Due if serious', 'Legal clock'].map((label) => (
            <div key={label} className="dz-stat">
              <span className="dz-label">{label}</span>
              <span className="dz-skel" style={{ width: '72%', height: 20, marginTop: 2 }} />
              <span className="dz-skel" style={{ width: '56%', height: 12, marginTop: 4 }} />
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="dz-section-head">
          <div>
            <h2 className="dz-section-title">The four details</h2>
            <p className="dz-section-hint">A report counts once it names a patient, a reporter, a reaction and a product.</p>
          </div>
        </div>
        <DetailCardsSkeleton />
      </div>
    </div>
  );
}

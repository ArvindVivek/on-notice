/**
 * Every panel state that is not a case (design 1.3 A, "Panel states"): not checked yet,
 * checking, clear, the daily limit, and an error. Each is a calm, themed message; raw errors
 * only ever go to the console. The quiet ones share one small layout, and the first-load
 * placeholder is drawn in that same layout so nothing jumps when the answer arrives.
 */
import type { ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import Spinner from '@atlaskit/spinner';
import { DAY_ZERO_LINE } from '../../../../src/brand';
import { clockTime, longDate } from '../format';
import { CheckCircleIcon, ClockIcon, ErrorIcon } from '../../../shared/icons';
import { LoadingState } from '../kit';
import { FOUR_DETAILS_HELP, FOUR_DETAILS_TITLE } from './CasePanel';
import { DetailCardsSkeleton } from './DetailCards';
import { ASK_HINT, ASK_TITLE } from './FollowUp';
import { SERIOUS_HINT, SERIOUS_TITLE } from './Seriousness';

export const NOT_CHECKED_LINE = 'Not checked yet.';
export const CLEAR_RESULT = 'No possible side effect found.';
// Each of these is one message in two parts: what happened, then what happens next. The
// "next" parts describe the hourly recheck (src/triggers/recheck.ts): it checks waiting
// requests by itself, oldest first, once AI is on and the day's limit has room again.
const LIMIT_HEAD = "On Notice has used today's checking limit.";
const LIMIT_NEXT = 'This request is saved. On Notice will check it by itself after the limit resets, oldest requests first.';
export const LIMIT_LINE = `${LIMIT_HEAD} ${LIMIT_NEXT}`;
const AI_OFF_HEAD = 'AI is turned off for On Notice.';
const AI_OFF_NEXT = 'This request is saved. On Notice will check it by itself once an admin turns Use AI back on in Settings, oldest requests first.';
export const AI_OFF_LINE = `${AI_OFF_HEAD} ${AI_OFF_NEXT}`;
const ERROR_HEAD = 'On Notice could not check this request just now.';
const ERROR_NEXT = 'It will try again in a few minutes. Nothing was lost.';
export const ERROR_LINE = `${ERROR_HEAD} ${ERROR_NEXT}`;
export const CHECKING_LINE = 'Checking this request. This usually takes a few seconds.';

function Quiet(props: { icon: ReactNode; testId: string; tone?: 'danger'; children: ReactNode }) {
  return (
    <div className="dz-quiet" data-testid={props.testId}>
      <span className="dz-quiet-badge" data-tone={props.tone} aria-hidden="true">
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

/** One message read as a whole (one paragraph, one role), shown as a headline and its small print. */
function TwoPart(props: { role: 'status' | 'alert'; head: string; next: string }) {
  return (
    <p className="dz-quiet-lines" role={props.role}>
      <span>{props.head}</span> <span>{props.next}</span>
    </p>
  );
}

/**
 * One message, in the panel's own words: what happened, and what happens to this request.
 * When the limit resets is in the footer line. (The kit's SampleLimitReached said the same
 * thing a second time under it, in other words, so the panel no longer shows it.)
 */
export function LimitReached(props: { reason: 'ai-off' | 'daily-limit' | undefined }) {
  const off = props.reason === 'ai-off';
  return (
    <Quiet icon={<ClockIcon label="" />} testId="dz-limit">
      <TwoPart role="status" head={off ? AI_OFF_HEAD : LIMIT_HEAD} next={off ? AI_OFF_NEXT : LIMIT_NEXT} />
    </Quiet>
  );
}

/**
 * Drawn in the layout of the other quiet states, starting at the left. The kit's ErrorState
 * is a centered column, so the panel jumped sideways between an error and every other state.
 */
export function Failed(props: { onRetry: () => void }) {
  return (
    <Quiet icon={<ErrorIcon label="" />} tone="danger" testId="dz-error">
      <TwoPart role="alert" head={ERROR_HEAD} next={ERROR_NEXT} />
      <Button onClick={() => props.onRetry()} testId="dz-retry">
        Try again
      </Button>
    </Quiet>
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

/** A section that is still loading: its real heading and hint, then bars where its controls will be. */
function SectionSkeleton(props: { title: string; hint: string; children: ReactNode }) {
  return (
    <div className="dz-rule">
      <div className="dz-section-head">
        <div>
          <h2 className="dz-section-title">{props.title}</h2>
          <p className="dz-section-hint">{props.hint}</p>
        </div>
      </div>
      <div aria-hidden="true">{props.children}</div>
    </div>
  );
}

const bar = (width: number | string, height: number) => <span className="dz-skel" style={{ width, height }} />;

/**
 * A check is running, or a known case is loading: the final case layout, drawn as a skeleton
 * from the clock down to the decisions, so nothing below the cards appears from nowhere.
 * The clock block, the four cards and every section keep their real frames, colors and labels.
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
        <p className="dz-clock-note">{DAY_ZERO_LINE}</p>
      </div>
      <div>
        <div className="dz-section-head">
          <div>
            <h2 className="dz-section-title">{FOUR_DETAILS_TITLE}</h2>
            <p className="dz-section-hint">{FOUR_DETAILS_HELP}</p>
          </div>
        </div>
        <DetailCardsSkeleton />
      </div>
      <SectionSkeleton title={SERIOUS_TITLE} hint={SERIOUS_HINT}>
        <div className="dz-criteria" data-testid="dz-seriousness-skeleton">
          {[148, 132, 164, 120].map((width) => (
            <div key={width} className="dz-skel-row">
              {bar(16, 16)}
              {bar(width, 12)}
            </div>
          ))}
        </div>
        <div className="dz-save-row">{bar(124, 32)}</div>
      </SectionSkeleton>
      <SectionSkeleton title={ASK_TITLE} hint={ASK_HINT}>
        <div className="dz-draft-row">{bar(104, 32)}</div>
      </SectionSkeleton>
      <div className="dz-rule dz-actions" aria-hidden="true" data-testid="dz-actions-skeleton">
        {bar(124, 32)}
        {bar(116, 32)}
        {bar(184, 32)}
      </div>
    </div>
  );
}

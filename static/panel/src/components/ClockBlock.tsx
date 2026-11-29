/**
 * The top of a case: what a person is looking at (the status), when the legal clock started
 * (day zero), when the report is due, and how much time is left. Every date is written out
 * and every count is computed by the backend clock; nothing here guesses a deadline.
 */
import type { ReactNode } from 'react';
import { DAY_ZERO_LINE } from '../../../../src/brand';
import type { CaseRow, PanelView } from '../../../../src/domain/api';
import type { CaseBody } from '../../../../src/domain/types';
import { DETAIL_KEYS } from '../../../../src/domain/types';
import {
  DETAIL_LABEL,
  NOT_A_CASE_REASONS,
  STATUS_LABEL,
  clockTime,
  dateTime,
  dayCount,
  daysLeftText,
  dueIfNotSerious,
  listWords,
  longDate,
  ruleSpan,
} from '../format';
import { WarningIcon } from '../../../shared/icons';
import { InfoTip, MessageLink, Who } from './bits';

export const POSSIBLE_HELP = 'This request may describe a side effect. A person needs to look.';
export const DUE_HELP = 'The last day to report it, if it is serious.';
export const URGENT_LINE = 'Treat as urgent: a death was reported. Ask for details now.';
export const URGENT_ASKED_LINE = 'Treat as urgent: a death was reported. The customer has been asked for details.';
export const DEMO_LINE = 'sample dates are shifted back so you can see a late case';
export const NO_US_DEADLINE = 'No US deadline for non-serious reports.';
export const KEEP_RECORD = 'Keep the record for 6 years.';

interface Props {
  view: PanelView;
  row: CaseRow;
  body: CaseBody;
  timeZone: string;
  nameOf: (accountId: string | undefined) => string | null;
  onShowMessage: (segmentId: string) => void;
}

function tone(status: CaseRow['status']): 'accent' | 'success' | 'neutral' {
  if (status === 'confirmed') return 'success';
  if (status === 'not-a-case') return 'neutral';
  return 'accent';
}

function StatusText({ row, body, timeZone, nameOf }: Props) {
  if (row.status === 'confirmed') {
    return (
      <p>
        Confirmed by <Who name={nameOf(body.confirmedBy)} />
        {body.confirmedAt ? ` on ${dateTime(body.confirmedAt, timeZone)}` : ''}.
      </p>
    );
  }
  if (row.status === 'not-a-case' && body.notACase) {
    const n = body.notACase;
    const reason = NOT_A_CASE_REASONS.find((r) => r.id === n.reason)?.label ?? 'Other';
    const extra = n.duplicateOf ? ` (${n.duplicateOf})` : '';
    return (
      <p>
        Closed by <Who name={nameOf(n.by)} /> on {dateTime(n.at, timeZone)}. Reason: {reason}
        {extra}
        {n.note ? `. ${n.note}` : '.'}
      </p>
    );
  }
  return <p>{POSSIBLE_HELP}</p>;
}

function Stat(props: { label: string; tip?: { label: string; text: string }; wide?: boolean; children: ReactNode }) {
  return (
    <div className="dz-stat" data-wide={props.wide ? '' : undefined}>
      <dt className="dz-label">
        {props.label}
        {props.tip ? <InfoTip label={props.tip.label} text={props.tip.text} /> : null}
      </dt>
      {props.children}
    </div>
  );
}

/** The rule in plain words, for the tooltip next to the due date. */
function ruleTip(view: PanelView): string {
  const parts = [DUE_HELP, view.ruleText];
  if (view.mode === 'us-consumer' && !/weekend/i.test(view.ruleText)) parts.push('Weekends and US federal holidays are skipped.');
  return parts.filter((p) => p.trim() !== '').join(' ');
}

function DayZeroStat({ view, body, timeZone, onShowMessage }: Props) {
  if (!body.dayZero) {
    const open = DETAIL_KEYS.filter((k) => body.details[k].state === 'not-found-yet').map((k) => DETAIL_LABEL[k].toLowerCase());
    return (
      <Stat label="Day zero" wide>
        <dd className="dz-stat-value" data-tone="quiet">
          Not set yet
        </dd>
        <dd className="dz-stat-sub">
          The legal clock starts on the day the last of the four details arrives.
          {open.length > 0 ? ` Still open: ${listWords(open)}.` : ''}
        </dd>
      </Stat>
    );
  }
  const at = body.dayZero.at;
  const segmentId = body.dayZero.segmentId;
  const segment = view.segments.find((s) => s.id === segmentId);
  const time = clockTime(at, timeZone);
  return (
    <Stat label="Day zero">
      <dd className="dz-stat-value">{longDate(at, timeZone)}</dd>
      <dd className="dz-stat-sub">
        {segment ? (
          <>
            {segment.label} of {view.segments.length}
            {time ? `, ${time}` : ''}
            {' · '}
            <MessageLink label={`View ${segment.label.toLowerCase()}, where day zero starts`} onClick={() => onShowMessage(segmentId)}>
              View
            </MessageLink>
          </>
        ) : (
          time
        )}
      </dd>
    </Stat>
  );
}

function spanWords(view: PanelView, dayZeroAt: string, which: 'serious' | 'not-serious'): string | null {
  const span = ruleSpan(view.mode, dayZeroAt, which);
  return span ? `${dayCount(span.n, span.unit)} after day zero` : null;
}

function DueStat({ view, row, body, timeZone }: Props) {
  if (!body.dayZero) return null;
  const tip = { label: 'How the due date is set', text: ruleTip(view) };
  const decided = body.seriousness.decided;
  const at = body.dayZero.at;

  if (decided === 'not-serious' && view.mode === 'us-consumer') {
    return (
      <Stat label="Due" tip={tip} wide>
        <dd className="dz-stat-value" data-tone="quiet">
          {NO_US_DEADLINE}
        </dd>
        <dd className="dz-stat-sub">{KEEP_RECORD}</dd>
      </Stat>
    );
  }

  if (decided === null) {
    const other = row.dueIfSerious ? dueIfNotSerious(view.mode, at, row.dueIfSerious) : null;
    return (
      <Stat label="Due if serious" tip={tip}>
        <dd className="dz-stat-value">{row.dueIfSerious ? longDate(row.dueIfSerious, timeZone) : 'Not set yet'}</dd>
        <dd className="dz-stat-sub">{other ? `Or ${longDate(other, timeZone)} if it is not serious` : spanWords(view, at, 'serious')}</dd>
      </Stat>
    );
  }

  const serious = decided !== 'not-serious';
  const due = row.due ?? (serious ? row.dueIfSerious : row.dueIfSerious ? dueIfNotSerious(view.mode, at, row.dueIfSerious) : null);
  const words = spanWords(view, at, serious ? 'serious' : 'not-serious');
  return (
    <Stat label="Due" tip={tip}>
      <dd className="dz-stat-value">{due ? longDate(due, timeZone) : 'Not set yet'}</dd>
      <dd className="dz-stat-sub">
        {serious ? 'Serious report' : 'Non-serious report'}
        {words ? `: ${words}` : ''}
      </dd>
    </Stat>
  );
}

function ClockStat({ view, row, body }: Props) {
  if (!body.dayZero) {
    return (
      <Stat label="Legal clock">
        <dd className="dz-stat-value" data-tone="quiet">
          Not started
        </dd>
        <dd className="dz-stat-sub">It starts at day zero.</dd>
      </Stat>
    );
  }
  if (row.status === 'not-a-case') {
    return (
      <Stat label="Legal clock">
        <dd className="dz-stat-value" data-tone="quiet">
          Stopped
        </dd>
        <dd className="dz-stat-sub">Closed as not a case.</dd>
      </Stat>
    );
  }
  const left = row.daysLeft;
  if (!left) return null;

  // The meter shows how much of the allowed time is used. The total comes from the clock itself.
  const decided = body.seriousness.decided;
  const span = ruleSpan(view.mode, body.dayZero.at, decided === 'not-serious' ? 'not-serious' : 'serious');
  const used = span ? Math.min(span.n, Math.max(0, span.n - (left.pastDue ? 0 : left.n))) : null;
  const percent = span && used !== null ? Math.round((used / span.n) * 100) : null;
  const danger = left.pastDue;

  return (
    <Stat label="Legal clock">
      <dd className="dz-stat-value dz-stat-count" data-tone={danger ? 'danger' : 'accent'} data-testid="dz-days-left">
        {daysLeftText(left)}
      </dd>
      {span && used !== null && percent !== null ? (
        <dd className="dz-stat-sub">
          <div className="dz-meter" data-tone={danger ? 'danger' : undefined} aria-hidden="true">
            <span style={{ width: `${danger ? 100 : Math.max(percent, 3)}%` }} />
          </div>
          {danger ? `All ${dayCount(span.n, span.unit)} used` : `${used} of ${dayCount(span.n, span.unit)} used`}
        </dd>
      ) : null}
    </Stat>
  );
}

export function ClockBlock(props: Props) {
  const { row, body } = props;
  // A death with no reaction named (design 2.5, rule 4): urgent for as long as the case is open and has no day zero.
  const urgent =
    body.flags.outcomeOnly &&
    body.seriousness.suggested.some((s) => s.criterion === 'death') &&
    body.dayZero === null &&
    row.status !== 'not-a-case' &&
    row.status !== 'confirmed';
  // "Ask for details now" would be wrong once someone has asked.
  const urgentLine = body.followUps.length > 0 ? URGENT_ASKED_LINE : URGENT_LINE;

  return (
    <section className="dz-clock" aria-label="Status and deadline" data-testid="dz-clock">
      <div className="dz-clock-status">
        <span className="dz-pill" data-tone={tone(row.status)} data-testid="dz-status">
          {STATUS_LABEL[row.status]}
        </span>
        <StatusText {...props} />
      </div>
      {urgent ? (
        <p className="dz-urgent" data-testid="dz-urgent">
          <WarningIcon label="" />
          <span>{urgentLine}</span>
        </p>
      ) : null}
      <dl className="dz-stats">
        <DayZeroStat {...props} />
        <DueStat {...props} />
        <ClockStat {...props} />
      </dl>
      {/* The term explained in view, under the dates, not behind a hover: a newcomer never finds a tooltip. */}
      <p className="dz-clock-note" data-testid="dz-day-zero-note">
        {DAY_ZERO_LINE}
      </p>
      {row.demoTimeline ? (
        <p className="dz-demo" data-testid="dz-demo-timeline">
          <WarningIcon label="" size="small" />
          <span>
            <strong>Demo timeline:</strong> {DEMO_LINE}
          </span>
        </p>
      ) : null}
    </section>
  );
}

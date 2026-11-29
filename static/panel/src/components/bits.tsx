/** Small pieces shared by the panel's sections. */
import type { ReactNode } from 'react';
import Tooltip from '@atlaskit/tooltip';
import type { DetailKey } from '../../../../src/domain/types';
import { clockTime, longDate } from '../format';
import { CommentIcon, InformationCircleIcon, PersonIcon, PulseIcon, TagIcon } from '../../../shared/icons';

/** One icon per detail, so a card is recognizable by shape as well as by color. */
export const DETAIL_ICON: Record<DetailKey, typeof PersonIcon> = {
  patient: PersonIcon,
  reporter: CommentIcon,
  reaction: PulseIcon,
  product: TagIcon,
};

/** A small "i" that explains a word where it is first used. Works on hover and on keyboard focus. */
export function InfoTip(props: { label: string; text: string }) {
  return (
    <Tooltip content={props.text} position="top">
      {({ testId: _testId, ...trigger }) => (
        <button type="button" className="dz-info" aria-label={props.label} {...trigger}>
          <InformationCircleIcon label="" size="small" />
        </button>
      )}
    </Tooltip>
  );
}

/** A person's name, or a placeholder of about the same size while it loads, so the line never jumps. */
export function Who(props: { name: string | null }) {
  if (props.name === null) return <span className="dz-wait" role="img" aria-label="Loading a name" />;
  return <>{props.name}</>;
}

/** "Thu, Dec 3, 2026, 10:14 am". In a narrow column it breaks between the date and the time, never inside either. */
export function When(props: { at: string; timeZone: string }) {
  const time = clockTime(props.at, props.timeZone);
  return (
    <span>
      <span className="dz-nowrap">
        {longDate(props.at, props.timeZone)}
        {time ? ',' : ''}
      </span>
      {time ? ' ' : null}
      {time ? <span className="dz-nowrap">{time}</span> : null}
    </span>
  );
}

/** A link-styled button that jumps to a message in the Messages drawer. */
export function MessageLink(props: { label: string; quiet?: boolean; onClick: () => void; children?: ReactNode }) {
  return (
    <button type="button" className="dz-link" data-quiet={props.quiet ? '' : undefined} aria-label={props.label} onClick={props.onClick}>
      {props.children}
    </button>
  );
}

/** A section heading with its one-line explanation and an optional control on the right. */
export function SectionHead(props: { id: string; title: string; hint?: ReactNode; action?: ReactNode }) {
  return (
    <div className="dz-section-head">
      <div>
        <h2 id={props.id} className="dz-section-title">
          {props.title}
        </h2>
        {props.hint ? <p className="dz-section-hint">{props.hint}</p> : null}
      </div>
      {props.action}
    </div>
  );
}

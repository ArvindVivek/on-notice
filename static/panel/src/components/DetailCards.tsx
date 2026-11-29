/**
 * The four details a valid report needs, one card each, each in its own color (design 1.3 A).
 * A card is in one of three states: found (the customer's exact words and where they are),
 * not found yet (where On Notice looked, and what to do next), or confirmed missing (who said
 * so, and when). The same frame is used for the loading skeleton, so nothing jumps when the
 * real cards arrive.
 */
import { useId } from 'react';
import Tooltip from '@atlaskit/tooltip';
import type { PanelView } from '../../../../src/domain/api';
import type { Detail, DetailKey } from '../../../../src/domain/types';
import { DETAIL_KEYS } from '../../../../src/domain/types';
import { DETAIL_LABEL, lookedIn, quoted } from '../format';
import { LockIcon, WarningIcon } from '../../../shared/icons';
import { LoadingState } from '../kit';
import { DETAIL_ICON, InfoTip, MessageLink, When, Who } from './bits';

export const NOT_FOUND_HELP = 'On Notice looked through every message and did not find this. Ask the customer.';
export const CONFIRMED_MISSING_HELP = 'You asked the customer and they could not or would not say. Allowed only after a follow-up is logged.';
export const ASK_FIRST = 'Ask the customer first. The rules require a recorded attempt.';
export const REQUESTER_TEXT = 'The customer who sent this request';
export const HEARSAY_NOTE = 'Second-hand report: confirm with the person who had the reaction.';

/**
 * True when the patient's quoted words are the customer writing about themself ("I'm 29",
 * "I am 41 and pregnant"). The card then names the person in plain words, like the reporter
 * card, and keeps the quote under it as the evidence. This only changes the words on the
 * card: the rules still need the quote. It is narrow on purpose. The quote must come from a
 * customer's message, start with "I", and name nobody else ("my husband", "our son"); in
 * every other case the card shows the quote alone.
 */
export function writerIsPatient(quote: string, authorRole: string | undefined): boolean {
  if (authorRole !== 'customer') return false;
  return /^\s*i\b/i.test(quote) && !/\b(?:my|our)\b/i.test(quote);
}

function CardLabel({ k }: { k: DetailKey }) {
  const Icon = DETAIL_ICON[k];
  return (
    <h3 className="dz-detail-label">
      <Icon label="" size="small" />
      {DETAIL_LABEL[k]}
    </h3>
  );
}

/** "Mark confirmed missing": locked, with the reason in a tooltip, until a follow-up asked for this detail. */
function MarkMissing(props: { k: DetailKey; unlocked: boolean; busy: boolean; onClick: () => void }) {
  const reasonId = useId();
  const name = DETAIL_LABEL[props.k].toLowerCase();
  if (props.unlocked) {
    return (
      <button type="button" className="dz-card-action" disabled={props.busy} onClick={props.onClick} data-testid={`dz-mark-missing-${props.k}`}>
        <span>Mark confirmed missing</span>
        <span className="dz-sr">: {name}</span>
      </button>
    );
  }
  return (
    <Tooltip content={ASK_FIRST} position="bottom">
      {({ testId: _testId, ...trigger }) => (
        // The wrapper takes hover and keyboard focus, because a disabled button takes neither.
        <span className="dz-tip-wrap" tabIndex={0} data-testid={`dz-mark-missing-why-${props.k}`} {...trigger}>
          <button type="button" className="dz-card-action" disabled aria-describedby={reasonId} data-testid={`dz-mark-missing-${props.k}`}>
            <LockIcon label="" size="small" />
            <span>Mark confirmed missing</span>
            <span className="dz-sr">: {name}</span>
          </button>
          <span id={reasonId} className="dz-sr">
            {ASK_FIRST}
          </span>
        </span>
      )}
    </Tooltip>
  );
}

export interface DetailCardProps {
  k: DetailKey;
  detail: Detail;
  segments: PanelView['segments'];
  timeZone: string;
  hearsay: boolean;
  /** True once a logged follow-up asked the customer for this detail. */
  askedFor: boolean;
  /** The case is confirmed or closed: nothing on the card can be changed. */
  readOnly: boolean;
  busy: boolean;
  failed: boolean;
  nameOf: (accountId: string | undefined) => string | null;
  onShowMessage: (segmentId: string) => void;
  onDraft: () => void;
  onMarkMissing: () => void;
}

function Where(props: { detail: Detail; segments: PanelView['segments']; timeZone: string; onShowMessage: (segmentId: string) => void }) {
  const { detail } = props;
  const segment = props.segments.find((s) => s.id === detail.segmentId);
  if (!segment && !detail.foundAt) return null;
  return (
    <p className="dz-detail-meta">
      {segment ? (
        <MessageLink quiet label={`View ${segment.label.toLowerCase()}`} onClick={() => props.onShowMessage(segment.id)}>
          {segment.label}
        </MessageLink>
      ) : null}
      {detail.foundAt ? <When at={detail.foundAt} timeZone={props.timeZone} /> : null}
    </p>
  );
}

export function DetailCard(props: DetailCardProps) {
  const { k, detail } = props;
  const label = DETAIL_LABEL[k];

  let body;
  if (detail.state === 'found') {
    const writer = props.segments.find((s) => s.id === detail.segmentId)?.authorRole;
    const selfReport = k === 'patient' && detail.source === 'quote' && !!detail.quote && writerIsPatient(detail.quote, writer);
    body = (
      <>
        {detail.source === 'quote' && detail.quote ? (
          <>
            {selfReport ? <p className="dz-detail-text">{REQUESTER_TEXT}</p> : null}
            <p className="dz-quote">
              <mark className="dz-hl" data-kind={k}>
                {quoted(detail.quote)}
              </mark>
            </p>
          </>
        ) : (
          <p className="dz-detail-text">{REQUESTER_TEXT}</p>
        )}
        {k === 'patient' && props.hearsay ? (
          <p className="dz-detail-note">
            <WarningIcon label="" size="small" />
            <span>{HEARSAY_NOTE}</span>
          </p>
        ) : null}
        <Where detail={detail} segments={props.segments} timeZone={props.timeZone} onShowMessage={props.onShowMessage} />
      </>
    );
  } else if (detail.state === 'not-found-yet') {
    body = (
      <>
        <p className="dz-detail-state">
          {/* The "i" stays with the last word, so it is never alone on a line. */}
          Not found{' '}
          <span className="dz-nowrap">
            yet
            <InfoTip label={`What "not found yet" means`} text={NOT_FOUND_HELP} />
          </span>
        </p>
        <p className="dz-detail-help">Looked in: {lookedIn(detail.searchedSegmentIds)}</p>
        {props.readOnly ? null : (
          <>
            <p className="dz-detail-help">
              <button type="button" className="dz-link" onClick={props.onDraft} data-testid={`dz-draft-${k}`}>
                Draft reply
                <span className="dz-sr"> that asks for the {label.toLowerCase()}</span>
              </button>
            </p>
            <div className="dz-detail-foot">
              <MarkMissing k={k} unlocked={props.askedFor} busy={props.busy} onClick={props.onMarkMissing} />
              {props.failed ? (
                <p className="dz-alert" role="alert">
                  That was not saved. Try again.
                </p>
              ) : null}
            </div>
          </>
        )}
      </>
    );
  } else {
    body = (
      <>
        <p className="dz-detail-state">
          Confirmed{' '}
          <span className="dz-nowrap">
            missing
            <InfoTip label={`What "confirmed missing" means`} text={CONFIRMED_MISSING_HELP} />
          </span>
        </p>
        <p className="dz-detail-help">The customer was asked and could not or would not say.</p>
        <p className="dz-detail-meta">
          <span>
            By <Who name={props.nameOf(detail.confirmedMissingBy)} />
          </span>
          {detail.confirmedMissingAt ? <When at={detail.confirmedMissingAt} timeZone={props.timeZone} /> : null}
        </p>
      </>
    );
  }

  return (
    <article className="dz-detail" data-detail={k} data-state={detail.state} data-testid={`dz-detail-${k}`} aria-label={label}>
      <CardLabel k={k} />
      {body}
    </article>
  );
}

/** The four cards while a check is running: the real frame, colors and labels, with the kit skeleton inside. */
export function DetailCardsSkeleton() {
  return (
    <div className="dz-details" data-testid="dz-details-skeleton">
      {DETAIL_KEYS.map((k) => (
        <article key={k} className="dz-detail" data-detail={k} data-state="loading" aria-label={`${DETAIL_LABEL[k]}: checking`}>
          <CardLabel k={k} />
          <LoadingState layout="detail" rows={2} />
        </article>
      ))}
    </div>
  );
}

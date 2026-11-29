/**
 * A flagged request, top to bottom (design 1.3 A): the clock, the four details with their
 * quotes, the Messages drawer, the customer's own view (recorded, never acted on), the
 * seriousness decision, the follow-up, and the decisions a person can make.
 */
import { useState } from 'react';
import Button from '@atlaskit/button/new';
import type { CaseRow, PanelView } from '../../../../src/domain/api';
import type { CaseBody, DetailKey } from '../../../../src/domain/types';
import { DETAIL_KEYS } from '../../../../src/domain/types';
import { api } from '../api';
import { usePeople, type PanelContext } from '../context';
import { quoted } from '../format';
import { ChevronDownIcon, ChevronUpIcon } from '../../../shared/icons';
import { Actions } from './Actions';
import { SectionHead } from './bits';
import { ClockBlock } from './ClockBlock';
import { DetailCard } from './DetailCards';
import { FollowUp } from './FollowUp';
import { Messages } from './Messages';
import { Seriousness } from './Seriousness';

export const FOUR_DETAILS_TITLE = 'The four details';
export const FOUR_DETAILS_HELP = 'A report counts once it names a patient, a reporter, a reaction and a product.';
export const VIEW_RECORDED = 'Recorded. That does not change whether this is a case.';

const MESSAGES_ID = 'dz-messages';

function peopleOn(body: CaseBody): string[] {
  const ids = [
    body.seriousness.decidedBy,
    body.confirmedBy,
    body.notACase?.by,
    ...body.followUps.map((f) => f.byAccountId),
    ...DETAIL_KEYS.map((k) => body.details[k].confirmedMissingBy),
  ];
  return ids.filter((id): id is string => typeof id === 'string' && id !== '');
}

export function CasePanel(props: {
  view: PanelView;
  row: CaseRow;
  body: CaseBody;
  issueKey: string;
  ctx: PanelContext;
  onView: (view: PanelView) => void;
}) {
  const { view, row, body, issueKey, ctx } = props;
  const nameOf = usePeople(peopleOn(body), ctx);
  const [messages, setMessages] = useState<{ open: boolean; segmentId: string | null; tick: number }>({ open: false, segmentId: null, tick: 0 });
  const [draftRequest, setDraftRequest] = useState(0);
  const [marking, setMarking] = useState<DetailKey | null>(null);
  const [markFailed, setMarkFailed] = useState<DetailKey | null>(null);

  const readOnly = row.status === 'not-a-case' || row.status === 'confirmed';
  const showMessage = (segmentId: string) => setMessages((m) => ({ open: true, segmentId, tick: m.tick + 1 }));

  const markMissing = async (detail: DetailKey) => {
    setMarking(detail);
    setMarkFailed(null);
    const res = await api.confirmMissing({ issueKey, detail });
    setMarking(null);
    if (res.ok) props.onView(res.data);
    else setMarkFailed(detail);
  };

  return (
    <div className="dz-stack" data-testid="dz-case">
      <ClockBlock view={view} row={row} body={body} timeZone={ctx.timeZone} nameOf={nameOf} onShowMessage={showMessage} />

      <section aria-labelledby="dz-h-details">
        <SectionHead
          id="dz-h-details"
          title={FOUR_DETAILS_TITLE}
          hint={FOUR_DETAILS_HELP}
          action={
            <Button
              appearance="subtle"
              spacing="compact"
              iconAfter={messages.open ? ChevronUpIcon : ChevronDownIcon}
              aria-expanded={messages.open}
              aria-controls={MESSAGES_ID}
              onClick={() => setMessages((m) => ({ open: !m.open, segmentId: null, tick: m.tick + 1 }))}
              testId="dz-toggle-messages"
            >
              {messages.open ? 'Hide messages' : 'View messages'}
            </Button>
          }
        />
        <div className="dz-details" data-testid="dz-details">
          {DETAIL_KEYS.map((k) => (
            <DetailCard
              key={k}
              k={k}
              detail={body.details[k]}
              segments={view.segments}
              timeZone={ctx.timeZone}
              hearsay={body.flags.hearsay}
              askedFor={body.followUps.some((f) => f.askedFor.includes(k))}
              readOnly={readOnly}
              busy={marking === k}
              failed={markFailed === k}
              nameOf={nameOf}
              onShowMessage={showMessage}
              onDraft={() => setDraftRequest((n) => n + 1)}
              onMarkMissing={() => void markMissing(k)}
            />
          ))}
        </div>
        {messages.open ? (
          <Messages id={MESSAGES_ID} segments={view.segments} body={body} timeZone={ctx.timeZone} focus={{ segmentId: messages.segmentId, tick: messages.tick }} />
        ) : null}
      </section>

      {body.reporterView ? (
        <section className="dz-view" aria-label="The customer's view" data-testid="dz-reporter-view">
          <p>
            The customer wrote: <span className="dz-inline-quote">{quoted(body.reporterView.quote)}</span>
          </p>
          <p className="dz-view-fixed">{VIEW_RECORDED}</p>
        </section>
      ) : null}

      <Seriousness
        view={view}
        body={body}
        issueKey={issueKey}
        timeZone={ctx.timeZone}
        readOnly={readOnly}
        nameOf={nameOf}
        onView={props.onView}
        onShowMessage={showMessage}
      />

      <FollowUp
        body={body}
        issueKey={issueKey}
        timeZone={ctx.timeZone}
        readOnly={readOnly}
        draftRequest={draftRequest}
        nameOf={nameOf}
        onView={props.onView}
      />

      <Actions view={view} body={body} issueKey={issueKey} onView={props.onView} />
    </div>
  );
}

/**
 * "Ask the customer" (design 1.3 A). "Draft reply" fills an editable box from the backend's
 * fixed template (never AI); "Send reply" posts it as a public comment and logs the follow-up.
 * The log below is what unlocks "Mark confirmed missing" on a detail card.
 */
import { useEffect, useId, useRef, useState } from 'react';
import Button from '@atlaskit/button/new';
import TextArea from '@atlaskit/textarea';
import type { PanelView } from '../../../../src/domain/api';
import type { CaseBody, DetailKey } from '../../../../src/domain/types';
import { DETAIL_KEYS } from '../../../../src/domain/types';
import { api } from '../api';
import { DETAIL_LABEL, dateTime, listWords } from '../format';
import { CheckCircleIcon } from '../../../shared/icons';
import { SectionHead, Who } from './bits';

export const ASK_TITLE = 'Ask the customer';
export const ASK_HINT = 'A fixed template that asks only for what is still missing. Not written by AI.';

const theWords = (keys: readonly DetailKey[]): string => listWords(keys.map((k) => `the ${DETAIL_LABEL[k].toLowerCase()}`));

type Phase = 'idle' | 'drafting' | 'editing' | 'sending';
type Notice = null | 'sent' | 'draft-failed' | 'send-failed';

export function FollowUp(props: {
  body: CaseBody;
  issueKey: string;
  timeZone: string;
  /** The case is confirmed or closed: the log is shown, and no reply can be sent. */
  readOnly: boolean;
  /** Goes up by one each time a detail card's "Draft reply" shortcut is used. */
  draftRequest: number;
  nameOf: (accountId: string | undefined) => string | null;
  onView: (view: PanelView) => void;
}) {
  const { body, issueKey } = props;
  const [phase, setPhase] = useState<Phase>('idle');
  const [notice, setNotice] = useState<Notice>(null);
  const [text, setText] = useState('');
  const [askedFor, setAskedFor] = useState<DetailKey[]>([]);
  const fieldId = useId();
  const root = useRef<HTMLElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const phaseNow = useRef<Phase>('idle');
  phaseNow.current = phase;

  const missing = DETAIL_KEYS.filter((k) => body.details[k].state === 'not-found-yet');
  // False when a detail is confirmed missing: then nothing is open, but not everything was found.
  const allFound = DETAIL_KEYS.every((k) => body.details[k].state === 'found');

  const draft = async () => {
    if (phaseNow.current !== 'idle') return;
    setPhase('drafting');
    setNotice(null);
    const res = await api.draftReply({ issueKey });
    if (res.ok) {
      setText(res.data.text);
      setAskedFor(res.data.askedFor);
      setPhase('editing');
    } else {
      setPhase('idle');
      setNotice('draft-failed');
    }
  };

  // A detail card asked for a draft: start one (or keep the one being edited) and bring this section into view.
  const lastRequest = useRef(props.draftRequest);
  useEffect(() => {
    if (props.draftRequest === lastRequest.current) return;
    lastRequest.current = props.draftRequest;
    void draft();
    if (typeof root.current?.scrollIntoView === 'function') root.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    field.current?.focus({ preventScroll: true });
    // `draft` reads the current phase through a ref, so it is left out of the list on purpose.
  }, [props.draftRequest]);

  // Put the cursor in the box as soon as the draft lands.
  useEffect(() => {
    if (phase === 'editing') field.current?.focus({ preventScroll: true });
  }, [phase]);

  const send = async () => {
    setPhase('sending');
    setNotice(null);
    const res = await api.sendReply({ issueKey, text, askedFor });
    if (res.ok) {
      setPhase('idle');
      setText('');
      setAskedFor([]);
      setNotice('sent');
      props.onView(res.data);
    } else {
      setPhase('editing');
      setNotice('send-failed');
    }
  };

  const open = phase === 'editing' || phase === 'sending';

  return (
    <section className="dz-rule" aria-labelledby="dz-h-ask" ref={root} data-testid="dz-follow-up">
      <SectionHead id="dz-h-ask" title={ASK_TITLE} hint={props.readOnly ? undefined : ASK_HINT} />

      {props.readOnly ? null : open ? (
        <div className="dz-draft">
          <label htmlFor={fieldId} className="dz-field-label">
            Reply to the customer
          </label>
          <TextArea
            id={fieldId}
            ref={field}
            value={text}
            onChange={(e) => setText(e.target.value)}
            minimumRows={9}
            // The box grows with the text, so the whole public comment is in view before it is sent.
            resize="smart"
            maxHeight="none"
            isDisabled={phase === 'sending'}
            testId="dz-reply-text"
          />
          <div className="dz-draft-row">
            <Button appearance="primary" isDisabled={text.trim() === ''} isLoading={phase === 'sending'} onClick={() => void send()} testId="dz-send-reply">
              Send reply
            </Button>
            <Button
              appearance="subtle"
              isDisabled={phase === 'sending'}
              onClick={() => {
                setPhase('idle');
                setText('');
                setNotice(null);
              }}
            >
              Discard
            </Button>
            {notice === 'send-failed' ? (
              <p className="dz-alert" role="alert">
                The reply was not sent. Try again.
              </p>
            ) : (
              <p>
                Posts a public comment on this request, as you.
                {askedFor.length > 0 ? ` Asks for ${theWords(askedFor)}.` : ''}
              </p>
            )}
          </div>
        </div>
      ) : (
        <div className="dz-draft-row">
          <Button isLoading={phase === 'drafting'} onClick={() => void draft()} testId="dz-draft-reply">
            Draft reply
          </Button>
          {notice === 'sent' ? (
            <p className="dz-ok" role="status">
              <CheckCircleIcon label="" size="small" />
              Reply sent and logged.
            </p>
          ) : notice === 'draft-failed' ? (
            <p className="dz-alert" role="alert">
              The draft could not be made. Try again.
            </p>
          ) : (
            <p>
              {missing.length > 0
                ? `Still to ask for: ${theWords(missing)}.`
                : allFound
                  ? 'All four details are found, so a reply is optional.'
                  : 'Nothing is left to ask for, so a reply is optional.'}
            </p>
          )}
        </div>
      )}

      {body.followUps.length > 0 ? (
        <div className="dz-followups" data-testid="dz-follow-ups">
          <h3 className="dz-label">Follow-ups</h3>
          <ol>
            {body.followUps.map((f) => (
              <li key={`${f.commentId}|${f.at}`}>
                <b>{dateTime(f.at, props.timeZone)}</b> by <Who name={props.nameOf(f.byAccountId)} />:{' '}
                {f.askedFor.length > 0 ? `asked for ${theWords(f.askedFor)}` : 'sent a reply'}
              </li>
            ))}
          </ol>
        </div>
      ) : props.readOnly ? (
        <p className="dz-section-hint">No follow-up was sent.</p>
      ) : null}
    </section>
  );
}

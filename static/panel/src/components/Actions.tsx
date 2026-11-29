/**
 * The decisions a person makes on a case: confirm it, close it as not a case, or copy the
 * handoff summary (design 1.3 A). "Confirm case" unlocks only when all four details are found
 * or confirmed missing and seriousness is decided, and the panel says what is still open.
 */
import { useEffect, useId, useRef, useState } from 'react';
import Button from '@atlaskit/button/new';
import { Radio } from '@atlaskit/radio';
import TextArea from '@atlaskit/textarea';
import Textfield from '@atlaskit/textfield';
import type { PanelView } from '../../../../src/domain/api';
import type { CaseBody, NotACaseReason } from '../../../../src/domain/types';
import { DETAIL_KEYS } from '../../../../src/domain/types';
import { api } from '../api';
import { DETAIL_LABEL, NOT_A_CASE_REASONS, listWords } from '../format';
import { CheckCircleIcon, CopyIcon } from '../../../shared/icons';

/** The shortest note that explains an "Other" reason (design 1.3 A). */
export const MIN_NOTE = 10;
const KEY_SHAPE = /^[A-Za-z][A-Za-z0-9_]*-\d+$/;

/** What still blocks "Confirm case", in words. Empty when it can be confirmed. */
export function stillOpen(body: CaseBody): string[] {
  const open: string[] = [];
  const missing = DETAIL_KEYS.filter((k) => body.details[k].state === 'not-found-yet').map((k) => `the ${DETAIL_LABEL[k].toLowerCase()}`);
  if (missing.length > 0) open.push(`${listWords(missing)} ${missing.length === 1 ? 'is' : 'are'} found or confirmed missing`);
  if (body.seriousness.decided === null) open.push('seriousness is decided');
  return open;
}

/**
 * The "Not a case..." dialog. The reason is required and there are exactly five; what the
 * customer thinks caused the problem is not one of them. It opens in place, next to the button
 * that opened it, because a centered modal inside a tall panel frame can land off screen.
 */
export function NotACaseDialog(props: {
  issueKey: string;
  onCancel: () => void;
  onSaved: (view: PanelView) => void;
}) {
  const [reason, setReason] = useState<NotACaseReason | null>(null);
  const [duplicateOf, setDuplicateOf] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const titleId = useId();
  const keyId = useId();
  const noteId = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    if (typeof root.current?.scrollIntoView === 'function') root.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);

  const key = duplicateOf.trim().toUpperCase();
  const noteLength = note.trim().length;
  let need: string | null = null;
  if (reason === null) need = 'Choose a reason.';
  else if (reason === 'duplicate' && !KEY_SHAPE.test(key)) need = 'Enter the key of the other request, such as SUP-118.';
  else if (reason === 'duplicate' && key === props.issueKey.toUpperCase()) need = 'Enter a different request, not this one.';
  else if (reason === 'other' && noteLength < MIN_NOTE) need = `Write at least ${MIN_NOTE} characters. ${noteLength} so far.`;

  const save = async () => {
    if (reason === null || need !== null) return;
    setBusy(true);
    setFailed(false);
    const res = await api.markNotACase({
      issueKey: props.issueKey,
      reason,
      ...(reason === 'duplicate' ? { duplicateOf: key } : {}),
      ...(reason === 'other' ? { note: note.trim() } : {}),
    });
    setBusy(false);
    if (res.ok) props.onSaved(res.data);
    else setFailed(true);
  };

  return (
    <div
      className="dz-dialog"
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      ref={root}
      data-testid="dz-not-a-case-dialog"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !busy) {
          e.stopPropagation();
          props.onCancel();
        }
      }}
    >
      <div>
        <h3 id={titleId} className="dz-section-title">
          Close as not a case
        </h3>
        <p className="dz-section-hint">Choose a reason. It is saved to the audit log. The customer&apos;s own view of the cause is not a reason to close.</p>
      </div>
      <div className="dz-dialog-options" role="radiogroup" aria-labelledby={titleId}>
        {NOT_A_CASE_REASONS.map((r) => (
          <div key={r.id}>
            <Radio
              name="dz-not-a-case-reason"
              value={r.id}
              label={r.label}
              isChecked={reason === r.id}
              isDisabled={busy}
              onChange={() => {
                setReason(r.id);
                setFailed(false);
              }}
            />
            {r.id === 'duplicate' && reason === 'duplicate' ? (
              <div className="dz-dialog-extra">
                <label htmlFor={keyId}>Request key</label>
                <Textfield
                  id={keyId}
                  value={duplicateOf}
                  onChange={(e) => setDuplicateOf(e.currentTarget.value)}
                  placeholder="SUP-118"
                  isCompact
                  isDisabled={busy}
                  autoComplete="off"
                />
              </div>
            ) : null}
            {r.id === 'other' && reason === 'other' ? (
              <div className="dz-dialog-extra">
                <label htmlFor={noteId}>Reason, in your own words</label>
                <TextArea id={noteId} value={note} onChange={(e) => setNote(e.target.value)} minimumRows={2} resize="vertical" isDisabled={busy} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <div className="dz-dialog-actions">
        <p className={failed ? 'dz-alert' : 'dz-section-hint'} role={failed ? 'alert' : undefined} data-testid="dz-not-a-case-need">
          {failed ? 'That was not saved. Try again.' : (need ?? 'The case stays in Cases under "Closed as not a case".')}
        </p>
        <Button appearance="subtle" isDisabled={busy} onClick={props.onCancel}>
          Cancel
        </Button>
        <Button appearance="primary" isDisabled={need !== null} isLoading={busy} onClick={() => void save()} testId="dz-not-a-case-save">
          Close as not a case
        </Button>
      </div>
    </div>
  );
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (err) {
    // The panel frame may not be allowed to use the clipboard. The summary is shown instead.
    console.error('On Notice: could not copy to the clipboard', err);
    return false;
  }
}

type Summary = { text: string; copied: boolean } | null;

export function Actions(props: {
  view: PanelView;
  body: CaseBody;
  issueKey: string;
  onView: (view: PanelView) => void;
}) {
  const { body, issueKey } = props;
  const status = props.view.caseRow?.status;
  const closed = status === 'not-a-case';
  const confirmed = status === 'confirmed';
  const open = stillOpen(body);

  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState<null | 'confirm' | 'copy'>(null);
  const [failed, setFailed] = useState<null | 'confirm' | 'copy'>(null);
  const [summary, setSummary] = useState<Summary>(null);
  const notACaseButton = useRef<HTMLButtonElement>(null);
  const summaryId = useId();

  const closeDialog = () => {
    setDialog(false);
    // Focus goes back to the button that opened the dialog.
    window.setTimeout(() => notACaseButton.current?.focus({ preventScroll: true }), 0);
  };

  const confirm = async () => {
    setBusy('confirm');
    setFailed(null);
    const res = await api.confirmCase({ issueKey });
    setBusy(null);
    if (res.ok) props.onView(res.data);
    else setFailed('confirm');
  };

  const copy = async () => {
    setBusy('copy');
    setFailed(null);
    const res = await api.handoffSummary({ issueKey });
    if (!res.ok) {
      setBusy(null);
      setFailed('copy');
      return;
    }
    const copied = await copyText(res.data.text);
    setBusy(null);
    setSummary({ text: res.data.text, copied });
  };

  return (
    <section className="dz-rule" aria-label="Decide" data-testid="dz-actions">
      {dialog ? (
        <NotACaseDialog
          issueKey={issueKey}
          onCancel={closeDialog}
          onSaved={(view) => {
            setDialog(false);
            props.onView(view);
          }}
        />
      ) : (
        <>
          <div className="dz-actions">
            {closed || confirmed ? null : (
              <Button appearance="primary" isDisabled={open.length > 0} isLoading={busy === 'confirm'} onClick={() => void confirm()} testId="dz-confirm-case">
                Confirm case
              </Button>
            )}
            {closed ? null : (
              <Button ref={notACaseButton} onClick={() => setDialog(true)} testId="dz-not-a-case">
                Not a case...
              </Button>
            )}
            <Button appearance={closed || confirmed ? 'default' : 'subtle'} iconBefore={CopyIcon} isLoading={busy === 'copy'} onClick={() => void copy()} testId="dz-copy-summary">
              Copy handoff summary
            </Button>
          </div>
          {failed ? (
            <p className="dz-actions-note dz-alert" role="alert">
              {failed === 'confirm' ? 'The case was not confirmed. Try again.' : 'The summary could not be made. Try again.'}
            </p>
          ) : !closed && !confirmed && open.length > 0 ? (
            <p className="dz-actions-note" data-testid="dz-confirm-needs">
              Confirm case unlocks once {listWords(open)}.
            </p>
          ) : null}
        </>
      )}

      {summary ? (
        <div className="dz-summary" data-testid="dz-summary">
          <p className={summary.copied ? 'dz-ok' : 'dz-section-hint'} role="status">
            {summary.copied ? (
              <>
                <CheckCircleIcon label="" size="small" />
                Copied. This is what is on your clipboard.
              </>
            ) : (
              'Copying is blocked here. Select the text below and copy it.'
            )}
          </p>
          <label htmlFor={summaryId} className="dz-sr">
            Handoff summary
          </label>
          {/* "smart" grows the box to fit the whole summary, so no line is cut in half. The default
              cap is half the frame's height, and a panel frame can be short, so the cap is lifted.
              The wrapper must not be a flex column (see .dz-summary in panel.css). */}
          <TextArea id={summaryId} value={summary.text} isReadOnly minimumRows={4} resize="smart" maxHeight="none" onFocus={(e) => e.target.select()} />
        </div>
      ) : null}
    </section>
  );
}

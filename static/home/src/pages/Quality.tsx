/**
 * The Check quality tab (design 1.3 D, WP13). One table, four rows, all on the same fast model:
 * Day Zero as measured when built, Day Zero on this site, the plain prompt and the careful prompt.
 * The first three columns are the ones a single prompt cannot fill reliably, because code does
 * that work in Day Zero.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import CheckCircleIcon from '@atlaskit/icon/core/check-circle';
import ChevronDownIcon from '@atlaskit/icon/core/chevron-down';
import ChevronRightIcon from '@atlaskit/icon/core/chevron-right';
import CrossCircleIcon from '@atlaskit/icon/core/cross-circle';
import { ErrorState, JobProgress, LoadingState } from '@kit/ui';
import type { EvalRow, QualityView } from '../../../../src/domain/api';
import { api } from '../api';
import { ACCENT_VAR, detailVars } from '../theme';

/**
 * CONTRACT GAP: QualityView carries no prompt text. WP5 is meant to export the real texts; until
 * it does, these placeholders stand in. The plain text is the one design 1.3 D prints verbatim.
 * The careful text below is a PLACEHOLDER written from the design's description, not WP5's prompt.
 */
export const PLACEHOLDER_PLAIN_PROMPT =
  'Does this support ticket mention a possible side effect? Answer yes or no.';
export const PLACEHOLDER_CAREFUL_PROMPT = [
  'PLACEHOLDER until WP5 exports the real careful prompt.',
  'You read one support ticket. Decide whether it reports a possible side effect of a product.',
  'A valid report needs four details: the patient, the reporter, the reaction and the product.',
  'The reporter’s opinion that the product did not cause the reaction does not clear a report.',
  'The reporting clock runs for 15 business days from the message where the last detail arrived.',
  'Answer yes or no, give the start date, and quote the words that support each detail.',
].join('\n');

/** Tickets in the locked set (design 1.3 D subtitle). */
const TICKET_TOTAL = 100;

const COLUMNS = [
  'Gives a start date',
  'Quotes checked against the text',
  'Trap tickets wrongly cleared',
  'Found',
  'False alarms',
] as const;

const REFUSED_MESSAGES = {
  'already-today': 'Already run today. You can run it again tomorrow.',
  'no-project': 'Pick a service project in Settings first. Day Zero checks nothing until a project is chosen.',
} as const;
type Refusal = keyof typeof REFUSED_MESSAGES;

export interface QualityProps {
  /** Full text of the plain prompt. Defaults to the placeholder until WP5 exports it. */
  plainPrompt?: string;
  /** Full text of the careful prompt. Defaults to the placeholder until WP5 exports it. */
  carefulPrompt?: string;
}

/** Written-out date, in UTC so every viewer reads the same day: "Thu, Dec 3, 2026". */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function startDateText(row: EvalRow): string {
  return row.dayZeroRight ? `${row.dayZeroRight[0]} of ${row.dayZeroRight[1]} right` : 'Cannot give a date';
}

export function quotesText(row: EvalRow): string {
  if (!row.quotesChecked) return 'No quotes';
  const [inText, shown] = row.quotesChecked;
  if (shown === 0) return 'No quotes';
  return inText === shown ? `All ${shown} checked word for word` : `${inText} of ${shown} were in the text`;
}

export function trapsText(row: EvalRow): string {
  return `${row.trapsWronglyCleared[0]} of ${row.trapsWronglyCleared[1]}`;
}

export function foundText(row: EvalRow): string {
  return `${row.found[0]} of ${row.found[1]} real cases`;
}

export function falseAlarmsText(row: EvalRow): string {
  if (row.flagged === 0) return 'No flags';
  return `${row.falseAlarms} of ${row.flagged} flags were not cases`;
}

/** The tooltip for False alarms: the precision number, spelled out. */
export function precisionText(row: EvalRow): string {
  if (row.flagged === 0) return 'Nothing was flagged.';
  return `${row.flagged - row.falseAlarms} of ${row.flagged} flags were real cases.`;
}

/**
 * How many tickets a stopped run got through. EvalRow has no such count (contract gap), so a
 * row may carry an optional `ticketsChecked`. Without it the page cannot name N and says so
 * plainly instead of guessing: found and flagged only count the cases and flags, never the
 * ordinary tickets, so any number built from them would be a made-up N.
 */
export function stoppedText(row: EvalRow): string {
  const n = (row as EvalRow & { ticketsChecked?: number }).ticketsChecked;
  return typeof n === 'number'
    ? `Stopped at today's AI limit after ${n} of ${TICKET_TOTAL} tickets.`
    : `Stopped at today's AI limit before all ${TICKET_TOTAL} tickets were checked.`;
}

function shortHash(hash: string): string {
  return hash.slice(0, 12);
}

const cellStyle = { padding: '10px 12px', textAlign: 'left', verticalAlign: 'top', borderBottom: '1px solid var(--ds-border, #DCDFE4)' } as const;
const mutedStyle = { color: 'var(--ds-text-subtle, #505258)', fontSize: 13, margin: '4px 0 0' } as const;
const promptBoxStyle = {
  margin: '8px 0 0',
  padding: 8,
  borderRadius: 4,
  background: 'var(--ds-background-neutral, #F1F2F4)',
  whiteSpace: 'pre-wrap',
  fontFamily: 'inherit',
  fontSize: 13,
} as const;

function RowCells({ row }: { row: EvalRow }) {
  return (
    <>
      <td style={cellStyle}>{startDateText(row)}</td>
      <td style={cellStyle}>{quotesText(row)}</td>
      <td style={cellStyle}>{trapsText(row)}</td>
      <td style={cellStyle}>{foundText(row)}</td>
      <td style={cellStyle} title={precisionText(row)}>
        {falseAlarmsText(row)}
      </td>
    </>
  );
}

function Toggle(props: { open: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-expanded={props.open}
      onClick={props.onClick}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: 0, border: 0, background: 'none', color: ACCENT_VAR, cursor: 'pointer', font: 'inherit' }}
    >
      {props.open ? <ChevronDownIcon label="" /> : <ChevronRightIcon label="" />}
      {props.children}
    </button>
  );
}

function TrapResult({ value }: { value: 'pass' | 'miss' | 'n/a' }) {
  if (value === 'n/a') return <span>Not scored</span>;
  const pass = value === 'pass';
  return (
    <span style={{ ...detailVars(pass ? 'product' : 'reaction'), display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 4 }}>
      {pass ? <CheckCircleIcon label="" /> : <CrossCircleIcon label="" />}
      {pass ? 'Pass' : 'Miss'}
    </span>
  );
}

export default function Quality(props: QualityProps = {}) {
  const plainPrompt = props.plainPrompt ?? PLACEHOLDER_PLAIN_PROMPT;
  const carefulPrompt = props.carefulPrompt ?? PLACEHOLDER_CAREFUL_PROMPT;

  const [view, setView] = useState<QualityView | null>(null);
  const [failed, setFailed] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCareful, setShowCareful] = useState(false);
  const [showTraps, setShowTraps] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    const result = await api.getQuality();
    if (!alive.current) return;
    if (result.ok) {
      setView(result.data);
      setJobId(result.data.jobId ?? null);
      setFailed(false);
    } else {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const retry = () => {
    setFailed(false);
    setView(null);
    void load();
  };

  const startRun = async () => {
    setStarting(true);
    setNotice(null);
    const result = await api.rerunEval();
    if (!alive.current) return;
    setStarting(false);
    if (!result.ok) {
      setNotice('Day Zero could not start the check. Try again in a moment.');
    } else if ('refused' in result.data) {
      setNotice(REFUSED_MESSAGES[result.data.refused as Refusal]);
    } else {
      setJobId(result.data.jobId);
    }
  };

  const runDone = async (status: 'done' | 'failed') => {
    if (status === 'failed') {
      setJobId(null);
      setNotice('The check did not finish. Nothing was lost, and you can try again.');
      return;
    }
    // Keep the progress bar up until the new row is ready, so the table never jumps.
    setFinishing(true);
    await load();
    if (alive.current) setFinishing(false);
  };

  if (failed) return <ErrorState title="Check quality could not load." onRetry={retry} />;
  if (!view) return <LoadingState layout="table" rows={4} />;

  const running = jobId !== null;
  const { reference, site, baseline, careful } = view;
  const idleMessage = !view.canRerun
    ? site
      ? REFUSED_MESSAGES['already-today']
      : REFUSED_MESSAGES['no-project']
    : null;
  const accentHead = { ...cellStyle, borderLeft: `4px solid ${ACCENT_VAR}` } as const;

  const progress = running ? (
    <div>
      <JobProgress jobId={jobId} onDone={(status) => void runDone(status)} />
      {finishing ? <p style={mutedStyle}>Finishing up</p> : null}
    </div>
  ) : null;

  return (
    <div data-testid="dz-quality">
      <h2 style={{ margin: '0 0 4px', fontSize: 20 }}>How well does Day Zero find side effects?</h2>
      <p style={{ margin: '0 0 16px', color: 'var(--ds-text-subtle, #505258)' }}>
        100 made-up support tickets. The right answers were written and locked before Day Zero&apos;s instructions were tuned.
      </p>

      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
          <thead>
            <tr>
              <th scope="col" style={cellStyle}>
                Check
              </th>
              {COLUMNS.map((c) => (
                <th key={c} scope="col" style={cellStyle}>
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr data-row="reference">
              <th scope="row" style={accentHead}>
                Day Zero (measured when built)
              </th>
              <RowCells row={reference} />
            </tr>

            <tr data-row="site">
              {site ? (
                <>
                  <th scope="row" style={accentHead}>
                    {`Day Zero (measured on your site, ${formatDay(site.ranAt)})`}
                    {site.status === 'stopped-daily-limit' ? <p style={mutedStyle}>{stoppedText(site)}</p> : null}
                  </th>
                  <RowCells row={site} />
                </>
              ) : (
                <>
                  <th scope="row" style={accentHead}>
                    Day Zero (measured on your site)
                  </th>
                  <td colSpan={COLUMNS.length} style={cellStyle}>
                    {progress ?? (
                      <div>
                        <Button appearance="primary" isDisabled={starting || !view.canRerun} onClick={() => void startRun()}>
                          Run it on this site
                        </Button>
                        <p style={mutedStyle}>Takes about 10 minutes and uses about half of today&apos;s AI limit.</p>
                        {idleMessage && !notice ? <p style={mutedStyle}>{idleMessage}</p> : null}
                      </div>
                    )}
                  </td>
                </>
              )}
            </tr>

            <tr data-row="baseline">
              <th scope="row" style={cellStyle}>
                Plain prompt (one line)
                <p style={{ ...mutedStyle, fontWeight: 400 }}>{plainPrompt}</p>
              </th>
              <RowCells row={baseline} />
            </tr>

            <tr data-row="careful">
              <th scope="row" style={cellStyle}>
                Careful prompt
                <p style={{ ...mutedStyle, fontWeight: 400 }}>
                  A strong single prompt on the same model, so the comparison is not against a weak one.
                </p>
                <div style={{ fontWeight: 400, marginTop: 4 }}>
                  <Toggle open={showCareful} onClick={() => setShowCareful((v) => !v)}>
                    {showCareful ? 'Hide prompt' : 'Show prompt'}
                  </Toggle>
                </div>
                {showCareful ? (
                  <pre data-testid="careful-prompt" style={{ ...promptBoxStyle, fontWeight: 400 }}>
                    {carefulPrompt}
                  </pre>
                ) : null}
              </th>
              <RowCells row={careful} />
            </tr>
          </tbody>
        </table>
      </div>

      {notice ? (
        <p role="status" data-testid="rerun-notice" style={{ margin: '12px 0 0' }}>
          {notice}
        </p>
      ) : null}
      {site && running ? <div style={{ marginTop: 12 }}>{progress}</div> : null}

      <div style={{ marginTop: 12 }}>
        {reference.quotesDropped !== null ? (
          <p style={{ margin: '0 0 4px' }}>Quotes dropped because they were not in the text: {reference.quotesDropped}.</p>
        ) : null}
        {site && site.quotesDropped !== null ? (
          <p style={{ margin: '0 0 4px' }}>
            Quotes dropped because they were not in the text (this site): {site.quotesDropped}.
          </p>
        ) : null}
        <p style={mutedStyle}>
          A small number here shows the check runs: Day Zero throws away any quote the model proposes that is not in the ticket.
        </p>
      </div>

      <div style={{ marginTop: 16 }}>
        <Toggle open={showTraps} onClick={() => setShowTraps((v) => !v)}>
          Trap tickets
        </Toggle>
        <p style={mutedStyle}>A trap is a ticket built to catch a known mistake, such as &quot;the customer said it&apos;s unrelated&quot;.</p>
        {showTraps ? (
          <table data-testid="trap-list" style={{ width: '100%', borderCollapse: 'collapse', marginTop: 8 }}>
            <thead>
              <tr>
                <th scope="col" style={cellStyle}>
                  Trap
                </th>
                <th scope="col" style={cellStyle}>
                  Day Zero
                </th>
                <th scope="col" style={cellStyle}>
                  Plain prompt
                </th>
                <th scope="col" style={cellStyle}>
                  Careful prompt
                </th>
              </tr>
            </thead>
            <tbody>
              {view.traps.map((t) => (
                <tr key={t.id} data-trap={t.id}>
                  <th scope="row" style={cellStyle}>
                    {t.id}: {t.label}
                  </th>
                  <td style={cellStyle}>
                    <TrapResult value={t.dayzero} />
                  </td>
                  <td style={cellStyle}>
                    <TrapResult value={t.baseline} />
                  </td>
                  <td style={cellStyle}>
                    <TrapResult value={t.careful} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
      </div>

      <footer data-testid="quality-footer" style={{ marginTop: 24, borderTop: '1px solid var(--ds-border, #DCDFE4)', paddingTop: 12 }}>
        <p style={{ margin: '0 0 4px' }}>
          Labels hash: <code title={view.labelsHash}>{shortHash(view.labelsHash)}</code> (a fingerprint of the locked right answers).
          Prompt hash: <code title={view.promptHash}>{shortHash(view.promptHash)}</code> (a fingerprint of Day Zero&apos;s instructions).
        </p>
        <p style={{ margin: '0 0 8px' }}>Sample tickets were written with AI help.</p>
        {site ? (
          <div>
            <Button isDisabled={starting || running || !view.canRerun} onClick={() => void startRun()}>
              Run again
            </Button>
            {idleMessage && !notice ? <p style={mutedStyle}>{idleMessage}</p> : null}
          </div>
        ) : null}
      </footer>
    </div>
  );
}

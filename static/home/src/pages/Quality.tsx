/**
 * The Check quality tab (design 1.3 D, WP13). First the proof in plain words: On Notice against
 * a one-line prompt, one sentence and five numbers. Then the full table, four rows, all on the
 * same fast model: On Notice as measured when built, On Notice on this site, the plain prompt
 * and the careful prompt. The first three columns are the ones a single prompt cannot fill
 * reliably, because code does that work in On Notice.
 */
import { useCallback, useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import Tooltip from '@atlaskit/tooltip';
import { JobProgress } from '@kit/ui';
import { CheckCircleIcon, ChevronDownIcon, ChevronRightIcon, CrossCircleIcon } from '../../../shared/icons';
import { CAREFUL_PROMPT_TEXT, PLAIN_PROMPT_TEXT } from '../../../../src/ai/promptText';
import type { EvalRow, QualityView } from '../../../../src/domain/api';
import { api } from '../api';
import { QualitySkeleton } from '../components/Skeletons';
import { Failed } from '../components/States';
import { detailVars } from '../theme';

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
  'no-project': 'Pick a service project in Settings first. On Notice checks nothing until a project is chosen.',
} as const;
type Refusal = keyof typeof REFUSED_MESSAGES;

/** Shown on the disabled run buttons for a person who is not a Jira admin or project admin. */
export const ADMIN_ONLY_RUN_MESSAGE = 'Only a Jira admin can run the quality check on this site. It uses about half of the daily AI limit.';

/** A run button; for a non-admin it is disabled and wrapped so its tooltip still shows on hover and focus. */
function RunButton({ adminOnly, children, ...props }: { adminOnly: boolean; children: ReactNode } & ComponentProps<typeof Button>) {
  if (!adminOnly) return <Button {...props}>{children}</Button>;
  return (
    <Tooltip content={ADMIN_ONLY_RUN_MESSAGE}>
      {(tooltipProps) => (
        <span {...tooltipProps} tabIndex={0} aria-label={ADMIN_ONLY_RUN_MESSAGE} data-testid="dz-admin-only-run" style={{ display: 'inline-block' }}>
          <Button {...props} isDisabled>
            {children}
          </Button>
        </span>
      )}
    </Tooltip>
  );
}

export interface QualityProps {
  /** Full text of the plain prompt. Defaults to the one the eval sends (WP5). */
  plainPrompt?: string;
  /** Full text of the careful prompt. Defaults to the one the eval sends (WP5). */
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

/**
 * The proof in one sentence pair, built from the two rows so it can never drift from the
 * table: what On Notice did, then what a one-line prompt did on the same tickets.
 */
export function proofText(ours: EvalRow, plain: EvalRow): string {
  const dated = ours.dayZeroRight ? ` and gave the right start date for ${ours.dayZeroRight[0]}` : '';
  const lacks = [
    plain.dayZeroRight ? null : 'no start date',
    plain.quotesChecked && plain.quotesChecked[1] > 0 ? null : 'no quotes to check',
  ].filter((v): v is string => v !== null);
  return (
    `On Notice found ${ours.found[0]} of ${ours.found[1]} real cases${dated}. ` +
    `A one-line prompt on the same AI model found ${plain.found[0]}${lacks.length > 0 ? `, with ${lacks.join(' and ')}` : ''}.`
  );
}

export interface Measure {
  label: string;
  ours: string;
  plain: string;
  /** A count of mistakes: the tile says so, since a big number in the accent color reads as good. */
  fewerIsBetter?: true;
}

export const FEWER_IS_BETTER = 'Fewer is better.';

/** The five numbers under the proof sentence: ours, and the plain prompt's for the same measure. */
export function measures(ours: EvalRow, plain: EvalRow): Measure[] {
  const pair = (p: [number, number] | null, none: string): string => (p && p[1] > 0 ? `${p[0]} of ${p[1]}` : none);
  const flags = (r: EvalRow): string => (r.flagged > 0 ? `${r.falseAlarms} of ${r.flagged}` : 'no flags');
  return [
    { label: 'Real cases found', ours: pair(ours.found, 'None'), plain: pair(plain.found, 'none') },
    { label: 'Right start date', ours: pair(ours.dayZeroRight, 'No date'), plain: pair(plain.dayZeroRight, 'no date') },
    { label: 'Quotes checked', ours: pair(ours.quotesChecked, 'No quotes'), plain: pair(plain.quotesChecked, 'no quotes') },
    {
      label: 'Traps wrongly cleared',
      ours: pair(ours.trapsWronglyCleared, 'None'),
      plain: pair(plain.trapsWronglyCleared, 'none'),
      fewerIsBetter: true,
    },
    { label: 'False alarms', ours: flags(ours), plain: flags(plain), fewerIsBetter: true },
  ];
}

function shortHash(hash: string): string {
  return hash.slice(0, 12);
}

function RowCells({ row }: { row: EvalRow }) {
  return (
    <>
      <td>{startDateText(row)}</td>
      <td>{quotesText(row)}</td>
      <td>{trapsText(row)}</td>
      <td>{foundText(row)}</td>
      <td title={precisionText(row)}>{falseAlarmsText(row)}</td>
    </>
  );
}

function Toggle(props: { open: boolean; controls?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="dz-toggle" aria-expanded={props.open} aria-controls={props.open ? props.controls : undefined} onClick={props.onClick}>
      {props.open ? <ChevronDownIcon label="" /> : <ChevronRightIcon label="" />}
      {props.children}
    </button>
  );
}

function TrapResult({ value }: { value: 'pass' | 'miss' | 'n/a' }) {
  if (value === 'n/a') return <span className="dz-cell-quiet">Not scored</span>;
  const pass = value === 'pass';
  return (
    <span className="dz-pill" style={{ ...detailVars(pass ? 'product' : 'reaction'), height: 24 }}>
      {pass ? <CheckCircleIcon label="" /> : <CrossCircleIcon label="" />}
      {pass ? 'Pass' : 'Miss'}
    </span>
  );
}

export default function Quality(props: QualityProps = {}) {
  const plainPrompt = props.plainPrompt ?? PLAIN_PROMPT_TEXT;
  const carefulPrompt = props.carefulPrompt ?? CAREFUL_PROMPT_TEXT;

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
      setNotice('On Notice could not start the check. Try again in a moment.');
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

  if (failed) return <Failed title="Check quality could not load." onRetry={retry} />;
  if (!view) return <QualitySkeleton />;

  const running = jobId !== null;
  const { reference, site, baseline, careful } = view;
  // Disabled unless the resolver says yes: a missing answer never unlocks the run.
  const adminOnly = view.isAdmin !== true;
  const idleMessage = !view.canRerun
    ? site
      ? REFUSED_MESSAGES['already-today']
      : REFUSED_MESSAGES['no-project']
    : null;

  const progress = running ? (
    <div>
      <JobProgress jobId={jobId} onDone={(job) => void runDone(job.status === 'done' ? 'done' : 'failed')} />
      {finishing ? <p className="dz-hint">Finishing up</p> : null}
    </div>
  ) : null;

  return (
    <div className="dz-stack" data-testid="dz-quality">
      <div className="dz-page-head">
        <div>
          <h2 className="dz-page-title">How well does On Notice find side effects?</h2>
          <p className="dz-page-sub">
            100 made-up support tickets. The right answers were written and locked before On Notice&apos;s instructions were tuned.
          </p>
        </div>
      </div>

      <section className="dz-card dz-proof" aria-label="On Notice against a one-line prompt" data-testid="dz-proof">
        <div className="dz-proof-head">
          <p className="dz-label">On Notice against a one-line prompt</p>
          <p className="dz-proof-line" data-testid="dz-proof-line">
            {proofText(reference, baseline)}
          </p>
        </div>
        <dl className="dz-proof-grid">
          {measures(reference, baseline).map((m) => (
            <div className="dz-stat" key={m.label} data-measure={m.label}>
              <dt className="dz-hint" style={{ fontWeight: 600 }}>
                {m.label}
              </dt>
              <dd className="dz-stat-value" data-tone="accent">
                {m.ours}
              </dd>
              <dd className="dz-hint dz-versus">{`One-line prompt: ${m.plain}`}</dd>
              {m.fewerIsBetter ? <dd className="dz-hint">{FEWER_IS_BETTER}</dd> : null}
            </div>
          ))}
        </dl>
      </section>

      <div className="dz-block">
        <h3 className="dz-section-title">Every number, side by side</h3>
        <p className="dz-hint">Every row ran on the same AI model and the same tickets.</p>
        <div className="dz-card dz-table-wrap">
          <table className="dz-table" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th scope="col">Check</th>
                {COLUMNS.map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr data-row="reference">
                <th scope="row" data-ours="">
                  <span className="dz-rowhead">
                    <span className="dz-rowhead-name">On Notice (measured when built)</span>
                  </span>
                </th>
                <RowCells row={reference} />
              </tr>

              <tr data-row="site">
                {site ? (
                  <>
                    <th scope="row" data-ours="">
                      <span className="dz-rowhead">
                        <span className="dz-rowhead-name">{`On Notice (measured on your site, ${formatDay(site.ranAt)})`}</span>
                        {site.status === 'stopped-daily-limit' ? <span className="dz-hint">{stoppedText(site)}</span> : null}
                      </span>
                    </th>
                    <RowCells row={site} />
                  </>
                ) : (
                  <>
                    <th scope="row" data-ours="">
                      <span className="dz-rowhead">
                        <span className="dz-rowhead-name">On Notice (measured on your site)</span>
                      </span>
                    </th>
                    <td colSpan={COLUMNS.length}>
                      {progress ?? (
                        <div className="dz-run">
                          <RunButton adminOnly={adminOnly} appearance="primary" isDisabled={starting || !view.canRerun} onClick={() => void startRun()}>
                            Run it on this site
                          </RunButton>
                          {/* A button that is off says why in view; a tooltip alone is easy to miss. */}
                          {adminOnly ? (
                            <p className="dz-hint" data-testid="dz-admin-only-note">
                              {ADMIN_ONLY_RUN_MESSAGE}
                            </p>
                          ) : (
                            <p className="dz-hint">Takes about 10 minutes and uses about half of today&apos;s AI limit.</p>
                          )}
                          {idleMessage && !notice ? <p className="dz-hint">{idleMessage}</p> : null}
                        </div>
                      )}
                    </td>
                  </>
                )}
              </tr>

              <tr data-row="baseline">
                <th scope="row">
                  <span className="dz-rowhead">
                    <span className="dz-rowhead-name">Plain prompt (one line)</span>
                    <span className="dz-hint">{plainPrompt}</span>
                  </span>
                </th>
                <RowCells row={baseline} />
              </tr>

              <tr data-row="careful" data-open={showCareful ? '' : undefined}>
                <th scope="row">
                  <span className="dz-rowhead">
                    <span className="dz-rowhead-name">Careful prompt</span>
                    <span className="dz-hint">A strong single prompt on the same model, so the comparison is not against a weak one.</span>
                    <Toggle open={showCareful} controls="dz-careful-prompt" onClick={() => setShowCareful((v) => !v)}>
                      {showCareful ? 'Hide prompt' : 'Show prompt'}
                    </Toggle>
                  </span>
                </th>
                <RowCells row={careful} />
              </tr>
              {/* The prompt gets a row of its own, the full width: inside the first cell it widened that column and squeezed every number. */}
              {showCareful ? (
                <tr data-detail="careful">
                  <td colSpan={COLUMNS.length + 1}>
                    <pre id="dz-careful-prompt" data-testid="careful-prompt" className="dz-prompt">
                      {carefulPrompt}
                    </pre>
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </div>

      {notice ? (
        <div className="dz-note">
          <p role="status" data-testid="rerun-notice">
            {notice}
          </p>
        </div>
      ) : null}
      {site && running ? progress : null}

      <div className="dz-block">
        {reference.quotesDropped !== null ? <p>Quotes dropped because they were not in the text: {reference.quotesDropped}.</p> : null}
        {site && site.quotesDropped !== null ? <p>Quotes dropped because they were not in the text (this site): {site.quotesDropped}.</p> : null}
        <p className="dz-hint">
          A small number here shows the check runs: On Notice throws away any quote the model proposes that is not in the ticket.
        </p>
      </div>

      <div className="dz-block">
        <Toggle open={showTraps} onClick={() => setShowTraps((v) => !v)}>
          Trap tickets
        </Toggle>
        <p className="dz-hint">A trap is a ticket built to catch a known mistake, such as &quot;the customer said it&apos;s unrelated&quot;.</p>
        {showTraps ? (
          <div className="dz-card dz-table-wrap">
            <table className="dz-table" data-testid="trap-list">
              <thead>
                <tr>
                  <th scope="col">Trap</th>
                  <th scope="col">On Notice</th>
                  <th scope="col">Plain prompt</th>
                  <th scope="col">Careful prompt</th>
                </tr>
              </thead>
              <tbody>
                {view.traps.map((t) => (
                  <tr key={t.id} data-trap={t.id}>
                    <th scope="row">
                      {t.id}: {t.label}
                    </th>
                    <td>
                      <TrapResult value={t.dayzero} />
                    </td>
                    <td>
                      <TrapResult value={t.baseline} />
                    </td>
                    <td>
                      <TrapResult value={t.careful} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      <footer className="dz-evidence" data-testid="quality-footer">
        <p className="dz-hint">
          Labels hash: <code title={view.labelsHash}>{shortHash(view.labelsHash)}</code> (a fingerprint of the locked right answers).
          Prompt hash: <code title={view.promptHash}>{shortHash(view.promptHash)}</code> (a fingerprint of On Notice&apos;s instructions).
        </p>
        <p className="dz-hint">Sample tickets were written with AI help.</p>
        {site ? (
          <div className="dz-run">
            <RunButton adminOnly={adminOnly} isDisabled={starting || running || !view.canRerun} onClick={() => void startRun()}>
              Run again
            </RunButton>
            {adminOnly ? (
              <p className="dz-hint" data-testid="dz-admin-only-note">
                {ADMIN_ONLY_RUN_MESSAGE}
              </p>
            ) : idleMessage && !notice ? (
              <p className="dz-hint">{idleMessage}</p>
            ) : null}
          </div>
        ) : null}
      </footer>
    </div>
  );
}

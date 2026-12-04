/**
 * The Cases tab (design 1.3 B): every request On Notice flagged, with a filter, rows sorted by
 * due date, and computed "days left" and "days in review" text. On the Open list, one block
 * above the table says what is due soonest. The Sweep tab reuses the table and the text helpers
 * exported here.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Button from '@atlaskit/button/new';
import { DAY_ZERO_LINE } from '../../../../src/brand';
import type { CaseRow, CaseStatus } from '../../../../src/domain/api';
import { formatLongDate } from '../../../../src/domain/clock';
import { api } from '../api';
import { CasesTableSkeleton } from '../components/Skeletons';
import { Failed, Quiet } from '../components/States';
import { useOpenTab } from '../nav';
import { CASE_FILTERS, CASES_SUB, CASES_TITLE, type CaseFilter as Filter } from '../pageText';

/** What a person reads on the status pill. On Notice never says a request is a case; a person does. */
const STATUS_LABEL: Record<CaseStatus, string> = {
  possible: 'Needs a look',
  'needs-details': 'Missing details',
  valid: 'All four details found',
  confirmed: 'Confirmed by a person',
  'not-a-case': 'Closed as not a case',
};

/** The teal accent marks the one status whose clock is running with nothing missing. */
const STATUS_TONE: Record<CaseStatus, 'accent' | 'info' | 'neutral' | 'success'> = {
  possible: 'neutral',
  'needs-details': 'info',
  valid: 'accent',
  confirmed: 'success',
  'not-a-case': 'neutral',
};

const DEMO_TIMELINE_HINT = 'Sample request. Its dates were shifted back so it shows a late case.';

// ---------------------------------------------------------------- computed text (pure)

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A yyyy-mm-dd date, or an ISO timestamp, written out as "Thu, Dec 3, 2026". Anything else is shown as is. */
export function longDate(value: string | null): string {
  if (!value) return 'Not set';
  try {
    return formatLongDate(value.slice(0, 10));
  } catch {
    return value;
  }
}

/** "5 business days left", "Due tomorrow", "Due today" or "Past due by 2 business days". */
export function daysLeftText(row: CaseRow): string {
  if (row.status === 'not-a-case') return 'Closed, no deadline';
  const d = row.daysLeft;
  if (!d) return row.dueIfSerious ? `Due ${longDate(row.dueIfSerious)} if serious` : 'No deadline yet';
  const n = Math.abs(d.n);
  const unit = d.unit === 'business' ? 'business day' : 'day';
  const units = plural(n, unit, `${unit}s`);
  if (d.pastDue) return `Past due by ${units}`;
  if (n === 0) return 'Due today';
  if (n === 1 && d.unit === 'calendar') return 'Due tomorrow';
  return `${units} left`;
}

/** "In review 3 days": days since the flag without a person confirming or closing it. */
export function daysInReviewText(row: CaseRow): string {
  if (row.status === 'confirmed' || row.status === 'not-a-case') return 'Decided by a person';
  if (row.daysInReview <= 0) return 'In review since today';
  return `In review ${plural(row.daysInReview, 'day', 'days')}`;
}

/**
 * The date a row is worked against. The backend counts days left from the "if serious"
 * date while seriousness is undecided, so a row with a count and no due date uses it.
 */
function deadlineOf(row: CaseRow): string | null {
  return row.due ?? (row.daysLeft ? row.dueIfSerious : null);
}

/** The words after a due date that holds only if a person decides the report is serious. */
const IF_SERIOUS = 'if serious';

/** True while the only date is the "if serious" one: nobody has decided seriousness yet. */
function dueIsProvisional(row: CaseRow): boolean {
  return !row.due && Boolean(row.daysLeft) && Boolean(row.dueIfSerious);
}

/** "Thu, Dec 24, 2026", or "Thu, Dec 24, 2026 if serious" before seriousness is decided. */
export function dueText(row: CaseRow): string {
  if (dueIsProvisional(row)) return `${longDate(row.dueIfSerious)} ${IF_SERIOUS}`;
  return longDate(row.due);
}

/** Past due first, then the soonest due date. Rows with no due date go last, by request key. */
export function sortByDue(rows: readonly CaseRow[]): CaseRow[] {
  return [...rows].sort((a, b) => {
    const da = deadlineOf(a);
    const db = deadlineOf(b);
    if (da && db && da !== db) return da < db ? -1 : 1;
    if (da && !db) return -1;
    if (!da && db) return 1;
    return a.issueKey < b.issueKey ? -1 : a.issueKey > b.issueKey ? 1 : 0;
  });
}

function isPastDue(row: CaseRow): boolean {
  return row.status !== 'not-a-case' && row.daysLeft?.pastDue === true;
}

/** The request whose deadline comes first, among those with a clock running. Null when none has one. */
export function dueSoonest(rows: readonly CaseRow[]): CaseRow | null {
  return sortByDue(rows.filter((r) => r.status !== 'not-a-case' && r.daysLeft !== null && deadlineOf(r) !== null))[0] ?? null;
}

// ---------------------------------------------------------------- what is due soonest

/**
 * The answer to "what do I work on first", above the Open list: the deadline that comes first,
 * how many requests are already late, and how many are open.
 */
export function DueSummary({ rows }: { rows: readonly CaseRow[] }) {
  const lead = dueSoonest(rows);
  const late = rows.filter(isPastDue).length;
  const missing = rows.filter((r) => r.status === 'needs-details').length;
  const leadTone = lead ? (isPastDue(lead) ? 'danger' : 'accent') : 'quiet';

  return (
    <section className="dz-card dz-summary" aria-label="What is due soonest" data-testid="dz-due-summary">
      <div className="dz-stat" data-lead="" data-tone={leadTone}>
        <p className="dz-label">Due soonest</p>
        <p className="dz-stat-value" data-tone={leadTone} data-testid="dz-due-soonest">
          {lead ? daysLeftText(lead) : 'No deadline yet'}
        </p>
        {lead ? (
          <p className="dz-stat-sub">
            <a className="dz-link" href={`/browse/${lead.issueKey}`} target="_top" aria-label={`Open ${lead.issueKey}`}>
              {lead.issueKey}
            </a>
            {` ${lead.summary}. Due ${dueText(lead)}.`}
          </p>
        ) : (
          <p className="dz-stat-sub">None of these requests has a due date yet.</p>
        )}
      </div>
      <div className="dz-stat">
        <p className="dz-label">Past due</p>
        <p className="dz-stat-value" data-tone={late > 0 ? 'danger' : 'quiet'}>
          {late > 0 ? plural(late, 'request', 'requests') : 'None'}
        </p>
        <p className="dz-stat-sub">{late > 0 ? 'Start with these.' : 'No open request is late.'}</p>
      </div>
      <div className="dz-stat">
        <p className="dz-label">Open</p>
        <p className="dz-stat-value">{plural(rows.length, 'request', 'requests')}</p>
        <p className="dz-stat-sub">
          {missing > 0 ? `${missing} ${missing === 1 ? 'is' : 'are'} missing details.` : 'Each one waits for a person to decide.'}
        </p>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- table

const COLUMNS = ['Request', 'Product', 'Status', 'Day zero', 'Due', 'Days left'];

/** Under a customer's own words when they match no product on the Settings list. */
export const NOT_ON_LIST = 'Not on your product list';

/**
 * One clean name per product. The resolver has already turned the customer's words ("the
 * gummies") into the product's name from Settings; when nothing on the list matches, the words
 * are shown as a quote and marked, so a raw phrase never reads like a product name.
 */
function ProductCell({ row }: { row: CaseRow }) {
  if (!row.product) return <td className="dz-cell-quiet">Not found yet</td>;
  if (row.productMatched === false) {
    return (
      <td data-product="unmatched">
        &ldquo;{row.product}&rdquo; <span className="dz-if">{NOT_ON_LIST}</span>
      </td>
    );
  }
  return <td>{row.product}</td>;
}

/**
 * "Wed, Dec 2, 2026" may break only after the weekday, so a narrow Jira page shows "Wed," over
 * "Dec 2, 2026" instead of clipping the table or splitting the date anywhere else.
 */
function TableDate({ text }: { text: string }) {
  const comma = text.indexOf(', ');
  if (comma < 0) return <>{text}</>;
  return (
    <>
      <span className="dz-nowrap">{text.slice(0, comma + 1)}</span> <span className="dz-nowrap">{text.slice(comma + 2)}</span>
    </>
  );
}

export function CaseTable({ rows }: { rows: readonly CaseRow[] }) {
  const sorted = sortByDue(rows);
  return (
    <div className="dz-card dz-table-wrap">
      <table className="dz-table" data-testid="dz-cases-table">
        {/* The "Day zero" column uses the drug-safety term, so the table explains it in view, under the rows. */}
        <caption data-testid="dz-day-zero-note">{DAY_ZERO_LINE}</caption>
        <thead>
          <tr>
            {COLUMNS.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => {
            const closed = row.status === 'not-a-case';
            const noClock = closed || !row.daysLeft;
            return (
              <tr key={row.issueKey}>
                <td>
                  <div className="dz-request">
                    <a className="dz-link" href={`/browse/${row.issueKey}`} target="_top">
                      {row.issueKey}
                    </a>
                    <span>{row.summary}</span>
                    {row.demoTimeline ? (
                      <span className="dz-pill" data-tone="warning" title={DEMO_TIMELINE_HINT} data-testid={`dz-demo-${row.issueKey}`}>
                        Demo timeline
                      </span>
                    ) : null}
                  </div>
                </td>
                <ProductCell row={row} />
                {/* How long it has waited sits under the status, not in its own column, so the table fits the 1280 px Jira page. */}
                <td>
                  <span className="dz-pill" data-tone={STATUS_TONE[row.status]}>
                    {STATUS_LABEL[row.status]}
                  </span>
                  <span className="dz-if">{daysInReviewText(row)}</span>
                </td>
                <td className="dz-date">
                  <TableDate text={longDate(row.dayZero)} />
                </td>
                {/* The same words as dueText; "if serious" sits under the date so the dates line up down the column. */}
                {dueIsProvisional(row) ? (
                  <td className="dz-date">
                    <TableDate text={longDate(row.dueIfSerious)} /> <span className="dz-if">{IF_SERIOUS}</span>
                  </td>
                ) : (
                  <td className="dz-date">
                    <TableDate text={dueText(row)} />
                  </td>
                )}
                <td className="dz-days" data-tone={isPastDue(row) ? 'danger' : noClock ? 'quiet' : undefined}>
                  {daysLeftText(row)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------- page

type Load = { state: 'loading' } | { state: 'error' } | { state: 'ready'; rows: CaseRow[] };

function emptyCopy(filter: Filter): { title: string; body: string } {
  if (filter === 'confirmed') {
    return { title: 'No confirmed cases yet', body: 'A case shows here after a person confirms it on the request.' };
  }
  if (filter === 'not-a-case') {
    return { title: 'Nothing closed as not a case yet', body: 'A request shows here after a person closes it as not a case.' };
  }
  return {
    title: 'No possible cases yet',
    body: 'On Notice checks new requests as they arrive. To look back over older requests, open Sweep.',
  };
}

export default function Cases() {
  const [filter, setFilter] = useState<Filter>('open');
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const latest = useRef(0);
  const openTab = useOpenTab();

  const fetchRows = useCallback(async (f: Filter) => {
    const ticket = ++latest.current;
    setLoad({ state: 'loading' });
    const result = await api.listCases({ filter: f });
    if (ticket !== latest.current) return; // a newer filter click owns the screen
    setLoad(result.ok ? { state: 'ready', rows: result.data } : { state: 'error' });
  }, []);

  useEffect(() => {
    void fetchRows(filter);
  }, [filter, fetchRows]);

  // The deadline block belongs to the Open list: a closed request has no deadline to race.
  const withSummary = filter === 'open';

  let body;
  if (load.state === 'loading') {
    body = <CasesTableSkeleton summary={withSummary} />;
  } else if (load.state === 'error') {
    body = <Failed title="On Notice could not load the cases." onRetry={() => void fetchRows(filter)} />;
  } else if (load.rows.length === 0) {
    const copy = emptyCopy(filter);
    const toSweep = (filter === 'open' || filter === 'all') && openTab ? <Button onClick={() => openTab('sweep')}>Open Sweep</Button> : undefined;
    body = <Quiet title={copy.title} body={copy.body} action={toSweep} testId="dz-cases-empty" />;
  } else {
    body = (
      <>
        {withSummary ? <DueSummary rows={load.rows} /> : null}
        <CaseTable rows={load.rows} />
      </>
    );
  }

  return (
    <>
      <div className="dz-page-head">
        <div>
          <h2 className="dz-page-title">{CASES_TITLE}</h2>
          <p className="dz-page-sub">{CASES_SUB}</p>
        </div>
        <div className="dz-seg" role="group" aria-label="Filter cases">
          {CASE_FILTERS.map((f) => (
            <button key={f.id} type="button" aria-pressed={f.id === filter} onClick={() => setFilter(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>
      {body}
    </>
  );
}

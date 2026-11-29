/**
 * The Cases tab (design 1.3 B): every request On Notice flagged, with a filter, rows sorted by
 * due date, and computed "days left" and "days in review" text. The Sweep tab reuses the table
 * and the text helpers exported here.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Button from '@atlaskit/button/new';
import Lozenge from '@atlaskit/lozenge';
import { EmptyState, ErrorState, LoadingState } from '@kit/ui';
import { DAY_ZERO_LINE } from '../../../../src/brand';
import type { CaseRow, CaseStatus, HomeApi } from '../../../../src/domain/api';
import { formatLongDate } from '../../../../src/domain/clock';
import { api } from '../api';

type Filter = Parameters<HomeApi['listCases']>[0]['filter'];

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'not-a-case', label: 'Closed as not a case' },
  { id: 'all', label: 'All' },
];

/** What a person reads on the status pill. On Notice never says a request is a case; a person does. */
const STATUS_LABEL: Record<CaseStatus, string> = {
  possible: 'Needs a look',
  'needs-details': 'Missing details',
  valid: 'All four details found',
  confirmed: 'Confirmed by a person',
  'not-a-case': 'Closed as not a case',
};

const STATUS_APPEARANCE: Record<CaseStatus, 'default' | 'inprogress' | 'moved' | 'new' | 'removed' | 'success'> = {
  possible: 'inprogress',
  'needs-details': 'new',
  valid: 'new',
  confirmed: 'success',
  'not-a-case': 'default',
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

/** Past due first, then the soonest due date. Rows with no due date go last, by request key. */
/**
 * The date a row is worked against. The backend counts days left from the "if serious"
 * date while seriousness is undecided, so a row with a count and no due date uses it.
 */
function deadlineOf(row: CaseRow): string | null {
  return row.due ?? (row.daysLeft ? row.dueIfSerious : null);
}

/** "Thu, Dec 24, 2026", or "Thu, Dec 24, 2026 if serious" before seriousness is decided. */
export function dueText(row: CaseRow): string {
  if (!row.due && row.daysLeft && row.dueIfSerious) return `${longDate(row.dueIfSerious)} if serious`;
  return longDate(row.due);
}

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

// ---------------------------------------------------------------- table

const cell = { padding: '8px 12px', textAlign: 'left', verticalAlign: 'top' } as const;
const DANGER = 'var(--ds-text-danger, #AE2E24)';

export function CaseTable({ rows }: { rows: readonly CaseRow[] }) {
  const sorted = sortByDue(rows);
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }} data-testid="dz-cases-table">
      {/* The "Day zero" column uses the drug-safety term, so the table explains it in view, under the rows. */}
      <caption
        data-testid="dz-day-zero-note"
        style={{
          captionSide: 'bottom',
          padding: '8px 12px 0',
          textAlign: 'left',
          font: 'var(--ds-font-body-small, normal 400 12px/16px sans-serif)',
          color: 'var(--ds-text-subtle, #505258)',
        }}
      >
        {DAY_ZERO_LINE}
      </caption>
      <thead>
        <tr style={{ borderBottom: '2px solid var(--ds-border, #DCDFE4)' }}>
          {['Request', 'Product', 'Status', 'Day zero', 'Due', 'Days left', 'Days in review'].map((h) => (
            <th key={h} scope="col" style={cell}>
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((row) => (
          <tr key={row.issueKey} style={{ borderBottom: '1px solid var(--ds-border, #DCDFE4)' }}>
            <td style={cell}>
              <a href={`/browse/${row.issueKey}`} target="_top" style={{ fontWeight: 600 }}>
                {row.issueKey}
              </a>
              <div>{row.summary}</div>
              {row.demoTimeline ? (
                <span title={DEMO_TIMELINE_HINT} data-testid={`dz-demo-${row.issueKey}`}>
                  <Lozenge appearance="moved" isBold>
                    Demo timeline
                  </Lozenge>
                </span>
              ) : null}
            </td>
            <td style={cell}>{row.product ?? 'Not found yet'}</td>
            <td style={cell}>
              <Lozenge appearance={STATUS_APPEARANCE[row.status]}>{STATUS_LABEL[row.status]}</Lozenge>
            </td>
            <td style={cell}>{longDate(row.dayZero)}</td>
            <td style={cell}>{dueText(row)}</td>
            <td
              style={{ ...cell, color: row.daysLeft?.pastDue && row.status !== 'not-a-case' ? DANGER : undefined, fontWeight: 600 }}
            >
              {daysLeftText(row)}
            </td>
            <td style={cell}>{daysInReviewText(row)}</td>
          </tr>
        ))}
      </tbody>
    </table>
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

  let body;
  if (load.state === 'loading') {
    body = <LoadingState layout="table" rows={5} />;
  } else if (load.state === 'error') {
    body = <ErrorState title="On Notice could not load the cases." onRetry={() => void fetchRows(filter)} />;
  } else if (load.rows.length === 0) {
    const copy = emptyCopy(filter);
    body = <EmptyState title={copy.title} body={copy.body} />;
  } else {
    body = <CaseTable rows={load.rows} />;
  }

  return (
    <div>
      <div role="group" aria-label="Filter cases" style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '16px 0' }}>
        {FILTERS.map((f) => (
          <Button
            key={f.id}
            appearance={f.id === filter ? 'primary' : 'default'}
            isSelected={f.id === filter}
            aria-pressed={f.id === filter}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </Button>
        ))}
      </div>
      {body}
    </div>
  );
}

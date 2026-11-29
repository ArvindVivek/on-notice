/**
 * What each tab shows while it loads: gray bars in the page's final layout, so nothing moves
 * when the real content lands. Each is one `role="status"` named "Loading"; the bars are
 * hidden from screen readers. `data-layout` says which shape it holds (table, cards, detail),
 * the same words the kit's LoadingState uses. This file is not lazy: App shows the tab's own
 * skeleton while the tab's code is still on its way.
 */
import type { CSSProperties, ReactNode } from 'react';

/** One gray bar, centered in a line of `line` pixels so it takes the room the text will. */
function Bar({ w, line = 20, h }: { w: number | string; line?: number; h?: number }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', height: line }}>
      <span className="dz-skel" style={{ width: w, maxWidth: '100%', height: h ?? Math.max(8, line - 10) }} />
    </span>
  );
}

function Loading({ layout, children }: { layout: 'table' | 'cards' | 'detail'; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" aria-label="Loading" data-layout={layout}>
      <div aria-hidden="true" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {children}
      </div>
    </div>
  );
}

/** A label, a value and one line under it: the shape of a stat on Cases and Check quality. */
function StatBars({ lead }: { lead?: boolean }) {
  return (
    <div className="dz-stat" data-lead={lead ? '' : undefined} data-tone={lead ? 'quiet' : undefined}>
      <Bar w={96} line={16} />
      <Bar w={lead ? 240 : 96} line={lead ? 28 : 24} />
      <Bar w={lead ? 320 : 128} />
    </div>
  );
}

export function SummaryBars() {
  return (
    <div className="dz-card dz-summary">
      <StatBars lead />
      <StatBars />
      <StatBars />
    </div>
  );
}

/** A header strip and some rows, each as tall as a real row of two lines. */
export function TableBars({ rows = 5, columns = '2.2fr 1.2fr 1fr 1fr 1fr 1.1fr 1fr' }: { rows?: number; columns?: string }) {
  const count = columns.split(' ').length;
  const grid: CSSProperties = { display: 'grid', gridTemplateColumns: columns, gap: 24, padding: '0 20px' };
  return (
    <div className="dz-card" style={{ overflow: 'hidden' }}>
      <div style={{ ...grid, alignItems: 'center', height: 36, background: 'var(--dz-sunken)', borderBottom: '1px solid var(--dz-line)' }}>
        {Array.from({ length: count }, (_, i) => (
          <Bar key={i} w={i === 0 ? 72 : 56} line={16} />
        ))}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} style={{ ...grid, padding: '12px 20px', borderTop: r === 0 ? undefined : '1px solid var(--dz-line)' }}>
          {Array.from({ length: count }, (_, i) => (
            <div key={i}>
              <Bar w={i === 0 ? 64 : `${60 + ((r + i) % 3) * 15}%`} />
              {i === 0 ? <Bar w={`${55 + (r % 3) * 15}%`} /> : <span style={{ display: 'block', height: 20 }} />}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function HeadBars({ button }: { button?: boolean }) {
  return (
    <div className="dz-page-head">
      <div>
        <Bar w={340} line={24} />
        <span style={{ display: 'block', marginTop: 4 }}>
          <Bar w={520} />
        </span>
      </div>
      {button ? <span className="dz-skel" style={{ width: 172, height: 32 }} /> : null}
    </div>
  );
}

/** While only the table is loading: the Cases page already shows its own filter. */
export function CasesTableSkeleton({ summary }: { summary: boolean }) {
  return (
    <Loading layout="table">
      {summary ? <SummaryBars /> : null}
      <TableBars />
    </Loading>
  );
}

export function CasesSkeleton() {
  return (
    <Loading layout="table">
      <SummaryBars />
      <span className="dz-skel" style={{ width: 372, maxWidth: '100%', height: 36, borderRadius: 8 }} />
      <TableBars />
    </Loading>
  );
}

export function SweepSkeleton() {
  return (
    <Loading layout="cards">
      <HeadBars button />
      <div className="dz-card dz-steps">
        {[0, 1, 2].map((i) => (
          <div className="dz-step" key={i}>
            <Bar w={150} />
            <Bar w="90%" />
            <Bar w="60%" />
          </div>
        ))}
      </div>
    </Loading>
  );
}

export function QualitySkeleton() {
  return (
    <Loading layout="table">
      <HeadBars />
      <div className="dz-card dz-proof">
        <div className="dz-proof-head">
          <Bar w="70%" line={20} />
          <Bar w="45%" line={20} />
        </div>
        <div className="dz-proof-grid">
          {[0, 1, 2, 3, 4].map((i) => (
            <div className="dz-stat" key={i}>
              <Bar w={110} line={16} />
              <Bar w={90} line={28} />
              <Bar w={130} />
              {/* The last two tiles carry one more line ("Fewer is better."), and it sets the row's height. */}
              {i >= 3 ? <Bar w={90} /> : null}
            </div>
          ))}
        </div>
      </div>
      <TableBars rows={4} columns="2.4fr 1fr 1.4fr 1fr 1fr 1.2fr" />
    </Loading>
  );
}

export function SettingsSkeleton() {
  // A label, the control and, where the real field has one, its one line of help.
  const field = (label: number, hint?: number | string) => (
    <div className="dz-field">
      <Bar w={label} line={16} />
      <span className="dz-skel" style={{ width: '100%', height: 36 }} />
      {hint ? <Bar w={hint} line={16} /> : null}
    </div>
  );
  return (
    <Loading layout="detail">
      <div className="dz-settings">
        <div className="dz-card dz-form">
          <Bar w={220} line={20} />
          {field(110, '55%')}
          {field(120)}
          {/* Product type and Time zone share a row, as on the real form. */}
          <div className="dz-form-row">
            {field(96, '80%')}
            {field(84, '70%')}
          </div>
          <div className="dz-field">
            <Bar w={168} line={16} />
            <span className="dz-skel" style={{ width: '100%', height: 112 }} />
            <Bar w="96%" line={16} />
            <Bar w="12%" line={16} />
          </div>
          <span className="dz-skel" style={{ width: 116, height: 32 }} />
        </div>
        <div className="dz-card dz-form">
          <Bar w={96} line={20} />
          <Bar w="100%" />
          <Bar w="92%" />
          <Bar w="40%" />
        </div>
      </div>
    </Loading>
  );
}

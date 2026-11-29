/**
 * What each tab shows while it loads: gray bars in the page's final layout, so nothing moves
 * when the real content lands. Each is one `role="status"` named "Loading"; the bars are
 * hidden from screen readers. `data-layout` says which shape it holds (table, cards, detail),
 * the same words the kit's LoadingState uses. This file is not lazy: App shows the tab's own
 * skeleton while the tab's code is still on its way.
 *
 * A skeleton is as tall as its page because it lays out the page's own words, unseen, and
 * draws a bar over each line (`Lines`). The fixed words come from pageText.ts, which the pages
 * read too; words that depend on the data are stood in for by words of the same length.
 * `node static/home/scripts/skeletons.mjs` measures every skeleton against its page, part by
 * part, at 1280 and 390 px: run it after changing a page or its skeleton.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ADD_SAMPLE,
  ADVANCED,
  AI_ON_TEXT,
  CASE_FILTERS,
  CASES_SUB,
  CASES_TITLE,
  CHECKS_TITLE,
  DROPPED_HINT,
  FEWER_IS_BETTER,
  HASH_SHOWN,
  HASH_WORDS,
  MEASURE_LABELS,
  MORE_IS_BETTER,
  NUMBERS_COLUMNS,
  NUMBERS_FIRST_COLUMN,
  NUMBERS_HINT,
  NUMBERS_TITLE,
  PRODUCT_TYPE_HELP,
  PRODUCT_TYPE_LABEL,
  PRODUCTS_HELP,
  PRODUCTS_LABEL,
  PROJECT_HELP,
  PROJECT_LABEL,
  PROOF_LABEL,
  QUALITY_SUB,
  QUALITY_TITLE,
  REFUSAL_TEXT,
  REMOVE_SAMPLE,
  ROW_BUILT,
  ROW_CAREFUL,
  ROW_CAREFUL_HINT,
  ROW_PLAIN,
  ROW_SITE,
  RULES_LABEL,
  RUN_HINT,
  RUN_ON_SITE,
  SAMPLE_DATA_TITLE,
  SAVE_SETTINGS,
  SENT_TITLE,
  SHOW_PROMPT,
  SWEEP_BUTTON,
  SWEEP_STEPS,
  SWEEP_TITLE,
  TIME_ZONE_HELP,
  TIME_ZONE_LABEL,
  TRAPS_HINT,
  TRAPS_TOGGLE,
  USE_AI,
  WRITTEN_WITH_AI,
  YOUR_DATA_AFTER,
  YOUR_DATA_BEFORE,
  YOUR_DATA_TITLE,
  droppedText,
  sampleCountText,
  sentText,
  sweepSubtitle,
  versusText,
} from '../pageText';

/** One gray bar, centered in a line of `line` pixels so it takes the room the text will. */
function Bar({ w, line = 20, h }: { w: number | string; line?: number; h?: number }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', height: line }}>
      <span className="dz-skel" style={{ width: w, maxWidth: '100%', height: h ?? Math.max(8, line - 10) }} />
    </span>
  );
}

/**
 * Words that take their room and are never seen. They are CSS content (`.dz-ghost` in
 * home.css), not text on the page, so no reader, screen reader, search or test finds them.
 */
function Ghost({ text, as: Tag = 'span' }: { text: string; as?: 'span' | 'strong' | 'code' }) {
  return <Tag className="dz-ghost" data-text={text} />;
}

/**
 * The room a piece of the page's text takes, at any width: the words are laid out unseen, in
 * the real text's class, and one bar is drawn over each line they wrap to. `text` is the
 * words; text with a bold name or a code in it comes as Ghost children instead.
 */
function Lines({
  text,
  children,
  className,
  style,
  as: Tag = 'p',
}: {
  text?: string;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  as?: 'p' | 'span';
}) {
  const box = useRef<HTMLSpanElement>(null);
  const [lines, setLines] = useState(1);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const count = () => {
      const line = Number.parseFloat(window.getComputedStyle(el).lineHeight);
      if (line > 0) setLines(Math.max(1, Math.round(el.getBoundingClientRect().height / line)));
    };
    count();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(count);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <Tag className={className} style={style}>
      <span ref={box} className="dz-lines">
        {text === undefined ? children : <Ghost text={text} />}
        <span className="dz-lines-bars">
          {Array.from({ length: lines }, (_, i) => (
            // The last of several lines is rarely full.
            <span key={i} className="dz-skel" style={{ width: lines > 1 && i === lines - 1 ? '60%' : '100%' }} />
          ))}
        </span>
      </span>
    </Tag>
  );
}

/** A bar the size of an Atlaskit button with these words on it. */
function ButtonBar({ text }: { text: string }) {
  return (
    <span className="dz-skel dz-skel-button">
      <Ghost text={text} />
    </span>
  );
}

/** The shape of an open-and-close control: its 16px arrow and its words. */
function ToggleBars({ text }: { text: string }) {
  return (
    <span className="dz-toggle">
      <span className="dz-skel" style={{ width: 16, height: 16 }} />
      <Lines as="span" text={text} />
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

/** A tab's title and the line under it. `side` is what sits beside them: a button, the filter. */
function HeadBars({ title, sub, side }: { title: string; sub: ReactNode; side?: ReactNode }) {
  return (
    <div className="dz-page-head">
      <div>
        <Lines className="dz-page-title" text={title} />
        {sub}
      </div>
      {side}
    </div>
  );
}

// ---------------------------------------------------------------- Cases

/** A label, a value and the line under it, with stand-ins as long as the words the sample requests give. */
function StatBars({ label, value, sub, lead }: { label: string; value: string; sub: string; lead?: boolean }) {
  return (
    <div className="dz-stat" data-lead={lead ? '' : undefined} data-tone={lead ? 'quiet' : undefined}>
      <Lines className="dz-label" text={label} />
      <Lines className="dz-stat-value" text={value} />
      <Lines className="dz-stat-sub" text={sub} />
    </div>
  );
}

export function SummaryBars() {
  return (
    <div className="dz-card dz-summary">
      <StatBars lead label="Due soonest" value="Past due by 0 business days" sub="AAA-000 A request about an order. Due Tue, Dec 00, 2026 if serious." />
      <StatBars label="Past due" value="0 request" sub="Start with these." />
      <StatBars label="Open" value="0 requests" sub="Each one waits for a person to decide." />
    </div>
  );
}

/** A header strip and some rows, each as tall as a real row of two lines. How many rows come back is the data's to say. */
export function TableBars({ rows = 5, columns = '2.2fr 1.2fr 1fr 1fr 1fr 1.1fr 1fr' }: { rows?: number; columns?: string }) {
  const count = columns.split(' ').length;
  const grid: CSSProperties = { display: 'grid', gridTemplateColumns: columns, gap: 24, padding: '0 20px' };
  return (
    <div className="dz-card dz-table-wrap" style={{ overflow: 'hidden' }}>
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

/** While only the table is loading: the Cases page already shows its own title and filter. */
export function CasesTableSkeleton({ summary }: { summary: boolean }) {
  return (
    <Loading layout="table">
      {summary ? <SummaryBars /> : null}
      <TableBars />
    </Loading>
  );
}

/** While the Cases code itself is on its way: the title, the filter and the Open list, as the page will first show them. */
export function CasesSkeleton() {
  return (
    <Loading layout="table">
      <HeadBars
        title={CASES_TITLE}
        sub={<Lines className="dz-page-sub" text={CASES_SUB} />}
        side={
          <div className="dz-seg">
            {CASE_FILTERS.map((f) => (
              // Real buttons, so the filter's own style sizes them; off, unseen and out of the tab order.
              <button key={f.id} type="button" disabled tabIndex={-1} className="dz-ghost" data-text={f.label} />
            ))}
          </div>
        }
      />
      <SummaryBars />
      <TableBars />
    </Loading>
  );
}

// ---------------------------------------------------------------- Sweep

export function SweepSkeleton() {
  return (
    <Loading layout="cards">
      <HeadBars
        title={SWEEP_TITLE}
        sub={
          // The page keeps room here for its longest sentence (a refusal can take the subtitle's place), so the skeleton does too.
          <div className="dz-sub-stack">
            <Lines className="dz-page-sub" text={sweepSubtitle('a service project')} />
            {Object.values(REFUSAL_TEXT).map((text) => (
              <p key={text} className="dz-refusal" aria-hidden="true">
                <span style={{ width: 16 }} />
                <Ghost text={text} />
              </p>
            ))}
          </div>
        }
        side={<ButtonBar text={SWEEP_BUTTON} />}
      />
      <div className="dz-card dz-steps">
        {SWEEP_STEPS.map((s) => (
          <div className="dz-step" key={s.title}>
            <Lines className="dz-step-title" text={s.title} />
            <Lines className="dz-step-text" text={s.text} />
          </div>
        ))}
      </div>
    </Loading>
  );
}

// ---------------------------------------------------------------- Check quality

/**
 * Stand-ins for the numbers the page shows, as long as the ones the built-in result gives
 * ("35 of 36", "All 168 checked word for word"): a number's digits change, its length does not.
 */
const PROOF_LINE =
  'On Notice found 00 of 00 real cases and gave the right start date for 00. A one-line prompt on the same AI model found 00, with no start date and no quotes to check.';
const TILE_OURS = ['00 of 00', '00 of 00', '000 of 000', '0 of 00', '0 of 00'];
const TILE_PLAIN = ['00 of 00', 'no date', 'no quotes', '0 of 00', '0 of 00'];
const ROW_OURS = ['00 of 00 right', 'All 000 checked word for word', '0 of 00', '00 of 00 real cases', '0 of 00 flags were not cases'];
const ROW_OF_PLAIN = ['Cannot give a date', 'No quotes', '0 of 00', '00 of 00 real cases', '0 of 00 flags were not cases'];
const ROW_OF_CAREFUL = ['00 of 00 right', 'All 00 checked word for word', '0 of 00', '00 of 00 real cases', '0 of 00 flags were not cases'];
/** As long as the one-line prompt the page prints under "Plain prompt". */
const PLAIN_PROMPT = 'Does this support ticket mention a possible side effect? Answer yes or no.';

function NumberCells({ row }: { row: string[] }) {
  return (
    <>
      {row.map((text, i) => (
        <td key={i}>
          <Lines as="span" text={text} />
        </td>
      ))}
    </>
  );
}

export function QualitySkeleton() {
  return (
    <Loading layout="table">
      <HeadBars title={QUALITY_TITLE} sub={<Lines className="dz-page-sub" text={QUALITY_SUB} />} />

      <div className="dz-card dz-proof">
        <div className="dz-proof-head">
          <Lines className="dz-label" text={PROOF_LABEL} />
          <Lines className="dz-proof-line" text={PROOF_LINE} />
        </div>
        <div className="dz-proof-grid">
          {MEASURE_LABELS.map((label, i) => (
            <div className="dz-stat" key={label}>
              <Lines className="dz-hint" style={{ fontWeight: 600 }} text={label} />
              <Lines className="dz-stat-value" text={TILE_OURS[i] ?? ''} />
              <Lines className="dz-hint dz-versus" text={versusText(TILE_PLAIN[i] ?? '')} />
              <Lines className="dz-hint" text={i < 3 ? MORE_IS_BETTER : FEWER_IS_BETTER} />
            </div>
          ))}
        </div>
      </div>

      {/* A real table with the page's own words unseen in it, so the browser gives it the page's columns and row heights. */}
      <div className="dz-block">
        <Lines className="dz-section-title" text={NUMBERS_TITLE} />
        <Lines className="dz-hint" text={NUMBERS_HINT} />
        <div className="dz-card dz-table-wrap">
          <table className="dz-table dz-numbers" role="presentation">
            <thead>
              <tr>
                {[NUMBERS_FIRST_COLUMN, ...NUMBERS_COLUMNS].map((c) => (
                  <th key={c}>
                    <Lines as="span" text={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <th>
                  <span className="dz-rowhead">
                    <Lines as="span" className="dz-rowhead-name" text={ROW_BUILT} />
                  </span>
                </th>
                <NumberCells row={ROW_OURS} />
              </tr>
              {/* Before a first run on the site, this row holds the button that starts one. */}
              <tr>
                <th>
                  <span className="dz-rowhead">
                    <Lines as="span" className="dz-rowhead-name" text={ROW_SITE} />
                  </span>
                </th>
                <td colSpan={NUMBERS_COLUMNS.length}>
                  <div className="dz-run">
                    <ButtonBar text={RUN_ON_SITE} />
                    <Lines className="dz-hint" text={RUN_HINT} />
                  </div>
                </td>
              </tr>
              <tr>
                <th>
                  <span className="dz-rowhead">
                    <Lines as="span" className="dz-rowhead-name" text={ROW_PLAIN} />
                    <Lines as="span" className="dz-hint" text={PLAIN_PROMPT} />
                  </span>
                </th>
                <NumberCells row={ROW_OF_PLAIN} />
              </tr>
              <tr>
                <th>
                  <span className="dz-rowhead">
                    <Lines as="span" className="dz-rowhead-name" text={ROW_CAREFUL} />
                    <Lines as="span" className="dz-hint" text={ROW_CAREFUL_HINT} />
                    <ToggleBars text={SHOW_PROMPT} />
                  </span>
                </th>
                <NumberCells row={ROW_OF_CAREFUL} />
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="dz-block">
        <Lines text={droppedText(0)} />
        <Lines className="dz-hint" text={DROPPED_HINT} />
      </div>

      <div className="dz-block">
        <ToggleBars text={TRAPS_TOGGLE} />
        <Lines className="dz-hint" text={TRAPS_HINT} />
      </div>

      <div className="dz-evidence">
        <Lines className="dz-hint">
          <Ghost text={HASH_WORDS[0]} />
          <Ghost as="code" text={'0'.repeat(HASH_SHOWN)} />
          <Ghost text={HASH_WORDS[1]} />
          <Ghost as="code" text={'0'.repeat(HASH_SHOWN)} />
          <Ghost text={HASH_WORDS[2]} />
        </Lines>
        <Lines className="dz-hint" text={WRITTEN_WITH_AI} />
      </div>
    </Loading>
  );
}

// ---------------------------------------------------------------- Settings

/** A label, the control and, where the real field has one, its help. */
function FieldBars({ label, help, control = 36 }: { label: string; help?: string; control?: number }) {
  return (
    <div className="dz-field">
      <Lines as="span" className="dz-field-label" text={label} />
      <span className="dz-skel" style={{ width: '100%', height: control }} />
      {help ? <Lines className="dz-hint" text={help} /> : null}
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <Loading layout="detail">
      <div className="dz-settings">
        <div className="dz-card dz-form">
          <Lines className="dz-section-title" text={CHECKS_TITLE} />
          <FieldBars label={PROJECT_LABEL} help={PROJECT_HELP} />
          <FieldBars label={RULES_LABEL} />
          {/* Product type and Time zone share a row, as on the real form. */}
          <div className="dz-form-row">
            <FieldBars label={PRODUCT_TYPE_LABEL} help={PRODUCT_TYPE_HELP} />
            <FieldBars label={TIME_ZONE_LABEL} help={TIME_ZONE_HELP} />
          </div>
          {/* The products box: five lines of text. */}
          <FieldBars label={PRODUCTS_LABEL} help={PRODUCTS_HELP} control={116} />
          <div className="dz-save-row">
            <ButtonBar text={SAVE_SETTINGS} />
          </div>
        </div>

        <div className="dz-card dz-form">
          <Lines className="dz-section-title" text={YOUR_DATA_TITLE} />
          <Lines>
            <Ghost text={YOUR_DATA_BEFORE} />
            <Ghost as="strong" text={USE_AI} />
            <Ghost text={YOUR_DATA_AFTER} />
          </Lines>
          <div className="dz-field">
            <div className="dz-switch">
              {/* The switch itself: Atlaskit's is 40 by 24 with 2px of room around it. */}
              <span className="dz-skel" style={{ width: 40, height: 24, margin: 2, borderRadius: 12 }} />
              <Lines as="span" style={{ fontWeight: 600 }} text={USE_AI} />
            </div>
            <Lines text={AI_ON_TEXT} />
          </div>
          <div className="dz-sent">
            <Lines className="dz-sub-title" text={SENT_TITLE} />
            <Lines text={sentText('a service project')} />
          </div>
        </div>

        <div className="dz-card dz-form">
          <Lines className="dz-section-title" text={SAMPLE_DATA_TITLE} />
          <Lines text={sampleCountText(40)} />
          <div className="dz-buttons">
            <ButtonBar text={ADD_SAMPLE} />
            <ButtonBar text={REMOVE_SAMPLE} />
          </div>
        </div>

        <div className="dz-block">
          <ToggleBars text={ADVANCED} />
        </div>
      </div>
    </Loading>
  );
}

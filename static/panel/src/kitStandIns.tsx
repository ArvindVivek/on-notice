/**
 * Local stand-ins for the five kit components the panel uses, with the names, props and look
 * of the real ones (kit contract C14; forge-agent-kit/src/ui). WAITING ON THE KIT: when
 * src/kit/ui is synced, the one export line in ./kit.ts points at '@kit/ui' and this file is
 * deleted. Like the real components, every color is an Atlaskit token, AppShell turns the
 * Atlaskit theme on, and nothing here renders raw error text.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import { token } from '@atlaskit/tokens';
import { invoke } from '../../shared/invoke';
import { ErrorIcon, InfoIcon } from './icons';

const ACCENT = 'var(--app-accent, #1868DB)';

const colors = {
  text: token('color.text', '#292A2E'),
  textSubtle: token('color.text.subtle', '#505258'),
  surface: token('elevation.surface', '#FFFFFF'),
  surfaceRaised: token('elevation.surface.raised', '#FFFFFF'),
  border: token('color.border', '#0B120E24'),
  skeleton: token('color.skeleton', '#0515240F'),
  iconDanger: token('color.icon.danger', '#C9372C'),
  iconInformation: token('color.icon.information', '#1868DB'),
} as const;

const FONT_STACK = 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", Ubuntu, "Helvetica Neue", sans-serif';
const fonts = {
  heading: token('font.heading.large', `600 24px/28px ${FONT_STACK}`),
  headingSmall: token('font.heading.small', `600 16px/20px ${FONT_STACK}`),
  body: token('font.body', `400 14px/20px ${FONT_STACK}`),
  small: token('font.body.small', `400 12px/16px ${FONT_STACK}`),
} as const;

export function AppShell(props: { accent: string; title: string; actions?: ReactNode; children?: ReactNode }) {
  useEffect(() => {
    // Tokens only resolve once the theme is on. A failure leaves the light fallbacks in place.
    import('@forge/bridge')
      .then((bridge) => bridge.view.theme.enable())
      .catch((err: unknown) => console.error('Day Zero: could not turn the theme on', err));
  }, []);

  const root = {
    '--app-accent': props.accent,
    boxSizing: 'border-box',
    minHeight: '100vh',
    padding: 24,
    background: colors.surface,
    color: colors.text,
    font: fonts.body,
  } as CSSProperties;

  return (
    <div style={root} data-testid="kit-app-shell">
      <header style={{ marginBottom: 24 }}>
        <div aria-hidden="true" style={{ width: 32, height: 4, borderRadius: 2, background: ACCENT, marginBottom: 12 }} />
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <h1 style={{ margin: 0, font: fonts.heading, color: colors.text }}>{props.title}</h1>
          {props.actions ? <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{props.actions}</div> : null}
        </div>
      </header>
      <main>{props.children}</main>
    </div>
  );
}

function Bar(props: { width: number | string; height: number; round?: boolean }) {
  return (
    <div
      className="kit-skeleton-bar"
      style={{ width: props.width, height: props.height, borderRadius: props.round ? '50%' : 4, background: colors.skeleton, flexShrink: 0 }}
    />
  );
}

// Fixed widths that vary a little, so a placeholder reads as text and never shifts.
const LINE_WIDTHS = ['92%', '78%', '85%', '64%', '90%', '72%'];
const lineWidth = (i: number): string => LINE_WIDTHS[i % LINE_WIDTHS.length] ?? '80%';
const COLUMNS = [0, 1, 2, 3];

export function LoadingState(props: { layout: 'list' | 'table' | 'cards' | 'detail'; rows: number }) {
  const { layout } = props;
  const items = Array.from({ length: Math.max(0, Math.floor(props.rows)) }, (_, i) => i);
  const frame: CSSProperties =
    layout === 'cards'
      ? { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 16 }
      : { display: 'flex', flexDirection: 'column', gap: layout === 'detail' ? 12 : 16 };
  const row: CSSProperties =
    layout === 'list'
      ? { display: 'flex', alignItems: 'center', gap: 12 }
      : layout === 'table'
        ? { display: 'flex', gap: 16 }
        : layout === 'cards'
          ? { display: 'flex', flexDirection: 'column', gap: 8, padding: 16, border: `1px solid ${colors.border}`, borderRadius: 8, minHeight: 120 }
          : {};

  return (
    <div role="status" aria-busy="true" aria-label="Loading" style={frame} data-layout={layout}>
      {layout === 'table' ? (
        <div style={{ display: 'flex', gap: 16, paddingBottom: 8, borderBottom: `1px solid ${colors.border}` }}>
          {COLUMNS.map((c) => (
            <Bar key={c} width="25%" height={12} />
          ))}
        </div>
      ) : null}
      {layout === 'detail' ? (
        <div style={{ marginBottom: 8 }}>
          <Bar width="45%" height={28} />
        </div>
      ) : null}
      {items.map((i) => (
        <div key={i} className="kit-skeleton-row" data-testid="kit-skeleton-row" style={row}>
          {layout === 'list' ? (
            <>
              <Bar width={32} height={32} round />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 8 }}>
                <Bar width={lineWidth(i)} height={14} />
                <Bar width="40%" height={12} />
              </div>
            </>
          ) : null}
          {layout === 'table' ? COLUMNS.map((c) => <Bar key={c} width="25%" height={16} />) : null}
          {layout === 'cards' ? (
            <>
              <Bar width="60%" height={16} />
              <Bar width="100%" height={12} />
              <Bar width={lineWidth(i)} height={12} />
              <div style={{ marginTop: 8 }}>
                <Bar width={72} height={24} />
              </div>
            </>
          ) : null}
          {layout === 'detail' ? <Bar width={lineWidth(i)} height={14} /> : null}
        </div>
      ))}
    </div>
  );
}

const DEFAULT_ERROR_TITLE = 'Something went wrong. Try again.';
// One short sentence or two. Anything longer, or with a line break, is more likely a stack
// trace passed in by mistake, so it is not shown (same rule as the real component).
const MAX_ERROR_TITLE = 120;

function plainTitle(title: string | undefined): string {
  if (title === undefined) return DEFAULT_ERROR_TITLE;
  if (title.trim() !== '' && title.length <= MAX_ERROR_TITLE && !/[\r\n]/.test(title)) return title;
  console.error('Day Zero: ErrorState ignored a title that is not plain copy', title);
  return DEFAULT_ERROR_TITLE;
}

export function ErrorState(props: { title?: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      data-testid="kit-error-state"
      style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12, padding: '32px 24px', color: colors.text }}
    >
      <span
        aria-hidden="true"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: 40,
          height: 40,
          borderRadius: '50%',
          background: `color-mix(in srgb, ${ACCENT} 16%, transparent)`,
        }}
      >
        <ErrorIcon label="" color={colors.iconDanger} />
      </span>
      <p style={{ margin: 0, maxWidth: 440, font: fonts.headingSmall, color: colors.text }}>{plainTitle(props.title)}</p>
      <Button appearance="primary" onClick={() => props.onRetry()}>
        Try again
      </Button>
    </div>
  );
}

export function SampleLimitReached() {
  return (
    <div
      role="status"
      data-testid="kit-sample-limit"
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 12,
        padding: 24,
        background: colors.surfaceRaised,
        border: `1px solid ${colors.border}`,
        borderRadius: 8,
        color: colors.text,
        font: fonts.body,
      }}
    >
      <span aria-hidden="true" style={{ display: 'inline-flex', flexShrink: 0 }}>
        <InfoIcon label="" color={colors.iconInformation} />
      </span>
      <p style={{ margin: 0 }}>This sample has used today&apos;s AI limit. Everything else still works. The limit resets at midnight UTC.</p>
    </div>
  );
}

interface LimitsInfo {
  aiOn: boolean;
  usedTokens: number;
  dailyLimit: number;
}

function isLimitsInfo(v: unknown): v is LimitsInfo {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return typeof s.aiOn === 'boolean' && typeof s.usedTokens === 'number' && typeof s.dailyLimit === 'number';
}

// en-US so 12400 always reads "12,400"; the copy is US English.
const formatCount = (n: number): string => new Intl.NumberFormat('en-US').format(n);

/** The kit's AI-usage line (not Day Zero's limits line). Reads `kit.limits`; shows nothing when AI is off. */
export function LimitsLine() {
  // undefined = still loading, null = nothing to show (AI off, or the lookup failed).
  const [limits, setLimits] = useState<LimitsInfo | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    invoke<unknown>('kit.limits')
      .then((info) => {
        if (cancelled) return;
        if (!isLimitsInfo(info)) throw new Error('kit.limits returned an unexpected shape');
        setLimits(info.aiOn ? info : null);
      })
      .catch((err: unknown) => {
        console.error('Day Zero: kit.limits failed', err);
        if (!cancelled) setLimits(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // The line's height is held while loading, so the page does not shift when the text lands.
  if (limits === undefined) return <div aria-hidden="true" style={{ minHeight: 16 }} />;
  if (limits === null) return null;
  return (
    <p style={{ margin: 0, font: fonts.small, color: colors.textSubtle }} data-testid="kit-limits-line">
      {`AI used today: ${formatCount(limits.usedTokens)} of ${formatCount(limits.dailyLimit)} sample tokens`}
    </p>
  );
}

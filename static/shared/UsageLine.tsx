/**
 * "AI used today: 3% of today's limit. Resets at 7:00 pm." The last line of both screens.
 *
 * It reads the kit's `kit.limits` resolver and stands in for the kit's own LimitsLine. Kit
 * v0.1.0 words its normal line the same way, but this one stays (checked at the v0.1.0 sync):
 * - once the limit is used up, the kit's line turns into "This sample has used today's AI
 *   limit...". On Notice is not a sample, and the panel already says the limit was reached
 *   (LimitReached in static/panel/src/components/QuietStates.tsx), so it would say it twice;
 * - the kit's reset time uses the browser's clock; the panel passes the Jira profile time zone;
 * - "less than 1%" instead of a "0%" that is not true once anything was used.
 *
 * Like the kit's line, it holds its height while loading, says "AI is turned off for this
 * site." (the kit's words) when AI is off, shows nothing when the answer cannot be read, and
 * sends the reason to the console only.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { invoke } from './invoke';

interface Usage {
  usedTokens: number;
  dailyLimit: number;
  resetsAt: string | null;
}

/** The kit LimitsLine's own words for a site whose AI is off (src/kit/ui/LimitsLine.tsx AI_OFF_COPY). */
export const AI_OFF_TEXT = 'AI is turned off for this site.';

/** The parts of the kit's LimitsInfo this line needs. 'off' when AI is off; throws on any other shape. */
function readUsage(v: unknown): Usage | 'off' {
  if (typeof v !== 'object' || v === null) throw new Error('kit.limits returned an unexpected shape');
  const s = v as Record<string, unknown>;
  if (typeof s.aiOn !== 'boolean' || typeof s.usedTokens !== 'number' || typeof s.dailyLimit !== 'number') {
    throw new Error('kit.limits returned an unexpected shape');
  }
  if (!s.aiOn) return 'off';
  if (!(s.dailyLimit > 0)) throw new Error('kit.limits returned a daily limit that is not above zero');
  return { usedTokens: s.usedTokens, dailyLimit: s.dailyLimit, resetsAt: typeof s.resetsAt === 'string' ? s.resetsAt : null };
}

/**
 * The share of today's limit that is used, as a person would say it. A whole percent, rounded
 * down so the line never claims more than was used: "less than 1%" for any use below 1%, and
 * "100%" only when the limit is reached, because that is when checking stops.
 */
export function usedShare(usedTokens: number, dailyLimit: number): string {
  if (usedTokens <= 0) return '0%';
  if (usedTokens >= dailyLimit) return '100%';
  const percent = Math.floor((usedTokens / dailyLimit) * 100);
  return percent < 1 ? 'less than 1%' : `${percent}%`;
}

/** "7:00 pm": when the limit resets, on the viewer's clock. Empty when the time cannot be read. */
export function resetTime(resetsAt: string | null, timeZone?: string): string {
  const at = resetsAt === null ? Number.NaN : Date.parse(resetsAt);
  if (Number.isNaN(at)) return '';
  try {
    const text = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, ...(timeZone ? { timeZone } : {}) }).format(at);
    // Newer ICU versions put a narrow no-break space before am/pm; \s matches it too.
    return text.replace(/\s/g, ' ').toLowerCase();
  } catch {
    return '';
  }
}

/** The whole sentence, so the panel, the home page and their tests share one wording. */
export function usageText(usage: Usage, timeZone?: string): string {
  const at = resetTime(usage.resetsAt, timeZone);
  return `AI used today: ${usedShare(usage.usedTokens, usage.dailyLimit)} of today's limit.${at ? ` Resets at ${at}.` : ''}`;
}

export function UsageLine(props: {
  /** IANA time zone for the reset time. Left out, the browser's. */
  timeZone?: string;
  /** Type and color, where the footer around the line does not already set them. */
  style?: CSSProperties;
}) {
  // undefined = still loading, null = nothing to show (the lookup failed).
  const [usage, setUsage] = useState<Usage | 'off' | null | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    invoke<unknown>('kit.limits')
      .then((info) => {
        const next = readUsage(info);
        if (!cancelled) setUsage(next);
      })
      .catch((err: unknown) => {
        console.error('On Notice: could not read the AI usage', err);
        if (!cancelled) setUsage(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Holds the line's height while loading, so the footer does not move when the text lands.
  if (usage === undefined) return <div aria-hidden="true" style={{ minHeight: 16 }} />;
  if (usage === null) return null;

  return (
    <p data-testid="dz-usage-line" style={{ margin: 0, ...props.style }}>
      {usage === 'off' ? AI_OFF_TEXT : usageText(usage, props.timeZone)}
    </p>
  );
}

/**
 * What the panel needs to know about where it is running: which request, who is looking,
 * and their time zone. In Jira this comes from the Forge bridge, loaded lazily so tests and
 * the local harness never need it. Nothing here throws; a failure is logged and the caller
 * gets a safe fallback.
 */
import { useEffect, useState } from 'react';

export interface PanelContext {
  /** The request the panel sits in. Null when the panel is opened outside a request. */
  issueKey: string | null;
  /** The person looking. Their own actions read "you". */
  accountId: string | null;
  /** IANA time zone used for every date and time on the panel. */
  timeZone: string;
  /** Finds a person's display name. Returns null when it cannot. */
  lookupName?: (accountId: string) => Promise<string | null>;
}

function browserTimeZone(): string {
  try {
    return new Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export async function readContext(): Promise<PanelContext> {
  try {
    const bridge = await import('@forge/bridge');
    const ctx = (await bridge.view.getContext()) as {
      accountId?: string;
      timezone?: string;
      extension?: { issue?: { key?: string } };
    };
    return {
      issueKey: ctx.extension?.issue?.key ?? null,
      accountId: ctx.accountId ?? null,
      timeZone: ctx.timezone || browserTimeZone(),
    };
  } catch (err) {
    console.error('On Notice: could not read the Jira context', err);
    return { issueKey: null, accountId: null, timeZone: browserTimeZone() };
  }
}

/**
 * Turns the Atlaskit theme on, so every `--ds-*` token follows the person's light or dark
 * setting in Jira. A failure is logged and leaves the light fallbacks in place.
 */
export async function enableTheme(): Promise<void> {
  try {
    const bridge = await import('@forge/bridge');
    await bridge.view.theme.enable();
  } catch (err) {
    console.error('On Notice: could not turn the theme on', err);
  }
}

/** Asks Jira for a display name, as the person looking (scope read:jira-user). */
export async function jiraDisplayName(accountId: string): Promise<string | null> {
  try {
    const bridge = await import('@forge/bridge');
    const res = await bridge.requestJira(`/rest/api/3/user?accountId=${encodeURIComponent(accountId)}`, {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { displayName?: unknown };
    return typeof json.displayName === 'string' && json.displayName.trim() !== '' ? json.displayName : null;
  } catch (err) {
    console.error('On Notice: could not look up a name', err);
    return null;
  }
}

/** Shown when a name cannot be found. The record still holds the account id. */
export const UNKNOWN_PERSON = 'a teammate';

/**
 * Names for the people on a case. Returns a function: "you" for the viewer, a display name
 * once it is known, the fallback if the lookup fails, and null while a lookup is running
 * (the caller shows a placeholder of the same size, so the line never shifts).
 */
export function usePeople(accountIds: readonly string[], ctx: PanelContext): (accountId: string | undefined) => string | null {
  const [names, setNames] = useState<Record<string, string>>({});
  const lookup = ctx.lookupName ?? jiraDisplayName;
  const wanted = [...new Set(accountIds)].filter((id) => id !== ctx.accountId).sort();
  const key = wanted.join('|');

  useEffect(() => {
    let cancelled = false;
    for (const id of key ? key.split('|') : []) {
      void lookup(id).then((name) => {
        if (!cancelled) setNames((prev) => (prev[id] !== undefined ? prev : { ...prev, [id]: name ?? UNKNOWN_PERSON }));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [key, lookup]);

  return (accountId) => {
    if (!accountId) return UNKNOWN_PERSON;
    if (accountId === ctx.accountId) return 'you';
    return names[accountId] ?? null;
  };
}

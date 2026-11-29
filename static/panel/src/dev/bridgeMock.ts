/**
 * A stand-in for `@forge/bridge`, used only by the local harness (static/panel/dev.html;
 * the alias is in static/panel/vite.dev.config.ts). The panel is mounted exactly as it is in
 * Jira: it asks this module for its context, its theme, its resolver and people's names, and
 * gets made-up answers. Never part of the deployed bundle.
 */
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme';
import type { Invoke } from '../../../shared/invoke';

export interface BridgeSetup {
  invoke: Invoke;
  issueKey: string;
  accountId: string;
  timeZone: string;
  colorMode: 'light' | 'dark';
  people: Record<string, string>;
}

let setup: BridgeSetup | null = null;

export function configureBridge(next: BridgeSetup): void {
  setup = next;
}

function current(): BridgeSetup {
  if (!setup) throw new Error('The harness has not configured the bridge mock yet.');
  return setup;
}

export function invoke(functionKey: string, payload?: Record<string, unknown>): Promise<unknown> {
  return current().invoke(functionKey, payload);
}

export const view = {
  async getContext() {
    const s = current();
    return { accountId: s.accountId, timezone: s.timeZone, extension: { issue: { key: s.issueKey } } };
  },
  theme: {
    /** In Jira this follows the person's light or dark setting. Here the harness picks it. */
    async enable() {
      await setGlobalTheme({ colorMode: current().colorMode, light: 'light', dark: 'dark', spacing: 'spacing', typography: 'typography', shape: 'shape' });
    },
  },
};

/** Only the one call the panel makes: a person's display name. */
export async function requestJira(path: string): Promise<Response> {
  const accountId = new URL(path, 'https://example.invalid').searchParams.get('accountId') ?? '';
  const displayName = current().people[accountId];
  if (!displayName) return new Response('{}', { status: 404 });
  return new Response(JSON.stringify({ accountId, displayName }), { status: 200, headers: { 'Content-Type': 'application/json' } });
}

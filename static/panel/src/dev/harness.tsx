/**
 * The local harness: the real panel, mounted the way Jira mounts it, against the fake API and
 * the fixtures. Run it with
 *   npx vite --config static/panel/vite.dev.config.ts
 * and open /dev.html. The address picks what to show:
 *   ?s=h1          a scenario id from ./fixtures (h1, h2, h3, checking, clear, limit, error, ...)
 *   &theme=dark    light (default) or dark
 *   &delay=400     made-up latency in milliseconds, to watch the loading states
 *   &fail=sendReply,confirmCase   resolver calls that should fail, to see the themed errors
 *   &bare=1        hide the picker (used for screenshots)
 * Nothing here is deployed: the production build starts from index.html and never imports src/dev.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@atlaskit/css-reset';
import type { PanelApi } from '../../../../src/domain/api';
import { App } from '../App';
import { configureBridge } from './bridgeMock';
import { FAKE_LIMITS, createFakePanelApi, fakeInvoke } from './fakeApi';
import { FAKE_PEOPLE, FAKE_TIME_ZONE, ME, SCENARIOS, scenarioById } from './fixtures';

const params = new URLSearchParams(window.location.search);
const scenario = scenarioById(params.get('s'));
const colorMode = params.get('theme') === 'dark' ? 'dark' : 'light';
const delayMs = Math.max(0, Number(params.get('delay') ?? 0) || 0);
const failOn = (params.get('fail') ?? '').split(',').filter((name) => name !== '') as (keyof PanelApi)[];
const bare = params.get('bare') === '1';

const api = createFakePanelApi(scenario.view, {
  ...(scenario.afterCheck ? { afterCheck: scenario.afterCheck } : {}),
  failOn: scenario.loadFails ? [...failOn, 'getPanel'] : failOn,
  delayMs,
});

// In the limit scenarios the usage line has to agree with the message above it.
const limitsNow = scenario.view.limitReason === 'ai-off' ? { ...FAKE_LIMITS, aiOn: false } : { ...FAKE_LIMITS, usedTokens: FAKE_LIMITS.dailyLimit };
const limits: Record<string, () => unknown> = scenario.view.state === 'limit' ? { 'kit.limits': () => limitsNow } : {};

configureBridge({
  invoke: fakeInvoke(api, limits),
  issueKey: scenario.view.caseRow?.issueKey ?? 'SUP-139',
  accountId: ME,
  timeZone: FAKE_TIME_ZONE,
  colorMode,
  people: FAKE_PEOPLE,
});

function go(next: Record<string, string>): void {
  const url = new URL(window.location.href);
  for (const [key, value] of Object.entries(next)) url.searchParams.set(key, value);
  window.location.assign(url.toString());
}

/** A small picker pinned to the corner. It is harness furniture, not part of the panel. */
function Picker() {
  return (
    <div
      style={{
        position: 'fixed',
        right: 12,
        bottom: 12,
        zIndex: 1000,
        display: 'flex',
        gap: 8,
        padding: 8,
        borderRadius: 8,
        background: '#1f1f21',
        color: '#ffffff',
        font: '12px/16px ui-sans-serif, system-ui, sans-serif',
        boxShadow: '0 4px 12px #0000004d',
      }}
    >
      <label>
        <span style={{ marginRight: 4 }}>Scenario</span>
        <select value={scenario.id} onChange={(e) => go({ s: e.target.value })}>
          {SCENARIOS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span style={{ marginRight: 4 }}>Theme</span>
        <select value={colorMode} onChange={(e) => go({ theme: e.target.value })}>
          <option value="light">Light</option>
          <option value="dark">Dark</option>
        </select>
      </label>
    </div>
  );
}

const root = document.getElementById('harness');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
      {bare ? null : <Picker />}
    </StrictMode>,
  );
}

/**
 * The local harness for the global page: the real App, against made-up resolver answers, with
 * `@forge/bridge` swapped for the panel's bridge mock (static/home/vite.dev.config.ts).
 * static/home/scripts/screens.mjs builds it for production and captures it, so a fault that
 * only shows in a production bundle (an Atlaskit icon arriving as `{ default: Icon }`) cannot
 * hide behind the dev server. The address picks what to show:
 *   ?tab=settings   cases, sweep, quality or settings (default cases)
 *   &theme=dark     light (default) or dark
 * Nothing here is deployed: the production build starts from index.html and never imports src/dev.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@atlaskit/css-reset';
import reference from '../../../../eval/reference-result.json';
import type { HomeApi, QualityView } from '../../../../src/domain/api';
import { configureBridge } from '../../../panel/src/dev/bridgeMock';
import { FAKE_LIMITS } from '../../../panel/src/dev/fakeApi';
import { App, TAB_STORAGE_KEY } from '../App';

const params = new URLSearchParams(window.location.search);
const colorMode = params.get('theme') === 'dark' ? 'dark' : 'light';
try {
  window.localStorage.setItem(TAB_STORAGE_KEY, params.get('tab') ?? 'cases');
} catch {
  // Storage blocked: the page opens on its first tab.
}

const ref = reference as unknown as Omit<QualityView, 'site' | 'canRerun' | 'isAdmin'>;

type Answers = { [K in keyof HomeApi]?: () => Awaited<ReturnType<HomeApi[K]>> };

const answers: Answers = {
  listCases: () => [],
  getQuality: () => ({
    reference: { ...ref.reference, label: 'On Notice' },
    site: null,
    baseline: ref.baseline,
    careful: ref.careful,
    traps: ref.traps,
    labelsHash: ref.labelsHash,
    promptHash: ref.promptHash,
    canRerun: true,
    isAdmin: true,
  }),
  getSettings: () => ({
    projectKey: 'SUP',
    mode: 'us-consumer',
    productType: 'supplement',
    timeZone: 'America/New_York',
    products: [{ name: 'Restwell Sleep Gummies', nicknames: ['the gummies'] }],
    sampleDates: 'shifted',
    sampleCount: 0,
    canEdit: true,
  }),
  listProjects: () => [{ key: 'SUP', name: 'Customer Support' }],
};

configureBridge({
  invoke: async (functionKey) => {
    if (functionKey === 'kit.limits') return FAKE_LIMITS;
    const answer = (answers as Record<string, (() => unknown) | undefined>)[functionKey];
    if (!answer) throw new Error(`The home harness has no answer for ${functionKey}`);
    return answer();
  },
  issueKey: '',
  accountId: 'me',
  timeZone: 'America/New_York',
  colorMode,
  people: {},
});

const root = document.getElementById('harness');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

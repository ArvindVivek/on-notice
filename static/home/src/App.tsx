/**
 * The global page shell: four tabs inside the kit AppShell, each page a lazy slot, and the
 * limits line as the footer of every tab. WP12 and WP13 fill the pages; this file is plumbing.
 */
import { lazy, Suspense, useState } from 'react';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import { AppShell, LoadingState } from '@kit/ui';
import { BRAND, LIMITS_LINE } from '../../../src/brand';
import { UsageLine } from '../../shared/UsageLine';
import { ACCENT_VAR, themeCss } from './theme';

const Cases = lazy(() => import('./pages/Cases'));
const Sweep = lazy(() => import('./pages/Sweep'));
const Quality = lazy(() => import('./pages/Quality'));
const Settings = lazy(() => import('./pages/Settings'));

/** Tab order is the product's order (design 1.3 B to E). */
const TABS = [
  { id: 'cases', label: 'Cases', Page: Cases },
  { id: 'sweep', label: 'Sweep', Page: Sweep },
  { id: 'quality', label: 'Check quality', Page: Quality },
  { id: 'settings', label: 'Settings', Page: Settings },
] as const;

export const TAB_STORAGE_KEY = 'dz:home:tab';

/** Storage can be missing or throw (private window, blocked site data): fall back to the first tab. */
function readSavedTab(): number {
  try {
    const saved = window.localStorage.getItem(TAB_STORAGE_KEY);
    const index = TABS.findIndex((t) => t.id === saved);
    return index >= 0 ? index : 0;
  } catch {
    return 0;
  }
}

function saveTab(index: number): void {
  try {
    const tab = TABS[index];
    if (tab) window.localStorage.setItem(TAB_STORAGE_KEY, tab.id);
  } catch {
    // The tab still switches; it just will not be remembered.
  }
}

export function App() {
  const [selected, setSelected] = useState(readSavedTab);

  return (
    <div data-testid="dz-home">
      <style>{themeCss()}</style>
      <AppShell accent={ACCENT_VAR} title={BRAND.name}>
        <Tabs
          id="dz-home-tabs"
          selected={selected}
          onChange={(index) => {
            setSelected(index);
            saveTab(index);
          }}
        >
          <TabList>
            {TABS.map((t) => (
              <Tab key={t.id}>{t.label}</Tab>
            ))}
          </TabList>
          {TABS.map(({ id, Page }) => (
            <TabPanel key={id}>
              <div data-page={id}>
                <Suspense fallback={<LoadingState layout="table" rows={5} />}>
                  <Page />
                </Suspense>
              </div>
            </TabPanel>
          ))}
        </Tabs>
        <footer data-testid="dz-footer" style={{ marginTop: 24 }}>
          <p data-testid="dz-limits-line" style={{ margin: '0 0 8px' }}>
            {LIMITS_LINE}
          </p>
          {/* The plain-words usage line, in the kit line's small gray type (see static/shared/UsageLine.tsx). */}
          <UsageLine style={{ font: 'var(--ds-font-body-small, normal 400 12px/16px sans-serif)', color: 'var(--ds-text-subtle, #505258)' }} />
        </footer>
      </AppShell>
    </div>
  );
}

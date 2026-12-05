/**
 * The global page shell: one small brand row, four tabs, each page a lazy slot with its own
 * skeleton, and the limits line as the footer of every tab. The frame is drawn here, not by the
 * kit's AppShell: Jira already titles the page, and the kit's title row takes about 90px with
 * no compact form (the issue panel made the same choice; see static/panel/src/kit.ts).
 */
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import Tabs, { Tab, TabList, TabPanel } from '@atlaskit/tabs';
import { BRAND, LIMITS_LINE } from '../../../src/brand';
import { enableTheme } from '../../panel/src/context';
import { UsageLine } from '../../shared/UsageLine';
import { CasesSkeleton, QualitySkeleton, SettingsSkeleton, SweepSkeleton } from './components/Skeletons';
import { NavContext, type TabId } from './nav';
import { themeCss } from './theme';
import './home.css';

const Cases = lazy(() => import('./pages/Cases'));
const Sweep = lazy(() => import('./pages/Sweep'));
const Quality = lazy(() => import('./pages/Quality'));
const Settings = lazy(() => import('./pages/Settings'));

/** Tab order is the product's order (design 1.3 B to E). */
const TABS = [
  { id: 'cases', label: 'Cases', Page: Cases, Skeleton: CasesSkeleton },
  { id: 'sweep', label: 'Sweep', Page: Sweep, Skeleton: SweepSkeleton },
  { id: 'quality', label: 'Check quality', Page: Quality, Skeleton: QualitySkeleton },
  { id: 'settings', label: 'Settings', Page: Settings, Skeleton: SettingsSkeleton },
] as const;

export const TAB_STORAGE_KEY = 'dz:home:tab';

/** What the page is for, in one line, for a person who has never opened it. */
export const HOME_LINE = 'Finds possible side-effect reports in support requests and shows when each one is due.';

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
  // Atlaskit Tabs keeps a visited panel mounted, so a page would keep the rows it loaded first.
  // Cases remounts each time it is opened, so a Sweep's new cases show at once (seen live on a
  // fresh install, 2026-12-04), and the usage line on every tab change. The other pages keep
  // their state: Sweep and Settings follow running jobs.
  const [visit, setVisit] = useState(0);
  const [casesVisit, setCasesVisit] = useState(0);

  // Every --ds-* token follows the person's light or dark setting in Jira.
  useEffect(() => {
    void enableTheme();
  }, []);

  const select = useCallback((index: number) => {
    setSelected(index);
    setVisit((v) => v + 1);
    if (TABS[index]?.id === 'cases') setCasesVisit((v) => v + 1);
    saveTab(index);
  }, []);

  const openTab = useCallback(
    (id: TabId) => {
      const index = TABS.findIndex((t) => t.id === id);
      if (index >= 0) select(index);
    },
    [select],
  );

  return (
    <div className="dz-home" data-testid="dz-home">
      <style>{themeCss()}</style>
      <header className="dz-brand">
        <span className="dz-brand-mark" aria-hidden="true" />
        <h1 className="dz-brand-name">{BRAND.name}</h1>
        <p className="dz-brand-line">{HOME_LINE}</p>
      </header>
      <NavContext.Provider value={openTab}>
        <Tabs id="dz-home-tabs" selected={selected} onChange={select}>
          <TabList>
            {TABS.map((t) => (
              <Tab key={t.id}>{t.label}</Tab>
            ))}
          </TabList>
          {TABS.map(({ id, Page, Skeleton }) => (
            <TabPanel key={id}>
              <div data-page={id} className="dz-page">
                <Suspense fallback={<Skeleton />}>
                  <Page key={id === 'cases' ? casesVisit : id} />
                </Suspense>
              </div>
            </TabPanel>
          ))}
        </Tabs>
      </NavContext.Provider>
      <footer className="dz-footer" data-testid="dz-footer">
        <p data-testid="dz-limits-line">{LIMITS_LINE}</p>
        <UsageLine key={visit} />
      </footer>
    </div>
  );
}

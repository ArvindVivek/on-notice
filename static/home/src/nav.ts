/**
 * Lets a page send the person to another tab ("Open Sweep" on an empty Cases list). App
 * provides it. A page shown on its own, as in a test, gets null and leaves the button out.
 */
import { createContext, useContext } from 'react';

export type TabId = 'cases' | 'sweep' | 'quality' | 'settings';

export const NavContext = createContext<((tab: TabId) => void) | null>(null);

export function useOpenTab(): ((tab: TabId) => void) | null {
  return useContext(NavContext);
}

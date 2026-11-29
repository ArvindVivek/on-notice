/**
 * WP11 STUB (the hero panel is a Fable work package, assigned separately). It renders
 * the panel frame against mock props so the bundle builds and the props are pinned.
 */
import { LIMITS_LINE } from '../../../src/brand';
import type { PanelView } from '../../../src/domain/api';

export interface PanelProps {
  view?: PanelView;
}

export function App(props: PanelProps) {
  return (
    <div data-testid="dz-panel" data-state={props.view?.state ?? 'not-checked'}>
      <p>Not checked yet.</p>
      <footer>{LIMITS_LINE}</footer>
    </div>
  );
}

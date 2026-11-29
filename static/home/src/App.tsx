/** WP0 placeholder; WP12s replaces it with the tab shell. */
import { BRAND, LIMITS_LINE } from '../../../src/brand';

export function App() {
  return (
    <div data-testid="dz-home">
      <h1>{BRAND.name}</h1>
      <footer>{LIMITS_LINE}</footer>
    </div>
  );
}

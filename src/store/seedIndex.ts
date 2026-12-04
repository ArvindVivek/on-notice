/**
 * Read-only counts from the kit's seed index (`kit_seed_object`, contract C13). The kit owns
 * the table; the app only reads it, as `src/jira/segments.ts` does.
 */
import { execute } from '../platform/sql';

/**
 * How many sample requests the seed index holds under `seedTag`. This is what Settings shows:
 * the requests "Add sample data" made, whether or not a Sweep has flagged them yet (dz_case
 * counts only flagged ones). A missing table means nothing was ever seeded, so 0.
 */
export async function countSeededRequests(seedTag: string): Promise<number> {
  try {
    const res = await execute('SELECT COUNT(*) AS n FROM kit_seed_object WHERE seed_tag = ? AND type = ?', [seedTag, 'request']);
    return Number(res.rows[0]?.n ?? 0);
  } catch (err) {
    console.warn('on-notice: seed index count failed; showing no sample data', err);
    return 0;
  }
}

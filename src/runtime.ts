/**
 * Binds every platform adapter to the real Forge services and the synced kit (src/kit/,
 * forge-agent-kit v0.1.0). Imported first by src/index.ts. Tests load it only with the
 * Forge modules faked (test/index.test.ts); app code never imports it.
 */
import { BRAND } from './brand';
import { EVAL_RUNS_PER_DAY, LLM_DAILY_TOKENS_PER_INSTALL } from './config';
import * as kit from './kit';
import { setSiteIdProvider } from './platform/context';
import { forgeJiraClient, forgeKvsClient, forgeSiteId, forgeSqlExecutor } from './platform/forge';
import { setJiraClient } from './platform/jira';
import { sha256Hex } from './kit/internal/hash';
import { jobStore } from './kit/jobs/store';
import { bindKit, dupSafeEnqueue } from './platform/kit';
import { setKvsClient } from './platform/kvs';
import { setSqlExecutor } from './platform/sql';

// Before the first kit call. A Forge variable LLM_DAILY_TOKENS_PER_INSTALL still wins over dailyTokens.
kit.init({ dailyTokens: LLM_DAILY_TOKENS_PER_INSTALL, evalRerunsPerDay: EVAL_RUNS_PER_DAY, appName: BRAND.name });
// TODO(kit 0.1.2): bind plain `kit` again once kit enqueue handles the Forge duplicate-key error.
// The kit stores an idempotency key over 191 characters as its sha256 (src/kit/jobs/index.ts:87).
const storedIdemKey = (idemKey: string) => (idemKey.length > 191 ? sha256Hex(idemKey) : idemKey);
bindKit({ ...kit, enqueue: dupSafeEnqueue(kit.enqueue, (k) => jobStore.findIdByIdemKey(storedIdemKey(k))) });
setJiraClient(forgeJiraClient);
setKvsClient(forgeKvsClient);
setSqlExecutor(forgeSqlExecutor);
setSiteIdProvider(forgeSiteId);

export { kit };

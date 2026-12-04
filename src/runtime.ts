/**
 * Binds every platform adapter to the real Forge services and the synced kit (src/kit/,
 * forge-agent-kit, version in src/kit/KIT_VERSION). Imported first by src/index.ts. Tests load it only with the
 * Forge modules faked (test/index.test.ts); app code never imports it.
 */
import { BRAND } from './brand';
import { EVAL_RUNS_PER_DAY, LLM_DAILY_TOKENS_PER_INSTALL } from './config';
import * as kit from './kit';
import { setSiteIdProvider } from './platform/context';
import { forgeJiraClient, forgeKvsClient, forgeSiteId, forgeSqlExecutor } from './platform/forge';
import { setJiraClient } from './platform/jira';
import { bindKit } from './platform/kit';
import { setKvsClient } from './platform/kvs';
import { setSqlExecutor } from './platform/sql';

// Before the first kit call. A Forge variable LLM_DAILY_TOKENS_PER_INSTALL still wins over dailyTokens.
kit.init({ dailyTokens: LLM_DAILY_TOKENS_PER_INSTALL, evalRerunsPerDay: EVAL_RUNS_PER_DAY, appName: BRAND.name });
bindKit(kit);
setJiraClient(forgeJiraClient);
setKvsClient(forgeKvsClient);
setSqlExecutor(forgeSqlExecutor);
setSiteIdProvider(forgeSiteId);

export { kit };

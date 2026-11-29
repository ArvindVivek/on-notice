/**
 * Binds every platform adapter to the real Forge services and the synced kit (src/kit/,
 * forge-agent-kit v0.1.0-rc1). Imported first by src/index.ts. Tests load it only with the
 * Forge modules faked (test/index.test.ts); app code never imports it.
 */
import { applyKitEnvDefaults } from './config';
import * as kit from './kit';
import { setSiteIdProvider } from './platform/context';
import { forgeJiraClient, forgeKvsClient, forgeSiteId, forgeSqlExecutor } from './platform/forge';
import { setJiraClient } from './platform/jira';
import { bindKit } from './platform/kit';
import { setKvsClient } from './platform/kvs';
import { setSqlExecutor } from './platform/sql';

// The kit reads its variables on every call, so this only has to run before the first one.
applyKitEnvDefaults();
bindKit(kit);
setJiraClient(forgeJiraClient);
setKvsClient(forgeKvsClient);
setSqlExecutor(forgeSqlExecutor);
setSiteIdProvider(forgeSiteId);

export { kit };

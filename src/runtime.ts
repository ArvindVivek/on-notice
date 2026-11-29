/**
 * Binds every platform adapter to the real Forge services and the synced kit. Imported
 * first by src/index.ts; never imported by tests. WAITING ON THE KIT: `./kit` resolves
 * to the type-only src/kit.d.ts until the first sync, so this file typechecks but the
 * app cannot run until src/kit/ exists.
 */
import * as kit from './kit';
import { setSiteIdProvider } from './platform/context';
import { forgeJiraClient, forgeKvsClient, forgeSiteId, forgeSqlExecutor } from './platform/forge';
import { setJiraClient } from './platform/jira';
import { bindKit } from './platform/kit';
import { setKvsClient } from './platform/kvs';
import { setSqlExecutor } from './platform/sql';

bindKit(kit);
setJiraClient(forgeJiraClient);
setKvsClient(forgeKvsClient);
setSqlExecutor(forgeSqlExecutor);
setSiteIdProvider(forgeSiteId);

export { kit };

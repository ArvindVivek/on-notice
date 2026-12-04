/**
 * Handler exports only (manifest `function` keys). Every handler is wired to the synced
 * kit through ./runtime; test/index.test.ts loads this module under fakes and checks
 * every manifest handler against it.
 */
import { kit } from './runtime';
import { registerJobs } from './jobs/register';
import { privacyAdapter } from './privacy/adapter';
import { createHomeResolver } from './resolvers/home';
import { createPanelResolver } from './resolvers/panel';
import { registerDzMigrations } from './store/migrations';

// After ./runtime has bound the kit; defineJob only records the step list.
registerJobs();
// Once at module load (kit C11): the install trigger and the reaper run this list.
registerDzMigrations();

// Kit block (kit design section 10): On Notice adds no consumer, reaper or install handler of its own.
export const kitJobConsumer = kit.jobConsumer;
export const kitReaper = kit.reaperTrigger;
export const kitInstall = kit.installTrigger;
// Weekly personal data report (kit C20): the kit reports kit_job owners plus the ids the adapter finds.
export const personalData = kit.makePersonalDataHandler(privacyAdapter);

// WP8: issue created and comment created (manifest triggers with ignoreSelf).
export { onIssueCreated } from './triggers/onIssueCreated';
export { onComment } from './triggers/onComment';
// The hourly recheck (scheduled trigger dz-recheck): the only scheduled AI path.
export { recheckTrigger } from './triggers/recheck';

// WP10: Custom UI resolvers (keys are the PanelApi and HomeApi method names, plus the kit's own).
export const panelResolver = createPanelResolver();
export const homeResolver = createHomeResolver();

// WP9: Rovo GET actions, each wrapped in the kit's runInRovoAction (C7).
export { screenRequest } from './rovo/screenRequest';
export { getCaseEvidence } from './rovo/getCaseEvidence';

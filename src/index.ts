/**
 * Handler exports only (manifest `function` keys). The orchestrator wires each handler
 * here as its work package lands; until then a handler is a stub that does nothing.
 */
import { kit } from './runtime';

// Kit block (kit design section 10): Day Zero adds no consumer, reaper or install handler of its own.
export const kitJobConsumer = kit.jobConsumer;
export const kitReaper = kit.reaperTrigger;
export const kitInstall = kit.installTrigger;

// Wired by the orchestrator when WP8 (triggers), WP9 (Rovo) and WP10 (resolvers) land.
export const onIssueCreated = async (): Promise<void> => {};
export const onComment = async (): Promise<void> => {};
export const panelResolver = async (): Promise<unknown> => null;
export const homeResolver = async (): Promise<unknown> => null;
export const screenRequest = async (): Promise<unknown> => null;
export const getCaseEvidence = async (): Promise<unknown> => null;

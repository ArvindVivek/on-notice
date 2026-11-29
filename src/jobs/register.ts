/**
 * Defines every On Notice job with the kit. Called once at handler load (src/index.ts),
 * after src/runtime.ts has bound the kit. Nothing runs at module load.
 */
import { registerEvalJob } from './evalJob';
import { registerExtractJob } from './extractJob';
import { registerScreenJob } from './screenJob';
import { registerSeedJob } from './seedJob';
import { registerSweepJob } from './sweepJob';

export function registerJobs(): void {
  registerScreenJob();
  registerExtractJob();
  registerSweepJob();
  registerSeedJob();
  registerEvalJob();
}

/**
 * Which AI failures a job step hands back to the kit's step retry instead of recording.
 * `timeout` always retries. `provider_error` retries until the last try, because since kit
 * v0.2.0 the kit answers it when its spend lock stays busy (v0.1.x said `cap_reached`), and a
 * Sweep's parallel screens lose that race (see KIT_JOB_ATTEMPTS). A real provider failure still
 * ends as "not checked" on the last try, so the hourly recheck picks the request up. `cap_reached`
 * now means the day's budget is spent, so it is recorded at once.
 */
import { KIT_JOB_ATTEMPTS } from '../config';
import type { LlmFailReason } from '../domain/types';

export function shouldRetryStep(reason: LlmFailReason, attempt: number): boolean {
  if (reason === 'timeout') return true;
  return reason === 'provider_error' && attempt < KIT_JOB_ATTEMPTS;
}

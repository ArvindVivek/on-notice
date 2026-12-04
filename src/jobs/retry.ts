/**
 * Which AI failures a job step hands back to the kit's step retry instead of recording.
 * `timeout` always retries. `cap_reached` retries until the last try, because the kit also
 * answers it when its spend lock is busy (see KIT_JOB_ATTEMPTS); a real limit still ends as
 * "not checked" on the last try, so the hourly recheck picks the request up.
 */
import { KIT_JOB_ATTEMPTS } from '../config';
import type { LlmFailReason } from '../domain/types';

export function shouldRetryStep(reason: LlmFailReason, attempt: number): boolean {
  if (reason === 'timeout') return true;
  return reason === 'cap_reached' && attempt < KIT_JOB_ATTEMPTS;
}

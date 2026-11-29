/**
 * One typed wrapper per HomeApi method (src/domain/api.ts) over the shared invoke door.
 * A wrapper never throws: the raw error goes to the console and the caller gets
 * `{ ok: false, error: 'error' }`, which a page turns into the themed error state.
 * The resolver function key is the HomeApi method name.
 */
import type { HomeApi } from '../../../src/domain/api';
import { invoke } from '../../shared/invoke';

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: 'error' };

type Wrapped = {
  [K in keyof HomeApi]: (...args: Parameters<HomeApi[K]>) => Promise<ApiResult<Awaited<ReturnType<HomeApi[K]>>>>;
};

export async function call<T>(functionKey: string, payload?: object): Promise<ApiResult<T>> {
  try {
    const data = await invoke<T>(functionKey, payload as Record<string, unknown> | undefined);
    return { ok: true, data };
  } catch (err) {
    console.error(`On Notice: ${functionKey} failed`, err);
    return { ok: false, error: 'error' };
  }
}

export const api: Wrapped = {
  listCases: (p) => call('listCases', p),
  startSweep: () => call('startSweep'),
  getJob: (p) => call('getJob', p),
  sweepResult: (p) => call('sweepResult', p),
  getQuality: () => call('getQuality'),
  rerunEval: () => call('rerunEval'),
  getSettings: () => call('getSettings'),
  saveSettings: (p) => call('saveSettings', p),
  listProjects: () => call('listProjects'),
  addSampleData: () => call('addSampleData'),
  removeSampleData: () => call('removeSampleData'),
};

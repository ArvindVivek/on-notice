/**
 * One typed wrapper per PanelApi method (src/domain/api.ts), built on the same `call` the
 * global page uses. A wrapper never throws: the raw error goes to the console and the caller
 * gets `{ ok: false, error: 'error' }`, which the panel turns into a themed message.
 * The resolver function key is the PanelApi method name.
 */
import type { PanelApi } from '../../../src/domain/api';
import { call, type ApiResult } from '../../home/src/api';

export type { ApiResult } from '../../home/src/api';

type Wrapped = {
  [K in keyof PanelApi]: (...args: Parameters<PanelApi[K]>) => Promise<ApiResult<Awaited<ReturnType<PanelApi[K]>>>>;
};

export const api: Wrapped = {
  getPanel: (p) => call('getPanel', p),
  checkNow: (p) => call('checkNow', p),
  saveSeriousness: (p) => call('saveSeriousness', p),
  draftReply: (p) => call('draftReply', p),
  sendReply: (p) => call('sendReply', p),
  confirmMissing: (p) => call('confirmMissing', p),
  confirmCase: (p) => call('confirmCase', p),
  markNotACase: (p) => call('markNotACase', p),
  handoffSummary: (p) => call('handoffSummary', p),
};

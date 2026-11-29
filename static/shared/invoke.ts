/**
 * The one door from a Custom UI bundle to its resolver: `@forge/bridge` invoke. In tests vitest
 * aliases the bridge to the kit's fake (a test sets its mock with `fakeBridge.setInvoke`); the
 * local preview aliases it to its own mock.
 */
import { invoke as bridgeInvoke } from '@forge/bridge';

export type Invoke = (functionKey: string, payload?: Record<string, unknown>) => Promise<unknown>;

export function invoke<T>(functionKey: string, payload?: Record<string, unknown>): Promise<T> {
  return bridgeInvoke(functionKey, payload as never) as Promise<T>;
}

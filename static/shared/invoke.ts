/**
 * The one door from a Custom UI bundle to its resolver. Production uses
 * `@forge/bridge` invoke (loaded lazily so tests never import it); tests and the local
 * preview call `setInvoke` with a mock that implements PanelApi or HomeApi.
 * The kit's own components (`@kit/ui`) call `@forge/bridge` directly, so the test fake of
 * the bridge (test/fakes/forgeBridge.ts) answers through `customInvoke()`.
 */
export type Invoke = (functionKey: string, payload?: Record<string, unknown>) => Promise<unknown>;

const bridgeInvoke: Invoke = async (functionKey, payload) => {
  const bridge = await import('@forge/bridge');
  return bridge.invoke(functionKey, payload as never);
};

let current: Invoke = bridgeInvoke;

export function setInvoke(fn: Invoke): void {
  current = fn;
}

/** The mock set by `setInvoke`, or null while calls still go to the real bridge. */
export function customInvoke(): Invoke | null {
  return current === bridgeInvoke ? null : current;
}

export function invoke<T>(functionKey: string, payload?: Record<string, unknown>): Promise<T> {
  return current(functionKey, payload) as Promise<T>;
}

/**
 * The one door from a Custom UI bundle to its resolver. Production uses
 * `@forge/bridge` invoke (loaded lazily so tests never import it); tests and the local
 * preview call `setInvoke` with a mock that implements PanelApi or HomeApi.
 */
export type Invoke = (functionKey: string, payload?: Record<string, unknown>) => Promise<unknown>;

let current: Invoke = async (functionKey, payload) => {
  const bridge = await import('@forge/bridge');
  return bridge.invoke(functionKey, payload as never);
};

export function setInvoke(fn: Invoke): void {
  current = fn;
}

export function invoke<T>(functionKey: string, payload?: Record<string, unknown>): Promise<T> {
  return current(functionKey, payload) as Promise<T>;
}

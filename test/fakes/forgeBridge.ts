// What every test gets for `@forge/bridge` (vitest.config.ts aliases it here). The kit UI
// (src/kit/ui) calls `invoke('kit.getJob')`, `invoke('kit.limits')` and `view.theme.enable()`
// straight from the bridge, not through static/shared/invoke, so this fake answers from the
// same mock a test passed to `setInvoke`. With no mock set, invoke rejects, like a bridge with
// no Forge host behind it. A test may still `vi.mock('@forge/bridge')` for its own needs.
import { customInvoke } from '../../static/shared/invoke';

export function invoke(functionKey: string, payload?: Record<string, unknown>): Promise<unknown> {
  const fn = customInvoke();
  if (!fn) return Promise.reject(new Error(`fake bridge: nothing answers ${functionKey}`));
  return fn(functionKey, payload);
}

export const view = {
  theme: { enable: async (): Promise<void> => undefined },
  getContext: async (): Promise<Record<string, unknown>> => ({}),
};

export const router = {
  open: async (_url: string): Promise<void> => undefined,
  navigate: async (_url: unknown): Promise<void> => undefined,
};

export async function requestJira(_path: string): Promise<Response> {
  return new Response('{}', { status: 404 });
}

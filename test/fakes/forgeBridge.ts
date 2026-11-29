// What every test gets for `@forge/bridge` (vitest.config.ts aliases it here). It is the kit's
// own bridge fake (src/kit/testing/bridge.ts) plus two things that fake does not have, which is
// why this file stays:
// - `invoke` answers from the mock a test passed to `setInvoke` (static/shared/invoke), because
//   the kit UI calls the bridge directly, not through that door. With no mock set, the kit fake
//   answers (its defaults cover `kit.limits` and `kit.getJob`; any other key rejects).
// - `requestJira` (static/panel/src/context.ts reads the viewer's name) and `router`.
// A test may still `vi.mock('@forge/bridge')` for its own needs.
import { customInvoke } from '../../static/shared/invoke';
import { fakeBridge } from '../../src/kit/testing/bridge';

export function invoke(functionKey: string, payload?: Record<string, unknown>): Promise<unknown> {
  const fn = customInvoke();
  return fn ? fn(functionKey, payload) : fakeBridge.invoke(functionKey, payload);
}

export const view = fakeBridge.view;

export const router = {
  open: async (_url: string): Promise<void> => undefined,
  navigate: async (_url: unknown): Promise<void> => undefined,
};

export async function requestJira(_path: string): Promise<Response> {
  return new Response('{}', { status: 404 });
}

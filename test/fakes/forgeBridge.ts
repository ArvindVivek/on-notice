// What every test gets for `@forge/bridge` (vitest.config.ts aliases it here): the kit's own
// bridge fake (src/kit/testing/bridge.ts) with its `router` and `requestJira`. A test sets its
// one resolver mock with `fakeBridge.setInvoke(fn)`; test/setup.ts resets the fake after each test.
import { bridgeModule } from '../../src/kit/testing/bridge';

export const { invoke, view, router, requestJira } = bridgeModule();

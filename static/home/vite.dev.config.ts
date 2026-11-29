import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import { customUiConfig } from '../vite.shared';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * The local harness (dev.html): the real global page with `@forge/bridge` swapped for the
 * panel's bridge mock. static/home/scripts/screens.mjs builds it for production. Never
 * deployed; `npm run build` uses vite.config.ts and index.html only.
 */
export default defineConfig(
  mergeConfig(customUiConfig('home'), {
    resolve: {
      alias: { '@forge/bridge': here('../panel/src/dev/bridgeMock.ts') },
    },
  }),
);

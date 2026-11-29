import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import { customUiConfig } from '../vite.shared';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * The local harness (dev.html): the real panel with `@forge/bridge` swapped for a fake that
 * answers from fixtures. Run: npx vite --config static/panel/vite.dev.config.ts, then open
 * /dev.html. Never deployed; `npm run build` uses vite.config.ts and index.html only.
 */
export default defineConfig(
  mergeConfig(customUiConfig('panel'), {
    resolve: {
      alias: { '@forge/bridge': here('./src/dev/bridgeMock.ts') },
    },
    // 5199: clear of Vite's default 5173, which another app's dev server may hold.
    server: { port: 5199, strictPort: false, open: false },
  }),
);

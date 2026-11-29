import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { UserConfig } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * One Vite config for both Custom UI bundles. `@kit/ui` is the synced kit's UI (src/kit/ui).
 */
export function customUiConfig(app: 'panel' | 'home'): UserConfig {
  return {
    root: here(`./${app}`),
    base: './',
    plugins: [react()],
    resolve: {
      alias: {
        '@kit/ui': here('../src/kit/ui/index.ts'),
      },
    },
    build: {
      outDir: here(`./${app}/dist`),
      emptyOutDir: true,
      sourcemap: false,
    },
  };
}

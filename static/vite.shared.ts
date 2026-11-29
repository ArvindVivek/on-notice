import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { UserConfig } from 'vite';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * One Vite config for both Custom UI bundles. `@kit/ui` points at the local
 * stand-in until the kit is synced into src/kit/ (then it points at src/kit/ui).
 */
export function customUiConfig(app: 'panel' | 'home'): UserConfig {
  return {
    root: here(`./${app}`),
    base: './',
    plugins: [react()],
    resolve: {
      alias: {
        '@kit/ui': here('./shared/kit-ui/index.tsx'),
      },
    },
    build: {
      outDir: here(`./${app}/dist`),
      emptyOutDir: true,
      sourcemap: false,
    },
  };
}

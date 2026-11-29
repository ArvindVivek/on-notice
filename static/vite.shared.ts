import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import type { UserConfig } from 'vite';
import { kitUiVitePreset } from '../src/kit/ui/vite-preset';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

/**
 * One Vite config for both Custom UI bundles. `@kit/ui` is the synced kit's UI (src/kit/ui).
 */
export function customUiConfig(app: 'panel' | 'home'): UserConfig {
  // cjsInterop: Atlaskit's icon files are CommonJS only; with it a plain default import gives the
  // icon in the production build too (without it React throws minified error #130).
  const preset = kitUiVitePreset({ cjsInterop: true });
  return {
    ...preset,
    root: here(`./${app}`),
    base: './',
    plugins: [react()],
    resolve: {
      ...preset.resolve,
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

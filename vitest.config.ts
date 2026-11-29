import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const here = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@kit/ui': here('./src/kit/ui/index.ts'),
    },
  },
  test: {
    alias: {
      // `@forge/llm` throws "Forge runtime not found" at import, and the kit barrel imports it.
      '@forge/llm': here('./test/fakes/kit/forgeLlmModule.ts'),
      // The kit UI calls the bridge directly; the fake answers from the test's setInvoke mock.
      '@forge/bridge': here('./test/fakes/forgeBridge.ts'),
    },
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    environment: 'node',
    // UI tests opt in with a `// @vitest-environment happy-dom` first line (jsdom fails on Node 23.6).
    setupFiles: ['test/setup.ts'],
    passWithNoTests: true,
    restoreMocks: true,
  },
});

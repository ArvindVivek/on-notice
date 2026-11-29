import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@kit/ui': fileURLToPath(new URL('./static/shared/kit-ui/index.tsx', import.meta.url)),
    },
  },
  test: {
    include: ['test/**/*.test.ts', 'test/**/*.test.tsx'],
    environment: 'node',
    // UI tests opt in with a `// @vitest-environment jsdom` first line.
    setupFiles: ['test/setup.ts'],
    passWithNoTests: true,
    restoreMocks: true,
  },
});

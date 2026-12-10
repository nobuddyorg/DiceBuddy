import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

import { LOGIC_EXCLUDE, LOGIC_INCLUDE } from './mutation-targets.mjs';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    setupFiles: ['./vitest.setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov', 'json-summary'],
      // The logic every figure comes from; the same list Stryker mutates, which says why components are left out (mutation-targets.mjs).
      include: LOGIC_INCLUDE,
      exclude: LOGIC_EXCLUDE,
      thresholds: {
        // The engine is where every number comes from: it is held to full coverage (issue #2).
        'src/engine/**': {
          statements: 100,
          branches: 100,
          functions: 100,
          lines: 100,
        },
        statements: 80,
        branches: 75,
        functions: 80,
        lines: 80,
        autoUpdate: false,
      },
    },
  },
});

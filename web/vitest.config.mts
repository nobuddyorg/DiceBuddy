import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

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
      // The logic every figure comes from. React components and hooks are exercised by the Playwright suite (e2e/).
      include: [
        'src/engine/**/*.ts',
        'src/storage/**/*.ts',
        'src/state/*.ts',
        'src/share/protocol.ts',
        'src/share/signal.ts',
        'src/lib/format.ts',
        'src/lib/id.ts',
        'src/lib/appearance.ts',
        'src/lib/motion.ts',
        'src/lib/themes.ts',
        'src/lib/themeCss.ts',
        'src/lib/themeCheck.ts',
        'src/lib/deepLink.ts',
        'src/lib/paletteQuery.ts',
        'src/lib/shortcuts.ts',
        'src/lib/toasts.ts',
        'src/components/charts/scale.ts',
        'src/components/shell/nav.ts',
        'src/feedback/shake.ts',
        'src/feedback/packs.ts',
        'src/feedback/plan.ts',
        'src/feedback/synth.ts',
        'src/feedback/sound.ts',
        'src/components/pick/selection.ts',
        'src/components/pick/machine.ts',
        'src/components/pick/announce.ts',
        'src/components/pick/colours.ts',
        'src/effects/**/*.ts',
        // The 3D roll's pure parts: shapes, the orientation that shows a face, the plan, the motion, the skins.
        'src/components/roll3d/{vec,shapes,orientation,plan,motion,mesh,skins}.ts',
      ],
      exclude: ['src/**/use*.ts', '**/*.d.ts'],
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

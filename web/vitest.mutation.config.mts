import { mergeConfig } from 'vitest/config';

import baseConfig from './vitest.config.mts';

// The unit suite as Stryker runs it (stryker.config.mjs).
export default mergeConfig(baseConfig, {
  test: {
    // Vitest auto-adds its `github-actions` reporter under GITHUB_ACTIONS; a killed mutant is an expected failure, not an annotation.
    reporters: ['dot'],
    // Stryker counts every statement per test, which slows the heavy tests a hundredfold: a test that takes a fifth of
    // a second passed vitest's 5 s on CI. So every test gets ten minutes here, and the few with a limit of their own
    // read DICEBUDDY_MUTATION (src/lib/testTimeouts.ts). Stryker's own timeout still stops a mutant that loops forever.
    testTimeout: 600_000,
    env: { DICEBUDDY_MUTATION: '1' },
  },
});

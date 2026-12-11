import { mergeConfig } from 'vitest/config';

import baseConfig from './vitest.config.mts';

// The unit suite as Stryker runs it (stryker.config.mjs).
export default mergeConfig(baseConfig, {
  test: {
    // Vitest auto-adds its `github-actions` reporter under GITHUB_ACTIONS; a killed mutant is an expected failure, not an annotation.
    reporters: ['dot'],
    // Instrumented code runs the heavy simulations far slower: they get more time (src/lib/testTimeouts.ts).
    env: { DICEBUDDY_MUTATION: '1' },
  },
});

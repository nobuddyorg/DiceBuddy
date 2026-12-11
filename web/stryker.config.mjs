import { mutationTargets } from './mutation-targets.mjs';

// Over the whole target list; below 100 so a single new equivalent mutant cannot block unrelated work.
export const BREAK_THRESHOLD = 99;

// MUTATION_SHARD="i/n" mutates every n-th target from the i-th on, so CI's matrix jobs split the list between them.
function shardOf(targets, shard) {
  if (!shard) return targets;
  const [index, count] = shard.split('/').map(Number);
  if (
    !Number.isInteger(index) ||
    !Number.isInteger(count) ||
    index < 1 ||
    index > count
  ) {
    throw new Error(
      `MUTATION_SHARD must be "i/n" with 1 <= i <= n, got "${shard}"`,
    );
  }
  return targets.filter((_, position) => position % count === index - 1);
}

/** @type {import('@stryker-mutator/core').PartialStrykerOptions} */
const config = {
  packageManager: 'npm',
  testRunner: 'vitest',
  // The vitest runner always analyses coverage per test; stated so the config says what happens.
  coverageAnalysis: 'perTest',
  // `json` feeds scripts/mutation-merge.mjs and scripts/mutation-summary.mjs.
  reporters: ['html', 'clear-text', 'progress', 'json'],
  vitest: {
    // A vitest config without the `github-actions` reporter: a killed mutant is not a real test failure.
    configFile: 'vitest.mutation.config.mts',
  },
  htmlReporter: {
    fileName: 'reports/mutation/index.html',
  },
  // Kept out of the sandbox copy: generated output, and .e2e-serve/ holds a symlink the copy cannot take.
  ignorePatterns: [
    '.e2e-serve',
    'out',
    '.next',
    'coverage',
    'reports',
    'test-results',
    'playwright-report',
    'blob-report',
  ],
  // Over the default 5 s: a mutant that slows a fast-check property down is not an infinite loop.
  timeoutMS: 10_000,
  // The initial run goes through the whole suite on instrumented code, slow on a CI runner (default 5 minutes).
  dryRunTimeoutMinutes: 30,
  // The same list as vitest.config.mts's coverage include, so the two cannot drift.
  mutate: shardOf(mutationTargets(), process.env.MUTATION_SHARD),
  // Blind to non-mutated, non-test files and dependencies, so the weekly run forces a full one.
  incremental: true,
  // A shard's share is too small to judge alone, so it never breaks; mutation-summary.mjs breaks on the merged score.
  thresholds: {
    high: 100,
    low: BREAK_THRESHOLD,
    break: process.env.MUTATION_SHARD ? null : BREAK_THRESHOLD,
  },
};

export default config;

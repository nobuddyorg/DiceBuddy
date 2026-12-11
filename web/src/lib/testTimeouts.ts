/**
 * The time limit for the few unit tests that simulate hundreds of thousands of rolls (about half a second each). Under
 * mutation testing they run on code instrumented to count every statement per test, which made one take over a
 * minute on CI: there they get ten minutes. Stryker still stops a mutant that loops forever, by its own timeout.
 * vitest.mutation.config.mts sets DICEBUDDY_MUTATION.
 */
export const HEAVY_TEST_TIMEOUT = process.env.DICEBUDDY_MUTATION
  ? 600_000
  : 60_000;

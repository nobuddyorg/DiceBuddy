/**
 * Pages laid out for a wide screen of their own (the Calculator's sentence and answer side by side): from `lg` up the
 * page and the header widen to `max-w-7xl`. Every other page keeps the phone's column, which reads best at that width.
 */
export function isWidePage(pathname: string): boolean {
  return /^\/calculator\/?$/.test(pathname);
}

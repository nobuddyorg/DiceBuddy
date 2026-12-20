import { useMediaQuery } from '@/lib/useClientValue';

/**
 * Pages laid out for a wide screen of their own (Roll's tray beside the session, Session's dashboard, the Calculator's
 * sentence and answer): from `lg` up the page and the header widen to `max-w-7xl`. Every other page keeps the phone's
 * column, which reads best at that width.
 */
export function isWidePage(pathname: string): boolean {
  return /^\/((calculator|session)\/?)?$/.test(pathname);
}

/** From `lg` up a wide page lays itself out for the screen; below, and before the page has loaded, the phone's column. */
export function useWideLayout(): boolean {
  return useMediaQuery('(min-width: 64rem)');
}

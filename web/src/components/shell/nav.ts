import type { TranslationKey } from '@/i18n/I18nProvider';
import type { Feature, Features } from '@/storage/schema';

import type { IconName } from './Icon';

export interface Area {
  readonly href: string;
  readonly label: TranslationKey;
  readonly icon: IconName;
  readonly testId: string;
  /** The extra that has to be switched on for the area to show; core areas have none. */
  readonly feature?: Feature;
}

/** The areas of the bottom bar, each a route of its own so it can be linked to. */
export const AREAS: readonly Area[] = [
  { href: '/', label: 'nav.roll', icon: 'roll', testId: 'nav-roll' },
  {
    href: '/session/',
    label: 'nav.session',
    icon: 'session',
    testId: 'nav-session',
  },
  {
    href: '/calculator/',
    label: 'nav.calculator',
    icon: 'calculator',
    testId: 'nav-calculator',
  },
  {
    href: '/dice/',
    label: 'nav.dice',
    icon: 'dice',
    testId: 'nav-dice',
    feature: 'diceWorkshop',
  },
  {
    href: '/learn/',
    label: 'nav.learn',
    icon: 'learn',
    testId: 'nav-learn',
    feature: 'learn',
  },
];

/** The areas the bottom bar shows: the core ones and the extras that are switched on. */
export function visibleAreas(
  features: Features,
  areas: readonly Area[] = AREAS,
): readonly Area[] {
  return areas.filter((area) => !area.feature || features[area.feature]);
}

/** Whether `pathname` (as usePathname gives it, without the base path) lies in the area at `href`. */
export function isInArea(pathname: string, href: string): boolean {
  const normalized = pathname.endsWith('/') ? pathname : `${pathname}/`;
  if (href === '/')
    return normalized === '/' || normalized.startsWith('/table/');
  return (
    normalized.startsWith(href) ||
    (href === '/session/' &&
      ['/stats/', '/trophies/', '/pick/', '/timer/', '/share/'].some((page) =>
        normalized.startsWith(page),
      ))
  );
}

/** How a page change looks (globals.css): a slide along the bar between its areas, a crossfade anywhere else. */
export type PageTransition = 'nav-forward' | 'nav-back' | 'page-fade';

/** The transition for going from `pathname` to `href`: rightwards along the bar slides forward, leftwards back. */
export function transitionFor(
  pathname: string,
  href: string,
  areas: readonly Area[] = AREAS,
): PageTransition {
  const from = areas.findIndex((area) => isInArea(pathname, area.href));
  const to = areas.findIndex((area) => area.href === href);
  if (from === -1 || to === -1 || from === to) return 'page-fade';
  // Stryker disable next-line EqualityOperator: from and to are never equal here; that returned above.
  return to > from ? 'nav-forward' : 'nav-back';
}

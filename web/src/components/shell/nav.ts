import type { TranslationKey } from '@/i18n/I18nProvider';

import type { IconName } from './Icon';

/** The five areas of the bottom bar, each a route of its own so it can be linked to. */
export const AREAS: readonly {
  href: string;
  label: TranslationKey;
  icon: IconName;
  testId: string;
}[] = [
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
  { href: '/dice/', label: 'nav.dice', icon: 'dice', testId: 'nav-dice' },
  { href: '/learn/', label: 'nav.learn', icon: 'learn', testId: 'nav-learn' },
];

/** Whether `pathname` (as usePathname gives it, without the base path) lies in the area at `href`. */
export function isInArea(pathname: string, href: string): boolean {
  const normalized = pathname.endsWith('/') ? pathname : `${pathname}/`;
  if (href === '/')
    return normalized === '/' || normalized.startsWith('/table/');
  return (
    normalized.startsWith(href) ||
    (href === '/session/' && normalized.startsWith('/stats/'))
  );
}

'use client';

import Link from 'next/link';

import { PaletteButton } from '@/components/palette/PaletteButton';
import { LANGUAGES } from '@/i18n/I18nProvider';
import { useI18n } from '@/i18n/useI18n';
import { nextThemePreference, useTheme } from '@/lib/useTheme';

import { Icon } from './Icon';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

export function Header() {
  const { t, language, setLanguage } = useI18n();
  const { preference, setThemePreference } = useTheme();
  const nextLanguage =
    LANGUAGES[(LANGUAGES.indexOf(language) + 1) % LANGUAGES.length];
  const themeIcon =
    preference === 'system'
      ? 'system'
      : preference === 'light'
        ? 'sun'
        : 'moon';
  const iconButton =
    'press inline-flex h-11 min-w-11 items-center justify-center rounded-lg px-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground';

  return (
    <header
      className="glass sticky top-0 z-40 border-b border-border pt-[env(safe-area-inset-top)] print:hidden"
      // Named, so a page transition slides the page underneath and the header stays put (globals.css).
      style={{ viewTransitionName: 'site-header' }}
    >
      <div className="mx-auto flex max-w-3xl items-center gap-1 px-3 py-1">
        <Link
          href="/"
          transitionTypes={['page-fade']}
          className="mr-auto flex items-center gap-2.5 rounded-lg py-1 pr-2 font-semibold"
          data-testid="home-link"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a static export serves the SVG as is; next/image adds nothing here */}
          <img src={`${basePath}/logo.svg`} alt="" width={28} height={28} />
          {/* Below 380 px the five buttons leave no room for the name: the logo stays, the name is still read out. */}
          <span className="wordmark text-[1.0625rem] tracking-tight max-[379px]:sr-only">
            DiceBuddy
          </span>
        </Link>
        <PaletteButton />
        <button
          type="button"
          className={iconButton}
          onClick={() => setLanguage(nextLanguage)}
          aria-label={t('header.language', {
            language: t(`languages.${nextLanguage}`),
          })}
          data-testid="language-toggle"
        >
          {nextLanguage.toUpperCase()}
        </button>
        <button
          type="button"
          className={iconButton}
          onClick={() => setThemePreference(nextThemePreference(preference))}
          aria-label={t('header.theme', { theme: t(`theme.${preference}`) })}
          data-testid="theme-toggle"
        >
          <Icon name={themeIcon} />
        </button>
        <Link
          href="/help/"
          transitionTypes={['page-fade']}
          className={iconButton}
          aria-label={t('nav.help')}
          data-testid="help-link"
        >
          <Icon name="help" />
        </Link>
        <Link
          href="/settings/"
          transitionTypes={['page-fade']}
          className={iconButton}
          aria-label={t('nav.settings')}
          data-testid="settings-link"
        >
          <Icon name="settings" />
        </Link>
      </div>
    </header>
  );
}

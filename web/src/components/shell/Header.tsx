'use client';

import Link from 'next/link';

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
    'inline-flex h-11 min-w-11 items-center justify-center rounded-xl px-2 text-sm font-bold hover:bg-muted';

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 pt-[env(safe-area-inset-top)] backdrop-blur">
      <div className="mx-auto flex max-w-3xl items-center gap-1 px-3 py-1">
        <Link
          href="/"
          className="mr-auto flex items-center gap-2 rounded-xl py-1 pr-2 font-bold"
          data-testid="home-link"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a static export serves the SVG as is; next/image adds nothing here */}
          <img src={`${basePath}/logo.svg`} alt="" width={32} height={32} />
          <span className="text-lg">DiceBuddy</span>
        </Link>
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
          className={iconButton}
          aria-label={t('nav.help')}
          data-testid="help-link"
        >
          <Icon name="help" />
        </Link>
        <Link
          href="/settings/"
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

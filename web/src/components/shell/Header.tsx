'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { PaletteButton } from '@/components/palette/PaletteButton';
import { LANGUAGES } from '@/i18n/I18nProvider';
import { useI18n } from '@/i18n/useI18n';
import { nextThemePreference, useTheme } from '@/lib/useTheme';

import { Icon } from './Icon';

const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

/**
 * Whether the wordmark fits beside the header's buttons. How wide it is depends on the skin's display face, its casing
 * and tracking, and the screen, so it is measured rather than guessed: its box takes whatever room the buttons leave,
 * and the name inside it is checked against that room whenever either changes size (a turned phone, a late font).
 */
function useWordmarkFits() {
  const room = useRef<HTMLSpanElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const [fits, setFits] = useState(true);
  useEffect(() => {
    const box = room.current!;
    const text = name.current!;
    const measure = () => setFits(text.offsetWidth <= box.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    observer.observe(text);
    return () => observer.disconnect();
  }, []);
  return { room, name, fits };
}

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
  const { room: wordmarkRoom, name: wordmarkName, fits } = useWordmarkFits();
  const iconButton =
    'press inline-flex h-11 shrink-0 min-w-11 items-center justify-center rounded-lg px-2 text-sm font-semibold text-muted-foreground hover:bg-muted hover:text-foreground';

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
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 pr-2 font-semibold"
          // The name stays the link's name when there is no room to show it.
          aria-label="DiceBuddy"
          data-testid="home-link"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a static export serves the SVG as is; next/image adds nothing here */}
          <img
            src={`${basePath}/logo.svg`}
            alt=""
            width={28}
            height={28}
            className="shrink-0"
          />
          {/* Where the buttons leave no room for the name, in a skin's wide face or on a narrow phone, the logo stays. */}
          <span ref={wordmarkRoom} className="min-w-0 flex-1 overflow-hidden">
            <span
              ref={wordmarkName}
              className={`wordmark inline-block whitespace-nowrap text-[1.0625rem] tracking-tight ${fits ? '' : 'invisible'}`}
              data-testid="wordmark"
            >
              DiceBuddy
            </span>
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

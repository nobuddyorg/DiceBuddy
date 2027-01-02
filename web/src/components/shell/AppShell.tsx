'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, ViewTransition } from 'react';

import { useQuickRollPress } from '@/components/palette/PaletteButton';
import { SmartDiceRolls } from '@/components/smartdice/SmartDice';
import { useI18n } from '@/i18n/useI18n';
import { INTRO_STORAGE_KEY } from '@/appearance/appearance';
import { FONT_WAIT_MS, showPage } from '@/lib/boot';
import { useReducedMotion } from '@/lib/useMotion';
import { useServiceWorker } from '@/lib/useServiceWorker';
import { useAppState } from '@/state/AppState';

import { OverlayBroadcast } from '@/components/overlay/OverlayBroadcast';

import { Ambient } from './Ambient';
import { Header } from './Header';
import { Icon } from './Icon';
import { isInArea, transitionFor, visibleAreas } from './nav';
import { useAppearance } from './useAppearance';
import { isWidePage } from './widePages';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // The stream overlay is a browser source in OBS: nothing but its own cards on a transparent page.
  if (pathname.startsWith('/overlay')) return <BareShell>{children}</BareShell>;
  return <FullShell pathname={pathname}>{children}</FullShell>;
}

/** A page alone: no bars, no background, no skip link; the main landmark still says when the saved data is in. */
function BareShell({ children }: { children: React.ReactNode }) {
  const ready = useOpened();
  useShowWhenReady(ready);
  return (
    // The whole screen, though nothing on it shows: a browser source is sized as a screen.
    <main
      id="main-content"
      className="min-h-dvh"
      data-app-ready={ready || undefined}
    >
      {children}
    </main>
  );
}

function FullShell({
  pathname,
  children,
}: {
  pathname: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  useServiceWorker();
  useFocusOnNavigation(pathname);
  useAppearance();
  const moved = useHasMoved(pathname);
  const { ready, settings } = useAppState();
  const opened = useOpened();
  const shown = useShowWhenReady(opened);
  // A long press on the Roll tab rolls from wherever one is (the power tools' quick roll).
  const quickRollPress = useQuickRollPress();
  // Table mode, the start player picker and the turn timer have no bar; switched off, their pages are ordinary ones that
  // offer to switch them on.
  const tableMode =
    (pathname.startsWith('/table') &&
      (!ready || settings.features.tableMode)) ||
    (pathname.startsWith('/pick') &&
      (!ready || settings.features.startPlayer)) ||
    (pathname.startsWith('/timer') && (!ready || settings.features.turnTimer));

  return (
    // On a wide screen the bottom bar becomes a rail down the left edge, and header and page move over beside it.
    <div
      className={`flex min-h-dvh flex-col ${tableMode ? '' : 'lg:pl-24 print:pl-0'}`}
    >
      <Ambient />
      <OverlayBroadcast />
      <a
        href="#main-content"
        className="sr-only z-50 rounded-lg print:hidden bg-accent-fill px-4 py-2 font-semibold text-accent-fill-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        {t('shell.skipLink')}
      </a>
      {!tableMode && <Header />}
      <main
        id="main-content"
        tabIndex={-1}
        // Hydrated, in the reader's language and the saved data loaded: what end-to-end tests wait for before they type.
        data-app-ready={opened || undefined}
        className={
          tableMode
            ? 'flex-1'
            : `mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-5 lg:px-8 lg:pb-12 lg:pt-8 print:max-w-none print:p-0 ${isWidePage(pathname) ? 'lg:max-w-7xl' : ''}`
        }
      >
        <StorageBanner />
        {/* Smart dice stay connected from page to page; switched off, they are let go. */}
        {ready && settings.features.smartDice && <SmartDiceRolls />}
        <PageTransition shown={shown}>{children}</PageTransition>
      </main>
      {!tableMode && (
        <nav
          aria-label={t('nav.label')}
          className="glass fixed inset-x-0 bottom-0 z-40 border-t print:hidden border-border pb-[env(safe-area-inset-bottom)] shadow-[inset_0_1px_0_var(--highlight)] lg:inset-y-0 lg:right-auto lg:w-24 lg:border-t-0 lg:border-r lg:pb-0 lg:pt-[env(safe-area-inset-top)] lg:shadow-[inset_-1px_0_0_var(--highlight)]"
          // Named, so a page transition slides the page underneath and the bar stays put (globals.css).
          style={{ viewTransitionName: 'site-nav' }}
          // The current area's pill springs open when a move lands on it, not on every page load (globals.css).
          data-moved={moved || undefined}
        >
          <ul className="mx-auto flex max-w-3xl px-1 pt-1.5 pb-1 lg:flex-col lg:gap-2 lg:px-2 lg:pt-4">
            {visibleAreas(settings.features).map((area) => {
              const current = isInArea(pathname, area.href);
              return (
                <li key={area.href} className="flex-1 lg:flex-none">
                  <Link
                    href={area.href}
                    aria-current={current ? 'page' : undefined}
                    transitionTypes={[transitionFor(pathname, area.href)]}
                    className="press group flex min-h-14 lg:min-h-16 flex-col items-center justify-center gap-1 rounded-lg text-xs font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground"
                    data-testid={area.testId}
                    {...(area.href === '/' ? quickRollPress : {})}
                  >
                    <span className="nav-pill flex h-8 w-14 items-center justify-center rounded-full group-hover:bg-muted group-aria-[current=page]:bg-accent-fill group-aria-[current=page]:text-accent-fill-foreground">
                      <Icon name={area.icon} className="h-5 w-5" />
                    </span>
                    {t(area.label)}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}

/**
 * The page inside the shell. A navigation tagged with a transition type (the bottom bar's and the header's links)
 * animates the old page out and the new one in through the View Transitions API, by way of React's <ViewTransition>:
 * React starts it only where the browser has `document.startViewTransition`, and everywhere else the page simply
 * changes. When the app opens, the page's sections rise in one after another, once per tab (see INTRO_STORAGE_KEY).
 */
function PageTransition({
  shown,
  children,
}: {
  /** Whether the page is on screen yet (useShowWhenReady): the sections rise from then on. */
  shown: boolean;
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => {
      setEntered(true);
      try {
        sessionStorage.setItem(INTRO_STORAGE_KEY, '1');
      } catch {
        // Site data blocked: the intro simply plays again on the next load.
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [shown]);
  const slide = reduced
    ? 'none'
    : {
        'nav-forward': 'nav-forward',
        'nav-back': 'nav-back',
        'page-fade': 'page-fade',
        default: 'none',
      };
  return (
    <ViewTransition update={slide} default="none">
      <div className="stagger" data-entered={entered || undefined}>
        {children}
      </div>
    </ViewTransition>
  );
}

/** The app can open: the saved data is in, and the page is in the reader's language (its dictionary has arrived). */
function useOpened(): boolean {
  const app = useAppState();
  const i18n = useI18n();
  return app.ready && i18n.ready;
}

/**
 * Shows the content (lib/boot.ts) once the app is `ready`: in the reader's language, with their saved data in. It waits
 * for the skin's faces too, so no heading changes width a moment later, but never longer than FONT_WAIT_MS. Returns
 * whether the content has been shown.
 */
function useShowWhenReady(ready: boolean): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!ready) return;
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      showPage(document.documentElement);
      setShown(true);
    };
    void document.fonts.ready.then(show);
    const timer = setTimeout(show, FONT_WAIT_MS);
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [ready]);
  return shown;
}

/** Whether this page has seen a client-side navigation since it loaded. */
function useHasMoved(pathname: string): boolean {
  const [initial] = useState(pathname);
  const [moved, setMoved] = useState(false);
  // Adjusting state while rendering, as React documents it: the first move sets it, once.
  if (!moved && pathname !== initial) setMoved(true);
  return moved;
}

/** Moves focus to the main landmark after a client-side navigation, as a full page load would. */
function useFocusOnNavigation(pathname: string) {
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    document.getElementById('main-content')?.focus();
  }, [pathname]);
}

function StorageBanner() {
  const { t } = useI18n();
  const { storageProblem } = useAppState();
  if (!storageProblem) return null;
  return (
    <p
      role="alert"
      className="mb-4 rounded-lg border border-danger px-4 py-3 text-sm"
      data-testid="storage-banner"
    >
      {t(`storage.${storageProblem}`)}
    </p>
  );
}

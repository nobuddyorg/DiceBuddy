'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { useServiceWorker } from '@/lib/useServiceWorker';
import { useAppState } from '@/state/AppState';

import { Header } from './Header';
import { Icon } from './Icon';
import { isInArea, visibleAreas } from './nav';

export function AppShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const pathname = usePathname();
  useServiceWorker();
  useFocusOnNavigation(pathname);
  const { ready, settings } = useAppState();
  // Table mode has no bar; switched off, its page is an ordinary one that offers to switch it on.
  const tableMode =
    pathname.startsWith('/table') && (!ready || settings.features.tableMode);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main-content"
        className="sr-only z-50 rounded-lg bg-accent px-4 py-2 font-semibold text-accent-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
      >
        {t('shell.skipLink')}
      </a>
      {!tableMode && <Header />}
      <main
        id="main-content"
        tabIndex={-1}
        // Hydrated and the saved data loaded: what end-to-end tests wait for before they type.
        data-app-ready={ready || undefined}
        className={
          tableMode
            ? 'flex-1'
            : 'mx-auto w-full max-w-3xl flex-1 px-4 pb-28 pt-4'
        }
      >
        <StorageBanner />
        {children}
      </main>
      {!tableMode && (
        <nav
          aria-label={t('nav.label')}
          className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        >
          <ul className="mx-auto flex max-w-3xl">
            {visibleAreas(settings.features).map((area) => {
              const current = isInArea(pathname, area.href);
              return (
                <li key={area.href} className="flex-1">
                  <Link
                    href={area.href}
                    aria-current={current ? 'page' : undefined}
                    className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold text-muted-foreground aria-[current=page]:text-accent"
                    data-testid={area.testId}
                  >
                    <Icon name={area.icon} />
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
      className="mb-4 rounded-xl border border-danger px-4 py-3 text-sm"
      data-testid="storage-banner"
    >
      {t(`storage.${storageProblem}`)}
    </p>
  );
}

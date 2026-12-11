'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { TOAST_DURATION_MS, toasts } from '@/lib/toasts';
import { useAppState } from '@/state/AppState';

import { PowerIcon } from './PowerIcon';

const subscribe = (listener: () => void) => toasts.subscribe(listener);
const current = () => toasts.current();

/**
 * The toast: one at a time, above the bottom bar, read out by screen readers (a status region that is always there),
 * with Undo when there is something to take back (Ctrl/⌘+Z does the same). It stays eight seconds, and as long as the
 * pointer or focus is on it, so there is time to read it and reach the button.
 */
export function Toaster() {
  const { t } = useI18n();
  const pathname = usePathname();
  const { ready, settings } = useAppState();
  const toast = useSyncExternalStore(subscribe, current, () => undefined);
  // Held for one toast: the next one starts its own time even if the pointer rested on the last.
  const [heldId, setHeldId] = useState<number>();
  const held = toast !== undefined && heldId === toast.id;

  useEffect(() => {
    if (!toast || held) return;
    const timer = window.setTimeout(
      () => toasts.dismiss(toast.id),
      TOAST_DURATION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [toast, held]);

  // Table mode has no bottom bar, so the toast sits lower there.
  const noBar =
    pathname.startsWith('/table') && (!ready || settings.features.tableMode);

  return (
    <div
      className={`pointer-events-none fixed inset-x-0 z-50 flex print:hidden justify-center px-3 ${noBar ? 'bottom-[calc(1rem+env(safe-area-inset-bottom))]' : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))]'}`}
    >
      <div role="status" aria-live="polite" className="max-w-md">
        {toast && (
          // Hover and focus only hold the toast; its buttons are what one acts on.
          // eslint-disable-next-line jsx-a11y/no-static-element-interactions
          <div
            key={toast.id}
            className="pointer-events-auto flex items-center gap-2 rounded-xl bg-foreground py-1.5 pl-4 pr-1.5 text-sm text-background shadow-xl shadow-black/30 transition-[opacity,translate] duration-200 ease-out starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none"
            onPointerEnter={() => setHeldId(toast.id)}
            onPointerLeave={() => setHeldId(undefined)}
            onFocus={() => setHeldId(toast.id)}
            onBlur={() => setHeldId(undefined)}
            data-testid="toast"
          >
            <p className="min-w-0 flex-1 py-1.5 break-words">{toast.message}</p>
            {toast.undo && (
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-background px-3 font-semibold text-foreground transition-transform active:translate-y-px"
                onClick={() => toasts.undo()}
                data-testid="toast-undo"
              >
                <PowerIcon name="undo" className="h-4 w-4" />
                {t('undo.action')}
              </button>
            )}
            <button
              type="button"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg opacity-80 hover:opacity-100"
              onClick={() => toasts.dismiss(toast.id)}
              aria-label={t('undo.dismiss')}
              data-testid="toast-dismiss"
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

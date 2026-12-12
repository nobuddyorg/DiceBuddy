'use client';

import { useEffect, useRef } from 'react';

import { useI18n } from '@/i18n/useI18n';

import { PowerIcon } from './PowerIcon';
import { usePowerTools } from './usePowerTools';

/** The header's way into the command palette: an icon on a phone, a search field look with its shortcut on a wide screen. */
export function PaletteButton() {
  const { t } = useI18n();
  const { openPalette, apple } = usePowerTools();
  return (
    <button
      type="button"
      onClick={openPalette}
      aria-label={t('palette.open')}
      aria-haspopup="dialog"
      aria-keyshortcuts={apple ? 'Meta+K' : 'Control+K'}
      className="mr-1 inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:h-9 sm:min-w-52 sm:justify-start sm:border sm:border-border sm:bg-card sm:pr-1.5 sm:pl-2.5 sm:font-normal"
      data-testid="palette-button"
    >
      <PowerIcon name="search" className="h-5 w-5 sm:h-4 sm:w-4" />
      <span className="hidden flex-1 text-left sm:inline">
        {t('palette.openHint')}
      </span>
      <kbd className="hidden rounded-md border border-b-2 border-control-border bg-muted px-1.5 font-sans text-xs font-semibold sm:inline">
        {apple ? '⌘K' : `${t('shortcuts.ctrl')} K`}
      </kbd>
    </button>
  );
}

const LONG_PRESS_MS = 500;

/**
 * Long-pressing the Roll tab opens a quick roll instead of the page: a held touch, or a right click, which is what a
 * long press becomes on Android. The tap that ends a long press does not also follow the link.
 */
export function useQuickRollPress(): Pick<
  React.HTMLAttributes<HTMLElement>,
  | 'onPointerDown'
  | 'onPointerUp'
  | 'onPointerLeave'
  | 'onPointerCancel'
  | 'onContextMenu'
  | 'onClickCapture'
> {
  const { openQuickRoll } = usePowerTools();
  const timer = useRef<number>(undefined);
  const fired = useRef(false);
  const cancel = () => window.clearTimeout(timer.current);
  // A press still held when the button goes away opens nothing.
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return {
    onPointerDown(event) {
      fired.current = false;
      if (event.pointerType === 'mouse') return;
      cancel();
      timer.current = window.setTimeout(() => {
        if (fired.current) return;
        fired.current = true;
        openQuickRoll();
      }, LONG_PRESS_MS);
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onPointerCancel: cancel,
    onContextMenu(event) {
      event.preventDefault();
      cancel();
      if (!fired.current) {
        fired.current = true;
        openQuickRoll();
      }
    },
    onClickCapture(event) {
      if (!fired.current) return;
      fired.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

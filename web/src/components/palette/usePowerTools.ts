'use client';

import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
} from 'react';

import type { ShortcutId } from '@/lib/shortcuts';

import type { PowerActions } from './usePowerActions';

// The power tools' context, apart from the provider (PowerTools.tsx) that renders the palette and sheets which read it.

export interface QuickRollRequest {
  readonly notation?: string;
  /** Roll at once, as the palette's "Quick roll 3d6 here" does. */
  readonly roll?: boolean;
}

export interface PowerToolsApi {
  readonly openPalette: () => void;
  readonly openShortcuts: () => void;
  readonly openQuickRoll: (request?: QuickRollRequest) => void;
  /** Takes on a page shortcut (Space rolls on the Roll page); returns the release. */
  readonly register: (id: ShortcutId, handler: () => void) => () => void;
  /** ⌘ or Ctrl, for the keys shown. */
  readonly apple: boolean;
  readonly actions: PowerActions;
}

export const PowerToolsContext = createContext<PowerToolsApi | undefined>(
  undefined,
);

export function usePowerTools(): PowerToolsApi {
  const context = useContext(PowerToolsContext);
  if (!context) throw new Error('usePowerTools must be used within PowerTools');
  return context;
}

/** Lets a page handle a shortcut while it is open and `enabled`: the Roll page rolls on Space. */
export function usePageShortcut(
  id: ShortcutId,
  handler: () => void,
  enabled = true,
): void {
  const tools = useContext(PowerToolsContext);
  const ref = useRef(handler);
  useLayoutEffect(() => {
    ref.current = handler;
  });
  useEffect(() => {
    if (!tools || !enabled) return;
    return tools.register(id, () => ref.current());
  }, [tools, id, enabled]);
}

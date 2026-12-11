'use client';

import { usePathname, useRouter } from 'next/navigation';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { visibleAreas } from '@/components/shell/nav';
import { useI18n } from '@/i18n/useI18n';
import { useClientValue } from '@/lib/useClientValue';
import { parseRollLink } from '@/lib/deepLink';
import {
  isApplePlatform,
  matchShortcut,
  type FocusTarget,
  type ShortcutId,
  type ShortcutMatch,
} from '@/lib/shortcuts';
import { toasts } from '@/lib/toasts';
import { useAppState } from '@/state/AppState';

import { CommandPalette } from './CommandPalette';
import { clearSearch } from './links';
import { QuickRollSheet } from './QuickRoll';
import { ShortcutSheet } from './ShortcutSheet';
import { Toaster } from './Toaster';
import {
  focusPendingDiceField,
  usePowerActions,
  withSlash,
  type PowerActions,
} from './usePowerActions';
import { useLatestApp } from './useRollNotation';

export interface QuickRollRequest {
  readonly notation?: string;
  /** Roll at once, as the palette's "Quick roll 3d6 here" does. */
  readonly roll?: boolean;
}

interface PowerToolsApi {
  readonly openPalette: () => void;
  readonly openShortcuts: () => void;
  readonly openQuickRoll: (request?: QuickRollRequest) => void;
  /** Takes on a page shortcut (Space rolls on the Roll page); returns the release. */
  readonly register: (id: ShortcutId, handler: () => void) => () => void;
  /** ⌘ or Ctrl, for the keys shown. */
  readonly apple: boolean;
  readonly actions: PowerActions;
}

const PowerToolsContext = createContext<PowerToolsApi | undefined>(undefined);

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

function describe(element: Element | null): FocusTarget | undefined {
  if (!element || element === document.body) return undefined;
  return {
    tagName: element.tagName,
    type: element.getAttribute('type') ?? undefined,
    role: element.getAttribute('role'),
    isContentEditable: (element as HTMLElement).isContentEditable,
    href: element.hasAttribute('href'),
  };
}

/** The power tools around the app: command palette, keyboard shortcuts, quick roll, undo toasts and deep links. */
export function PowerTools({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const latest = useLatestApp();
  const actions = usePowerActions();
  const apple = useClientValue(
    () => isApplePlatform(navigator.userAgent),
    false,
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [quickRoll, setQuickRoll] = useState<
    (QuickRollRequest & { readonly nonce: number }) | undefined
  >();
  const handlers = useRef(new Map<ShortcutId, () => void>());
  const pathname = usePathname();
  const { ready } = useAppState();
  // After the shell's focus move (a child's effect runs before this parent's), `/` lands in the dice field.
  useEffect(() => focusPendingDiceField(), [pathname, ready]);

  const openQuickRoll = useCallback(
    (request: QuickRollRequest = {}) =>
      setQuickRoll((previous) => ({
        ...request,
        nonce: (previous?.nonce ?? 0) + 1,
      })),
    [],
  );

  const api = useMemo<PowerToolsApi>(
    () => ({
      openPalette: () => setPaletteOpen(true),
      openShortcuts: () => setShortcutsOpen(true),
      openQuickRoll,
      register: (id, handler) => {
        handlers.current.set(id, handler);
        return () => {
          if (handlers.current.get(id) === handler) handlers.current.delete(id);
        };
      },
      apple,
      actions,
    }),
    [openQuickRoll, apple, actions],
  );

  const run = useCallback(
    (match: ShortcutMatch) => {
      const page = handlers.current.get(match.id);
      switch (match.id) {
        case 'palette':
          setPaletteOpen((open) => !open);
          return;
        case 'help':
          setShortcutsOpen(true);
          return;
        case 'undo':
          toasts.undo();
          return;
        case 'settings':
          actions.go('/settings/');
          return;
        case 'area': {
          const area = visibleAreas(latest.current.settings.features)[
            match.index ?? 0
          ];
          if (area) actions.go(area.href);
          return;
        }
        case 'tableMode':
          router.push('/table/');
          return;
        case 'quickRoll':
          openQuickRoll();
          return;
        case 'focusDice':
          actions.focusDice();
          return;
        case 'newSession':
          void actions.newSession();
          return;
        case 'removeLastRoll':
          void actions.removeLastRoll();
          return;
        case 'copyLink':
          if (page) page();
          else actions.copyPoolLink();
          return;
        default:
          page?.();
      }
    },
    [actions, latest, openQuickRoll, router],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const match = matchShortcut(event, {
        features: latest.current.settings.features,
        target: describe(document.activeElement),
        dialogOpen: document.querySelector('dialog[open]') !== null,
        pageHandles: new Set(handlers.current.keys()),
      });
      if (!match) return;
      event.preventDefault();
      run(match);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [latest, run]);

  return (
    <PowerToolsContext.Provider value={api}>
      {children}
      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
      />
      <ShortcutSheet
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
      <QuickRollSheet
        request={quickRoll}
        onClose={() => setQuickRoll(undefined)}
      />
      <Toaster />
      <DeepLinks actions={actions} />
    </PowerToolsContext.Provider>
  );
}

/**
 * Acts on the address the app was opened with: `/?dice=…&roll=1` puts dice in (and rolls them), text shared to the
 * installed app is searched for dice, `/session/?new=1` (the home-screen shortcut) starts a session.
 */
function DeepLinks({ actions }: { actions: PowerActions }) {
  const { t } = useI18n();
  const latest = useLatestApp();
  const pathname = usePathname();
  const { ready } = useAppState();
  const handled = useRef<string>(undefined);

  useEffect(() => {
    if (!ready || window.location.search === '') return;
    const key = `${pathname}${window.location.search}`;
    if (handled.current === key) return;
    handled.current = key;
    const app = latest.current;
    const path = withSlash(pathname);
    const params = new URLSearchParams(window.location.search);
    if (path === '/') {
      const link = parseRollLink(
        window.location.search,
        (notation) => app.parse(notation).ok,
      );
      if (link.dice === undefined) return;
      clearSearch();
      app.updateSettings({ lastPool: link.dice });
      if (link.roll) void actions.rollAndAnnounce(link.dice);
      else if (!params.has('dice'))
        toasts.show(t('link.sharedIn', { notation: link.dice }));
    } else if (path === '/session/' && params.get('new') === '1') {
      clearSearch();
      void actions.newSession();
    }
  }, [ready, pathname, latest, actions, t]);

  return null;
}

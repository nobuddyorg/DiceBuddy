'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useMemo } from 'react';

import { announcement } from '@/components/roll/RollResult';
import { useI18n } from '@/i18n/useI18n';
import type { CalculatorLink } from '@/lib/deepLink';
import { download, stamp } from '@/lib/download';
import { toasts } from '@/lib/toasts';
import { toCsv } from '@/storage/csv';

import { copyLink, rollUrl, sendCalculatorLink } from './links';
import { useLatestApp, useRollNotation } from './useRollNotation';

/** A path as usePathname gives it, with the trailing slash the static export's routes have. */
export const withSlash = (path: string) =>
  path.endsWith('/') ? path : `${path}/`;

const diceField = () =>
  document.querySelector<HTMLInputElement>(
    'main input[data-testid$="builder-input"]',
  );

/** Focuses the first dice field once it is there: a page that was just navigated to renders it a moment later. */
function focusDiceField(): boolean {
  const field = diceField();
  field?.focus();
  field?.select();
  return field !== null;
}

// Set when `/` has to go to the Roll page first: the shell moves focus to the page after a navigation, so the field
// is focused after that, by PowerTools' own effect, which runs after the shell's.
let diceFocusPending = false;

/** Focuses the dice field if a navigation was waiting to; PowerTools calls it whenever the page changes. */
export function focusPendingDiceField(): void {
  if (diceFocusPending && focusDiceField()) diceFocusPending = false;
}

/** What the palette, the shortcuts and the links do: each a plain function over the latest app state. */
export function usePowerActions() {
  const router = useRouter();
  const pathname = usePathname();
  const { t, locale } = useI18n();
  const latest = useLatestApp();
  const rollNotation = useRollNotation();

  return useMemo(() => {
    /** Goes to a route; on the page already, only its hash (a tab, a section) changes, which the page follows. */
    const go = (href: string) => {
      const [path, hash] = href.split('#');
      if (withSlash(pathname) !== path) router.push(href);
      else if (hash !== undefined) window.location.hash = hash;
    };

    /** Rolls and says what came up, with an Undo that takes the roll out again. */
    const rollAndAnnounce = async (notation: string) => {
      const record = await rollNotation(notation);
      if (!record) return undefined;
      toasts.show(announcement(record, t, locale), () =>
        latest.current.deleteRoll(record.id, { quiet: true }),
      );
      return record;
    };

    return {
      go,
      rollAndAnnounce,
      /** Puts dice into the Roll page and rolls them there. */
      async rollOnRollPage(notation: string) {
        latest.current.updateSettings({ lastPool: notation });
        go('/');
        return rollAndAnnounce(notation);
      },
      openCalculator(link: CalculatorLink) {
        sendCalculatorLink(link);
        if (withSlash(pathname) === '/calculator/')
          // Already open, maybe on another tab: back to Chances, which the link fills.
          window.history.replaceState(
            window.history.state,
            '',
            window.location.pathname,
          );
        else router.push('/calculator/');
      },
      async newSession() {
        const app = latest.current;
        const previous = app.session?.id;
        const created = await app.newSession();
        toasts.show(
          t('undo.sessionStarted', { name: created.name }),
          async () => {
            await latest.current.deleteSession(created.id, { quiet: true });
            if (previous) latest.current.selectSession(previous);
          },
        );
      },
      async removeLastRoll() {
        const last = latest.current.lastRoll;
        if (!last) {
          toasts.show(t('undo.noRoll'));
          return;
        }
        await latest.current.deleteRoll(last.id);
      },
      copyPoolLink(notation = latest.current.settings.lastPool) {
        void copyLink(rollUrl(notation), t);
      },
      focusDice() {
        if (focusDiceField()) return;
        diceFocusPending = true;
        go('/');
      },
      async exportData(format: 'json' | 'csv') {
        const store = latest.current.store;
        if (!store) return;
        const data = await store.exportAll(Date.now());
        if (format === 'json')
          download(
            `dicebuddy-all-${stamp()}.json`,
            'application/json',
            JSON.stringify(data, null, 2),
          );
        else download(`dicebuddy-all-${stamp()}.csv`, 'text/csv', toCsv(data));
      },
    };
  }, [router, pathname, t, locale, latest, rollNotation]);
}

export type PowerActions = ReturnType<typeof usePowerActions>;

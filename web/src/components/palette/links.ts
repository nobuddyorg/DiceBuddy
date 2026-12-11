'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import {
  appUrl,
  calculatorLinkSearch,
  parseCalculatorLink,
  rollLinkSearch,
  type CalculatorLink,
} from '@/lib/deepLink';
import { toasts } from '@/lib/toasts';
import type { useI18n } from '@/i18n/useI18n';

// Read as a literal `process.env.NEXT_PUBLIC_X` expression, the only form Next's static export inlines.
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? '';

type Translate = ReturnType<typeof useI18n>['t'];

/** The address that opens the Roll page with `dice` put in, and rolled when `roll`. */
export function rollUrl(dice: string, roll = false): string {
  return appUrl(
    window.location.origin,
    BASE_PATH,
    '/',
    rollLinkSearch({ dice, roll }),
  );
}

export function calculatorUrl(link: CalculatorLink): string {
  return appUrl(
    window.location.origin,
    BASE_PATH,
    '/calculator/',
    calculatorLinkSearch(link),
  );
}

/** Copies a link and says so; where the clipboard is refused (no secure context), the toast shows the link to copy by hand. */
export async function copyLink(url: string, t: Translate): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    toasts.show(t('link.copied'));
  } catch {
    toasts.show(t('link.copyFailed', { url }));
  }
}

/** Takes the query off the address once it has been acted on, so a reload does not roll again; the hash stays. */
export function clearSearch(): void {
  if (window.location.search === '') return;
  window.history.replaceState(
    window.history.state,
    '',
    `${window.location.pathname}${window.location.hash}`,
  );
}

const CALCULATOR_LINK_EVENT = 'dicebuddy:calculator-link';
let pendingCalculatorLink: CalculatorLink | undefined;

/** Hands a link to the Calculator: straight to it when it is open, else kept for it to pick up as it opens. */
export function sendCalculatorLink(link: CalculatorLink): void {
  pendingCalculatorLink = link;
  window.dispatchEvent(new Event(CALCULATOR_LINK_EVENT));
}

/**
 * The link the Calculator was opened with (its address, or one handed over by the palette), and a number that changes
 * with every new one, so the page can start its Chances afresh from it.
 */
export function useCalculatorLink(
  valid: (notation: string) => boolean,
  ready: boolean,
): { readonly link?: CalculatorLink; readonly nonce: number } {
  const [state, setState] = useState<{ link?: CalculatorLink; nonce: number }>({
    nonce: 0,
  });
  const validRef = useRef(valid);
  useLayoutEffect(() => {
    validRef.current = valid;
  });
  const take = useCallback(() => {
    const fromAddress = parseCalculatorLink(
      window.location.search,
      validRef.current,
    );
    const link =
      pendingCalculatorLink ??
      (fromAddress.dice.length > 0 || fromAddress.question || fromAddress.tab
        ? fromAddress
        : undefined);
    pendingCalculatorLink = undefined;
    if (!link) return;
    clearSearch();
    setState((previous) => ({ link, nonce: previous.nonce + 1 }));
  }, []);

  useEffect(() => {
    // Named dice in a link need the saved dice to be read first.
    if (!ready) return;
    take();
    window.addEventListener(CALCULATOR_LINK_EVENT, take);
    return () => window.removeEventListener(CALCULATOR_LINK_EVENT, take);
  }, [ready, take]);

  return state;
}

'use client';

import { useEffect, useState } from 'react';

import { useI18n } from '@/i18n/useI18n';
import { PALETTES, schemeFor } from '@/appearance/appearance';
import { formatNumber, formatPercent } from '@/lib/format';
import { useClientValue } from '@/lib/useClientValue';
import { useReducedMotion } from '@/lib/useMotion';

import {
  parseOverlayOptions,
  type Layout,
  type OverlayOptions,
} from './options';
import {
  nextShown,
  OVERLAY_CHANNEL,
  parseOverlayMessage,
  rareOf,
  type HiddenMessage,
  type RollMessage,
} from './protocol';

/** Where each layout puts its card on the 16:9 canvas of a browser source. */
const PLACES: Readonly<Record<Layout, string>> = {
  'lower-third': 'fixed inset-x-[4vw] bottom-[6vh]',
  corner: 'fixed top-[4vh] right-[3vw]',
  centre: 'fixed inset-0 flex items-center justify-center',
};

/**
 * The stream overlay: a transparent page for an OBS browser source that shows the latest roll the main window
 * broadcasts – result, odds, luck and a highlight for a rare one. Its layout and look come from its address alone.
 */
export function StreamOverlay() {
  const search = useClientValue(() => window.location.search, '');
  const options = parseOverlayOptions(search);
  const [shown, setShown] = useState<RollMessage | HiddenMessage>();
  useLook(options);

  const hidden = options.hidden;
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(OVERLAY_CHANNEL);
    channel.onmessage = (event: MessageEvent) => {
      const message = parseOverlayMessage(event.data);
      if (message) setShown((current) => nextShown(current, message, hidden));
    };
    // Just opened (or reloaded by OBS): ask the main window for the latest roll.
    channel.postMessage({ v: 1, type: 'request' });
    return () => channel.close();
  }, [hidden]);

  return (
    <div data-testid="overlay" data-layout={options.layout}>
      <h1 className="sr-only">DiceBuddy</h1>
      {shown && (
        <div className={PLACES[options.layout]}>
          <OverlayCard
            key={shown.id + shown.type}
            shown={shown}
            layout={options.layout}
          />
        </div>
      )}
    </div>
  );
}

/** The address's look, over whatever the browser has stored: OBS keeps site data of its own. */
function useLook(options: OverlayOptions) {
  const { theme, palette, accent } = options;
  useEffect(() => {
    const root = document.documentElement;
    if (palette) root.setAttribute('data-palette', palette);
    if (accent) root.setAttribute('data-accent', accent);
    // A palette made for one scheme keeps it, as everywhere in the app.
    const shownPalette = PALETTES.find(
      (each) => each === root.getAttribute('data-palette'),
    );
    if (theme)
      root.setAttribute(
        'data-theme',
        shownPalette ? schemeFor(shownPalette, theme) : theme,
      );
    // No grain over the stream.
    root.removeAttribute('data-grain');
  }, [theme, palette, accent]);
}

function OverlayCard({
  shown,
  layout,
}: {
  shown: RollMessage | HiddenMessage;
  layout: Layout;
}) {
  const { t, locale } = useI18n();
  const reduced = useReducedMotion();
  const big = layout === 'centre';
  const rare = shown.type === 'roll' ? rareOf(shown.result) : undefined;
  const heading = shown.player
    ? t('overlay.byPlayer', { player: shown.player, notation: shown.notation })
    : shown.notation;

  return (
    <section
      className={`surface border-2 px-5 py-3 ${rare ? 'border-accent' : 'border-transparent'} ${reduced ? '' : 'fade-up'} ${big ? 'min-w-[30vw] px-10 py-8 text-center' : ''} ${layout === 'lower-third' ? 'flex flex-wrap items-center gap-x-8 gap-y-2' : ''}`}
      style={
        rare && !reduced
          ? {
              boxShadow:
                '0 0 2.5rem color-mix(in oklab, var(--accent) 55%, transparent)',
            }
          : undefined
      }
      data-testid="overlay-card"
      data-rare={rare ? rare.direction : undefined}
      aria-live="polite"
    >
      <p
        className="text-lg font-semibold text-muted-foreground"
        data-testid="overlay-heading"
      >
        {heading}
      </p>
      {shown.type === 'hidden' ? (
        <p
          className={`${big ? 'text-7xl' : 'text-4xl'} font-black`}
          data-testid="overlay-hidden"
        >
          {t('overlay.hidden')}
        </p>
      ) : shown.result.kind === 'sum' ? (
        <>
          <p
            className={`${big ? 'text-[10rem]' : 'text-6xl'} leading-none font-black tabular`}
            data-testid="overlay-total"
          >
            {formatNumber(shown.result.total, locale)}
          </p>
          <div className="text-lg">
            {shown.faces.length > 1 && shown.faces.length <= 12 && (
              <p
                className="text-muted-foreground tabular"
                data-testid="overlay-faces"
              >
                [{shown.faces.join(', ')}]
              </p>
            )}
            <p className="font-semibold" data-testid="overlay-chance">
              {t('overlay.chance', {
                chance: formatPercent(shown.result.exactly, locale),
              })}
            </p>
            <p data-testid="overlay-luck">
              {t('overlay.luck', {
                percent: new Intl.NumberFormat(locale, {
                  style: 'percent',
                  maximumFractionDigits: 0,
                }).format(shown.result.luck),
              })}
            </p>
          </div>
        </>
      ) : (
        <ul className="text-3xl font-bold" data-testid="overlay-symbols">
          {shown.result.symbols.map((symbol) => (
            <li key={symbol.label}>
              {symbol.count} × {symbol.label}{' '}
              <span className="text-lg font-semibold">
                ({formatPercent(symbol.exactly, locale)})
              </span>
            </li>
          ))}
        </ul>
      )}
      {rare && (
        <p
          className="rounded-md bg-accent px-3 py-1 text-lg font-bold text-accent-foreground"
          data-testid="overlay-rare"
        >
          {t(
            rare.direction === 'high' ? 'overlay.rareHigh' : 'overlay.rareLow',
            {
              n: formatNumber(rare.oneIn, locale),
            },
          )}
        </p>
      )}
    </section>
  );
}

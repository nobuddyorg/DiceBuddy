import { ACCENTS, PALETTES } from '@/appearance/appearance';
import type { Accent, Palette, Scheme } from '@/appearance/themes';

import type { HiddenChoice } from './protocol';

/** Where the overlay sits on the stream: a lower third, a badge in the corner, or the result big in the middle. */
export const LAYOUTS = ['lower-third', 'corner', 'centre'] as const;
export type Layout = (typeof LAYOUTS)[number];
export const HIDDEN_CHOICES: readonly HiddenChoice[] = ['wait', 'placeholder'];

/**
 * How an overlay looks, all of it in its address, so the URL pasted into OBS says everything: OBS's browser keeps
 * site data of its own, so nothing can be left to the settings. The look is the app's at the time the address was
 * made; without one the overlay takes the look stored in its browser.
 */
export interface OverlayOptions {
  readonly layout: Layout;
  readonly hidden: HiddenChoice;
  readonly theme?: Scheme;
  readonly palette?: Palette;
  readonly accent?: Accent;
}

export const DEFAULT_OVERLAY_OPTIONS: OverlayOptions = {
  layout: 'lower-third',
  hidden: 'wait',
};

function oneOf<T extends string>(
  options: readonly T[],
  value: string | null,
): T | undefined {
  return options.find((option) => option === value);
}

/** The options in an address's query; anything missing or unknown is the default. */
export function parseOverlayOptions(search: string): OverlayOptions {
  const query = new URLSearchParams(search);
  const theme = oneOf(['light', 'dark'] as const, query.get('theme'));
  const palette = oneOf(PALETTES, query.get('palette'));
  const accent = oneOf(ACCENTS, query.get('accent'));
  return {
    layout:
      oneOf(LAYOUTS, query.get('layout')) ?? DEFAULT_OVERLAY_OPTIONS.layout,
    hidden:
      oneOf(HIDDEN_CHOICES, query.get('hidden')) ??
      DEFAULT_OVERLAY_OPTIONS.hidden,
    ...(theme && { theme }),
    ...(palette && { palette }),
    ...(accent && { accent }),
  };
}

/** The overlay's address for `options`, under the app's address `base` (origin and base path, without a slash). */
export function overlayUrl(base: string, options: OverlayOptions): string {
  const query = new URLSearchParams({
    layout: options.layout,
    hidden: options.hidden,
  });
  if (options.theme) query.set('theme', options.theme);
  if (options.palette) query.set('palette', options.palette);
  if (options.accent) query.set('accent', options.accent);
  return `${base}/overlay/?${query.toString()}`;
}

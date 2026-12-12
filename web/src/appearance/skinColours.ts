/**
 * A skin's colours in one scheme as the skin editor changes them. Someone picks four (the accent, the page, the cards
 * and the text); the colours that follow from those are worked out, and the contrast guard then moves any text or mark
 * colour that would fall below WCAG AA (themeCheck.ts's pairs) to the nearest one that clears it (colourFit.ts), so a
 * skin made on the device passes the same check as the built-ins without anyone having to know the rules.
 */

import { clears, fitContrast, mix, type Toward } from './colourFit';
import { THEMES, type Scheme } from './themes';
import type { SkinColours } from './worldSkins';

/** The colours the editor offers in each scheme; the rest follow from them. */
export const COLOUR_PICKS = [
  'accent',
  'background',
  'card',
  'foreground',
] as const;
export type ColourPick = (typeof COLOUR_PICKS)[number];

export type ColourToken = keyof SkinColours;

/** Text on light surfaces moves towards black, on dark ones towards white. */
export function textToward(scheme: Scheme): Toward {
  return scheme === 'light' ? 'darker' : 'lighter';
}

const SERIES = [
  'series-1',
  'series-2',
  'series-3',
  'series-4',
  'series-5',
  'series-6',
] as const;

/**
 * A page or card colour as near to the pick as keeps the scheme what it is: a light scheme's surfaces light enough,
 * a dark one's dark enough, for the charts' series colours (3:1, as checked on the card). That also keeps a readable
 * text colour always within reach of the guard below.
 */
export function fitSurface(colour: string, scheme: Scheme): string {
  const base = THEMES[0].schemes[scheme];
  // Black or white always clears the series, as the base theme's own cards do.
  return fitContrast(
    colour,
    SERIES.map((token) => base[token]),
    3,
    scheme === 'light' ? 'lighter' : 'darker',
    true,
  )!;
}

/** A colour the guard moved, from what was picked (or worked out) to what is used. */
export interface Adjustment {
  readonly token: ColourToken;
  readonly from: string;
  readonly to: string;
}

export interface ColourEdit {
  readonly colours: SkinColours;
  readonly adjusted: readonly Adjustment[];
}

/** Colours the guard may move: the surfaces to their scheme's side, the rest to clear their minimum. */
const GUARDED: readonly ColourToken[] = [
  'background',
  'card',
  'foreground',
  'muted-foreground',
  'accent',
  'danger',
  'control-border',
  'chart-bar',
];

/**
 * Light or dark type on the accent, white where both would do: whichever clears 4.5:1, the dark one a deep shade of
 * the accent itself. One of the two always does (white or black has at least 4.58:1 with any colour).
 */
function onAccent(accent: string): string {
  return clears('#ffffff', [accent], 4.5)
    ? '#ffffff'
    : fitContrast(mix(accent, '#000000', 0.85), [accent], 4.5, 'darker')!;
}

/** Text the app sets straight on the page, not on a card: what an image behind the page could get in the way of. */
const PAGE_TEXT: readonly ColourToken[] = [
  'foreground',
  'muted-foreground',
  'accent',
  'danger',
];

/**
 * What text on the page could sit on with an image behind it under a scrim of the page colour at `scrim` (0–1). Taken
 * conservatively: wherever text lands the image could be pure black or pure white, seen through the scrim.
 */
export function underImage(background: string, scrim: number): string[] {
  return ['#000000', '#ffffff'].map((pixel) => mix(pixel, background, scrim));
}

/**
 * Every text and mark colour of `next` moved, if it must be, to clear its minimum on what it sits on: the page, the
 * cards and the muted fill, and with an image (`scrim`) what the page text could sit on over it. A colour that cannot
 * clear it (only over an image under too thin a scrim) is left for the check to refuse. A changed accent brings its
 * type and hover. `adjusted` lists what moved from `intended`.
 */
function guard(
  next: Record<ColourToken, string>,
  scheme: Scheme,
  scrim: number | undefined,
  before: SkinColours,
  intended: Readonly<Record<ColourToken, string>>,
): ColourEdit {
  const surfaces = [next.background, next.card, next.muted];
  const page =
    scrim === undefined
      ? surfaces
      : [...surfaces, ...underImage(next.background, scrim)];
  const toward = textToward(scheme);
  const minimums: readonly (readonly [
    ColourToken,
    number,
    readonly string[],
  ])[] = [
    ...PAGE_TEXT.map((token) => [token, 4.5, page] as const),
    ['control-border', 3, surfaces],
    ['chart-bar', 3, [next.card]],
  ];
  for (const [token, ratio, on] of minimums)
    next[token] = fitContrast(next[token], on, ratio, toward) ?? next[token];

  // A new accent brings its type, its hover (a shade further from the type, so it reads as well) and the artwork's
  // colour, a touch softer than the accent.
  if (next.accent !== before.accent) {
    next.ornament = mix(next.accent, next.card, 0.25);
    const type = onAccent(next.accent);
    next['accent-foreground'] = type;
    next['accent-hover'] = mix(
      next.accent,
      type === '#ffffff' ? '#000000' : '#ffffff',
      0.15,
    );
  }

  return {
    colours: next,
    adjusted: GUARDED.filter((token) => next[token] !== intended[token]).map(
      (token) => ({ token, from: intended[token], to: next[token] }),
    ),
  };
}

/**
 * A scheme's colours after one pick changed to `value`: the pick (a surface kept on its scheme's side), the colours
 * that follow from it, then every text and mark colour moved, if it must be, to clear its minimum on what it sits on,
 * over an image under `scrim` if there is one. `adjusted` lists what the guard moved, for the warning: from what was
 * picked or worked out, to what is used.
 */
export function editColours(
  colours: SkinColours,
  scheme: Scheme,
  pick: ColourPick,
  value: string,
  scrim?: number,
): ColourEdit {
  const picked = value.toLowerCase();
  const next: Record<ColourToken, string> = {
    ...colours,
    [pick]:
      pick === 'background' || pick === 'card'
        ? fitSurface(picked, scheme)
        : picked,
  };
  // What follows from the pick: the muted fill from the page, the hairline from the card, the quieter text from the
  // text, the light from the accent.
  if (pick === 'background')
    next.muted = mix(next.background, next.foreground, 0.06);
  if (pick === 'card') next.border = mix(next.card, next.foreground, 0.14);
  if (pick === 'foreground')
    next['muted-foreground'] = mix(next.foreground, next.card, 0.3);
  if (pick === 'accent') next.glow = next.accent;
  return guard(next, scheme, scrim, colours, { ...next, [pick]: picked });
}

/** A scheme's colours with the text moved, where it must be, to stay readable over an image under `scrim`. */
export function fitToImage(
  colours: SkinColours,
  scheme: Scheme,
  scrim: number,
): ColourEdit {
  return guard({ ...colours }, scheme, scrim, colours, colours);
}

/** Whether a scheme's text stays readable on the page over any image under a scrim at `scrim` (see underImage). */
export function readableOverImage(
  colours: SkinColours,
  scrim: number,
): boolean {
  const under = underImage(colours.background, scrim);
  return PAGE_TEXT.every((token) => clears(colours[token], under, 4.5));
}

/** How finely the scrim is set: in twentieths. */
export const SCRIM_STEPS = 20;

/**
 * The thinnest scrim, in twentieths, under which the guard can still make text readable over any image in both
 * schemes: black text on a light page, white on a dark one, clears 4.5:1 over what lies under the scrim. What the
 * editor's slider starts at; 1 (the page colour alone) if not even that would do, which only a page colour in the
 * middle, never one the editor lets through, comes to.
 */
export function minScrim(
  schemes: Readonly<Record<Scheme, SkinColours>>,
): number {
  const steps = Array.from(
    { length: SCRIM_STEPS },
    (_, step) => step / SCRIM_STEPS,
  );
  return (
    steps.find(
      (scrim) =>
        clears('#000000', underImage(schemes.light.background, scrim), 4.5) &&
        clears('#ffffff', underImage(schemes.dark.background, scrim), 4.5),
    ) ?? 1
  );
}

import {
  ACCENT_DEFINITIONS,
  THEMES,
  type Accent,
  type Palette,
  type Scheme,
  type ThemeDefinition,
} from './themes';

/**
 * The look: a palette (the neutrals and how surfaces are lit), an accent colour, a grain texture and a motion level.
 * Every one of them ends up as an attribute on <html> that globals.css keys its tokens on:
 * `data-palette`, `data-accent`, `data-grain`, `data-motion`, next to the light/dark `data-theme` (useTheme.ts).
 *
 * The settings store (IndexedDB) is the record; IndexedDB is asynchronous, so a copy of these four lives in
 * localStorage too, where the blocking script in the page head reads it before the first paint.
 */

export type { Accent, Palette, Scheme } from './themes';

/** The theme ids, in the order the picker shows them (themes.ts). */
export const PALETTES: readonly Palette[] = THEMES.map((entry) => entry.id);

/** The accent ids, in the order the picker shows them (themes.ts). */
export const ACCENTS: readonly Accent[] = ACCENT_DEFINITIONS.map(
  (entry) => entry.id,
);

/** Each theme's schemes and its page background in each (from the registry). */
export const PALETTE_BACKGROUNDS: Readonly<
  Record<Palette, Partial<Record<Scheme, string>>>
> = Object.fromEntries(
  THEMES.map((entry) => [
    entry.id,
    Object.fromEntries(
      (['light', 'dark'] as const).flatMap((scheme) => {
        const tokens = (entry as ThemeDefinition).schemes[scheme];
        return tokens ? [[scheme, tokens.background]] : [];
      }),
    ),
  ]),
) as Record<Palette, Partial<Record<Scheme, string>>>;

/** Each accent's swatch colour as the picker shows it: its light-surface value. */
export const ACCENT_SWATCHES: Readonly<Record<Accent, string>> =
  Object.fromEntries(
    ACCENT_DEFINITIONS.map((entry) => [entry.id, entry.light.accent]),
  ) as Record<Accent, string>;

export interface Appearance {
  readonly palette: Palette;
  readonly accent: Accent;
  /** A faint film grain over the page background. */
  readonly grain: boolean;
  /** Fewer and shorter animations, whatever the system says. */
  readonly reduceMotion: boolean;
}

export const DEFAULT_APPEARANCE: Appearance = {
  palette: 'graphite',
  accent: 'indigo',
  grain: false,
  reduceMotion: false,
};

export const APPEARANCE_STORAGE_KEY = 'appearance';

/**
 * Set in sessionStorage once the opening rise has played (AppShell). The head script then marks `<html data-intro>`,
 * so a reload or a new page in the same tab paints at once instead of replaying the intro: it belongs to opening the
 * app, not to every page load.
 */
export const INTRO_STORAGE_KEY = 'intro-played';

const isPalette = (value: unknown): value is Palette =>
  (PALETTES as readonly unknown[]).includes(value);
const isAccent = (value: unknown): value is Accent =>
  (ACCENTS as readonly unknown[]).includes(value);

/** Whatever was stored (an older or newer app's, or garbage) as an appearance this version knows. */
export function normalizeAppearance(stored: unknown): Appearance {
  const value =
    typeof stored === 'object' && stored !== null
      ? (stored as Record<string, unknown>)
      : {};
  return {
    palette: isPalette(value.palette)
      ? value.palette
      : DEFAULT_APPEARANCE.palette,
    accent: isAccent(value.accent) ? value.accent : DEFAULT_APPEARANCE.accent,
    grain: value.grain === true,
    reduceMotion: value.reduceMotion === true,
  };
}

/** The appearance part of a stored localStorage string. */
export function parseAppearance(stored: string | null): Appearance {
  if (!stored) return DEFAULT_APPEARANCE;
  try {
    return normalizeAppearance(JSON.parse(stored));
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** The one scheme a palette is made for, or undefined when it comes in both. */
export function fixedScheme(palette: Palette): Scheme | undefined {
  const schemes = Object.keys(PALETTE_BACKGROUNDS[palette]) as Scheme[];
  return schemes.length === 1 ? schemes[0] : undefined;
}

/** The scheme on screen: the palette's own if it has only one, else the visitor's light/dark choice. */
export function schemeFor(palette: Palette, chosen: Scheme): Scheme {
  return fixedScheme(palette) ?? chosen;
}

/** The page background the browser chrome should take for a palette in a scheme. */
export function backgroundFor(palette: Palette, scheme: Scheme): string {
  const backgrounds = PALETTE_BACKGROUNDS[palette];
  return backgrounds[schemeFor(palette, scheme)] ?? backgrounds.light!;
}

/** The attributes <html> carries for an appearance; `undefined` removes one. */
export function appearanceAttributes(
  appearance: Appearance,
): Record<string, string | undefined> {
  return {
    'data-palette': appearance.palette,
    'data-accent': appearance.accent,
    'data-grain': appearance.grain ? '' : undefined,
    'data-motion': appearance.reduceMotion ? 'reduce' : undefined,
  };
}

/**
 * The blocking script in the page head: it sets data-theme, data-palette, data-accent, data-grain and data-motion
 * before the first paint, from what localStorage holds, so a stored look never flashes the default first.
 * Built from the constants above so the script and the app cannot disagree on a name.
 */
export function appearanceInitScript(): string {
  const fixed = Object.fromEntries(
    PALETTES.flatMap((palette) => {
      const scheme = fixedScheme(palette);
      return scheme ? [[palette, scheme]] : [];
    }),
  );
  return [
    '(function(){try{',
    'var d=document.documentElement,a={};',
    `try{a=JSON.parse(localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_KEY)})||'{}')||{};}catch(e){}`,
    `var P=${JSON.stringify(PALETTES)},A=${JSON.stringify(ACCENTS)},F=${JSON.stringify(fixed)};`,
    `var p=P.indexOf(a.palette)>=0?a.palette:${JSON.stringify(DEFAULT_APPEARANCE.palette)};`,
    `var s=localStorage.getItem('theme');`,
    `var m=s==='light'||s==='dark'?s:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');`,
    `d.setAttribute('data-theme',F[p]||m);`,
    `d.setAttribute('data-palette',p);`,
    `d.setAttribute('data-accent',A.indexOf(a.accent)>=0?a.accent:${JSON.stringify(DEFAULT_APPEARANCE.accent)});`,
    `if(a.grain===true)d.setAttribute('data-grain','');`,
    `if(a.reduceMotion===true)d.setAttribute('data-motion','reduce');`,
    `try{if(sessionStorage.getItem(${JSON.stringify(INTRO_STORAGE_KEY)}))d.setAttribute('data-intro','played');}catch(e){}`,
    // A theme made on the device has no stylesheet: its custom properties (themeCss.ts themeProperties) ride along in
    // the copy and go straight onto <html>, checked the way applyProperties checks them.
    `var q=a.properties;if(q&&typeof q==='object'){for(var k in q){var v=String(q[k]);`,
    `if(/^--[a-z][a-z0-9-]*$/.test(k)&&!/[;{}<>\\\\]|\\/\\*|\\*\\//.test(v))d.style.setProperty(k,v);}}`,
    '}catch(e){}})();',
  ].join('');
}

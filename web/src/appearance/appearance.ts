import { fontFaceCss } from './skinCss';
import {
  ACCENT_DEFINITIONS,
  THEMES,
  type Accent,
  type Palette,
  type Scheme,
  type ThemeDefinition,
} from './themes';
import {
  isSkinChoice,
  NO_SKIN,
  SKIN_IDS,
  WORLD_SKINS,
  worldSkin,
  type SkinChoice,
} from './worldSkins';

/**
 * The look: a palette (the neutrals and how surfaces are lit), an accent colour, a grain texture, a motion level and a
 * world skin. Every one of them ends up as an attribute on <html> that globals.css keys its tokens on:
 * `data-palette`, `data-accent`, `data-grain`, `data-motion`, `data-skin`, next to the light/dark `data-theme`
 * (useTheme.ts). A skin, while on, outranks palette and accent (worldSkins.ts).
 *
 * The settings store (IndexedDB) is the record; IndexedDB is asynchronous, so a copy of these four lives in
 * localStorage too, where the blocking script in the page head reads it before the first paint.
 */

export type { Accent, Palette, Scheme } from './themes';
export type { SkinChoice } from './worldSkins';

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
  /** A whole table world's look (worldSkins.ts), or none: the app's own. */
  readonly skin: SkinChoice;
  /**
   * The skin turned all the way up: heavier artwork, framed cards, bigger titles, scenery and a vignette behind the
   * page, stronger effects on a roll and a pick (themes/world.css `[data-extreme]`). Only while a skin is on.
   */
  readonly extreme: boolean;
}

export const DEFAULT_APPEARANCE: Appearance = {
  palette: 'graphite',
  accent: 'indigo',
  grain: false,
  reduceMotion: false,
  skin: NO_SKIN,
  extreme: false,
};

/**
 * The id of the <style> that holds the active skin's @font-face rules (and, for a skin made on the device, its tokens),
 * put in the head only while a skin is on.
 */
export const SKIN_FONTS_ID = 'skin-fonts';

/**
 * Where a skin made on the device waits for the head script: its id, firing effect and the CSS that #skin-fonts holds
 * while it is on (customSkin.ts skinPageCss). The skin itself lives in IndexedDB, which the head script cannot reach
 * before the first paint; the app keeps this copy in step while the skin is on, and removes it when it goes.
 */
export const CUSTOM_SKIN_STORAGE_KEY = 'appearance-skin';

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
    skin: isSkinChoice(value.skin) ? value.skin : NO_SKIN,
    extreme: value.extreme === true,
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

/**
 * The scheme a whole look is fixed to: none while a skin is on (every skin comes in both, a skin of one's own too, even
 * before the app has loaded it), else its palette's.
 */
export function lookFixedScheme(appearance: Appearance): Scheme | undefined {
  return appearance.skin === NO_SKIN
    ? fixedScheme(appearance.palette)
    : undefined;
}

/** The scheme on screen for a whole look: the visitor's choice, unless the palette (with no skin on) fixes it. */
export function lookScheme(appearance: Appearance, chosen: Scheme): Scheme {
  return lookFixedScheme(appearance) ?? chosen;
}

/** The page background of a whole look in the scheme chosen, for the browser chrome: the skin's, else the palette's. */
export function lookBackground(appearance: Appearance, chosen: Scheme): string {
  const skin = worldSkin(appearance.skin);
  return skin
    ? skin.schemes[chosen].background
    : backgroundFor(appearance.palette, chosen);
}

/**
 * The attributes <html> carries for an appearance; `undefined` removes one. A skin names itself and its firing effect
 * for the start player picker (effects/registry.ts reads `data-pick-effect` first).
 */
export function appearanceAttributes(
  appearance: Appearance,
): Record<string, string | undefined> {
  const skin = worldSkin(appearance.skin);
  return {
    'data-palette': appearance.palette,
    'data-accent': appearance.accent,
    'data-grain': appearance.grain ? '' : undefined,
    'data-motion': appearance.reduceMotion ? 'reduce' : undefined,
    'data-skin': skin?.id,
    'data-pick-effect': skin?.effect,
    'data-extreme': skin && appearance.extreme ? '' : undefined,
  };
}

/** How much bigger a pick's burst goes off with a skin turned all the way up. */
export const EXTREME_BURST = 1.75;

/** A start player pick's burst power for an appearance: {@link EXTREME_BURST} times as big with a skin turned up. */
export function burstPower(appearance: Appearance, power: number): number {
  return appearance.extreme && worldSkin(appearance.skin)
    ? power * EXTREME_BURST
    : power;
}

/**
 * The blocking script in the page head: it sets data-theme, data-palette, data-accent, data-grain, data-motion and,
 * with a skin on, data-skin, data-pick-effect, data-extreme when it is turned all the way up, and the skin's @font-face
 * rules (the files under `basePath`) before the first paint, from what localStorage holds, so a stored look never
 * flashes the default first.
 * Built from the constants above so the script and the app cannot disagree on a name.
 */
export function appearanceInitScript(basePath = ''): string {
  const fixed = Object.fromEntries(
    PALETTES.flatMap((palette) => {
      const scheme = fixedScheme(palette);
      return scheme ? [[palette, scheme]] : [];
    }),
  );
  const skins = Object.fromEntries(
    WORLD_SKINS.map((skin) => [
      skin.id,
      [skin.effect, fontFaceCss(skin, basePath)],
    ]),
  );
  return [
    '(function(){try{',
    'var d=document.documentElement,a={};',
    `try{a=JSON.parse(localStorage.getItem(${JSON.stringify(APPEARANCE_STORAGE_KEY)})||'{}')||{};}catch(e){}`,
    `var P=${JSON.stringify(PALETTES)},A=${JSON.stringify(ACCENTS)},F=${JSON.stringify(fixed)};`,
    `var K=${JSON.stringify(SKIN_IDS)},S=${JSON.stringify(skins)};`,
    `var p=P.indexOf(a.palette)>=0?a.palette:${JSON.stringify(DEFAULT_APPEARANCE.palette)};`,
    `var k=K.indexOf(a.skin)>=0?a.skin:'';`,
    // A skin made on the device: the copy the app keeps of its CSS, if it is the one chosen.
    `var c={};try{c=JSON.parse(localStorage.getItem(${JSON.stringify(CUSTOM_SKIN_STORAGE_KEY)})||'{}')||{};}catch(e){}`,
    `if(!k&&c.id===a.skin&&/^my-[a-z0-9]{1,24}$/.test(c.id)&&typeof c.css==='string'){k=c.id;S[k]=[String(c.effect),c.css];}`,
    `var s=localStorage.getItem('theme');`,
    `var m=s==='light'||s==='dark'?s:(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');`,
    // A skin comes in both schemes, so with one on the palette's fixed scheme does not apply.
    `d.setAttribute('data-theme',(!k&&F[p])||m);`,
    `d.setAttribute('data-palette',p);`,
    `d.setAttribute('data-accent',A.indexOf(a.accent)>=0?a.accent:${JSON.stringify(DEFAULT_APPEARANCE.accent)});`,
    `if(a.grain===true)d.setAttribute('data-grain','');`,
    `if(a.reduceMotion===true)d.setAttribute('data-motion','reduce');`,
    `if(k){d.setAttribute('data-skin',k);d.setAttribute('data-pick-effect',S[k][0]);`,
    `if(a.extreme===true)d.setAttribute('data-extreme','');`,
    `var f=document.createElement('style');f.id=${JSON.stringify(SKIN_FONTS_ID)};f.textContent=S[k][1];document.head.appendChild(f);}`,
    `try{if(sessionStorage.getItem(${JSON.stringify(INTRO_STORAGE_KEY)}))d.setAttribute('data-intro','played');}catch(e){}`,
    // A theme made on the device has no stylesheet: its custom properties (themeCss.ts themeProperties) ride along in
    // the copy and go straight onto <html>, checked the way applyProperties checks them.
    `var q=a.properties;if(q&&typeof q==='object'){for(var k in q){var v=String(q[k]);`,
    `if(/^--[a-z][a-z0-9-]*$/.test(k)&&!/[;{}<>\\\\]|\\/\\*|\\*\\//.test(v))d.style.setProperty(k,v);}}`,
    '}catch(e){}})();',
  ].join('');
}

/**
 * World skins: the whole mood of a table world in one plain, serialisable record. A skin picks its colours (an accent
 * and the surfaces, per scheme), its type, the artwork drawn on the page (a repeating pattern, a corner ornament on
 * every card, a flourish under the page title), the light and motion behind the page, and entries in the other
 * registries: the 3D dice material and table (roll3d/skins.ts), the sound pack (feedback/packs.ts) and the start player
 * picker's firing effect (effects/registry.ts).
 *
 * Nothing here is CSS yet: skinCss.ts turns a skin into tokens, a stylesheet and its @font-face rules, and checks one,
 * so a skin made on the device (a copy of one below, changed, stored as JSON) goes through exactly the same steps.
 * Artwork is SVG markup drawn in `currentColor`, which becomes the scheme's `ornament` colour.
 */

import type { EffectId } from '@/effects/registry';
import type { SoundPackId } from '@/feedback/packs';
import type { Settings } from '@/storage/schema';

import type { Scheme } from './themes';

/** A skin's colours in one scheme: the surfaces and type, the accent, and the colours of its artwork and light. */
export interface SkinColours {
  readonly background: string;
  readonly foreground: string;
  readonly card: string;
  readonly muted: string;
  readonly 'muted-foreground': string;
  readonly border: string;
  readonly 'control-border': string;
  readonly danger: string;
  readonly accent: string;
  readonly 'accent-hover': string;
  readonly 'accent-foreground': string;
  readonly 'chart-bar': string;
  /** What the pattern and the ornaments are drawn in. */
  readonly ornament: string;
  /** The light behind the page: a forge, the moon, embers, the deep. */
  readonly glow: string;
}

/** A self-hosted font file (public/skins/fonts/, OFL, latin subset), loaded only while its skin is on. */
export interface SkinFont {
  /** The CSS family name the file is declared under. */
  readonly family: string;
  /** The file's name in public/skins/fonts/. */
  readonly file: string;
  readonly weight: number;
  readonly style: 'normal' | 'italic';
  /** Families to show until the file has arrived, or if it never does. */
  readonly fallback: string;
  /** Whether to ask for the file's lining figures, where its own are old style: a 1 that reads as an I has no place on a die. */
  readonly lining?: boolean; /**
   * How much larger to draw the face than its nominal size, in per cent (`size-adjust`): a face with small lower case
   * (Cormorant, Grenze) would otherwise set a card's title smaller than the text beside it.
   */
  readonly size?: number;
}

/** A piece of artwork: SVG markup in a `width` × `height` box, drawn in `currentColor` at `opacity`. */
export interface SkinArt {
  readonly width: number;
  readonly height: number;
  readonly markup: string;
  readonly opacity: number;
}

/** The moving layers behind the page (Ambient.tsx); every one stands still under reduced motion. */
export const SKIN_MOTIONS = [
  'forge',
  'moon',
  'embers',
  'abyss',
  'dust',
  'tide',
  'heat',
  'rain',
  'stars',
] as const;
export type SkinMotion = (typeof SKIN_MOTIONS)[number];

export interface WorldSkin {
  /** The value of `data-skin`; the i18n key `skins.<id>` names the built-ins. */
  readonly id: string;
  /** A skin made on the device carries the name it was given (customSkin.ts); the built-ins are named by i18n. */
  readonly name?: string;
  readonly schemes: Readonly<Record<Scheme, SkinColours>>;
  readonly font: {
    /** Headings and the wordmark. */
    readonly display: SkinFont;
    /** Big figures. */
    readonly numeral: SkinFont;
    /** Headings set in capitals, as on a wanted poster, or as written. */
    readonly case: 'none' | 'uppercase';
    /** Headings' letter spacing, a CSS length. */
    readonly tracking: string;
  };
  /** The cards' corner radius, a CSS length. */
  readonly radius: string;
  /** The light painted behind the page, any CSS image; `var(--skin-glow)` is the scheme's glow colour. */
  readonly ambient: string;
  /** Repeats over the page background. */
  readonly pattern: SkinArt;
  /** In the top left corner of every card, and turned round in the bottom right. */
  readonly ornament: SkinArt;
  /** Under each page's title. */
  readonly divider: SkinArt;
  /**
   * A silhouette along the foot of the page when the skin is turned all the way up (appearance.ts `extreme`): the
   * dwarves' halls, the elves' forest, a dragon asleep, a drowned city, mesas.
   */
  readonly scenery?: SkinArt;
  readonly motion?: SkinMotion;
  /** The 3D dice: a material and a table from the roll3d registry. */
  readonly dice: { readonly material: string; readonly table: string };
  readonly sound: SoundPackId;
  readonly effect: EffectId;
}

/** The bundled fonts, by id: the only type a skin, built in or made on the device, is set in. */
export const FONT_FILES = {
  cinzel: {
    family: 'Cinzel',
    file: 'cinzel-latin-700-normal.woff2',
    weight: 700,
    style: 'normal',
    fallback: "'Trajan Pro', Georgia, serif",
  },
  cormorant: {
    family: 'Cormorant Garamond',
    file: 'cormorant-garamond-latin-600-normal.woff2',
    weight: 600,
    style: 'normal',
    fallback: "Garamond, 'Palatino Linotype', Georgia, serif",
    lining: true,
    size: 112,
  },
  grenze: {
    family: 'Grenze Gotisch',
    file: 'grenze-gotisch-latin-600-normal.woff2',
    weight: 600,
    style: 'normal',
    fallback: "'Old English Text MT', Georgia, serif",
    size: 110,
  },
  fell: {
    family: 'IM Fell English',
    file: 'im-fell-english-latin-400-normal.woff2',
    weight: 400,
    style: 'normal',
    fallback: "'Iowan Old Style', 'Palatino Linotype', Georgia, serif",
    size: 106,
  },
  rye: {
    family: 'Rye',
    file: 'rye-latin-400-normal.woff2',
    weight: 400,
    style: 'normal',
    fallback: "Rockwell, 'Courier New', Georgia, serif",
  },
  marcellus: {
    family: 'Marcellus',
    file: 'marcellus-latin-400-normal.woff2',
    weight: 400,
    style: 'normal',
    fallback: "Optima, Candara, 'Palatino Linotype', Georgia, serif",
  },
  messiri: {
    family: 'El Messiri',
    file: 'el-messiri-latin-600-normal.woff2',
    weight: 600,
    style: 'normal',
    fallback: "Optima, Candara, 'Palatino Linotype', Georgia, serif",
  },
  oxanium: {
    family: 'Oxanium',
    file: 'oxanium-latin-600-normal.woff2',
    weight: 600,
    style: 'normal',
    fallback: "Eurostile, 'Bank Gothic', 'Arial Narrow', sans-serif",
  },
  metamorphous: {
    family: 'Metamorphous',
    file: 'metamorphous-latin-400-normal.woff2',
    weight: 400,
    style: 'normal',
    fallback: "'Palatino Linotype', 'Book Antiqua', Georgia, serif",
  },
} as const satisfies Record<string, SkinFont>;

export type FontId = keyof typeof FONT_FILES;

/** Dwarf: anthracite stone and carved runes, lit orange from below by the forge. */
const DWARF = {
  id: 'dwarf',
  schemes: {
    light: {
      background: '#e4e5e7',
      foreground: '#1b1d20',
      card: '#f3f4f5',
      muted: '#d9dbde',
      'muted-foreground': '#474b51',
      border: '#c7cacf',
      'control-border': '#767b83',
      danger: '#a81a1a',
      accent: '#983c00',
      'accent-hover': '#843400',
      'accent-foreground': '#ffffff',
      'chart-bar': '#868b93',
      ornament: '#c25a12',
      glow: '#ff8a3d',
    },
    dark: {
      background: '#131416',
      foreground: '#ececee',
      card: '#1c1e21',
      muted: '#26292d',
      'muted-foreground': '#a7abb2',
      border: '#34373c',
      'control-border': '#747982',
      danger: '#f87171',
      accent: '#ff8a33',
      'accent-hover': '#ffa766',
      'accent-foreground': '#1a0d03',
      'chart-bar': '#7d828a',
      ornament: '#e0742a',
      glow: '#ff7a1a',
    },
  },
  font: {
    display: FONT_FILES.cinzel,
    numeral: FONT_FILES.cinzel,
    case: 'none',
    tracking: '0.02em',
  },
  radius: '0.375rem',
  ambient:
    'radial-gradient(120% 55% at 50% 118%, color-mix(in oklab, var(--skin-glow) 30%, transparent), transparent 70%), radial-gradient(90% 50% at 50% -20%, color-mix(in oklab, var(--accent) 8%, transparent), transparent 70%)',
  pattern: {
    width: 96,
    height: 96,
    opacity: 0.11,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.2' stroke-linecap='square'><path d='M0 .6H96M0 48.6H96M.6 0V48M48.6 48.6V96'/><path d='M22 12v22M22 16l8-4M22 23l8-4M70 60v22M70 60l7 5-7 5 8 12M64 10l7 7-7 7-7-7zM57 24l-5 6M71 24l5 6M16 84V62l10 6v16'/></g>",
  },
  ornament: {
    width: 44,
    height: 44,
    opacity: 0.75,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.5'><path d='M3 41V3h38M9 35V9h26M3 3l6 6M3 22h6M22 3v6'/></g><path fill='currentColor' d='M17 13l4 4-4 4-4-4z'/>",
  },
  divider: {
    width: 168,
    height: 14,
    opacity: 0.75,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.5'><path d='M0 7H70M98 7H168M84 1l7 6-7 6-7-6zM62 3l-4 4 4 4M106 3l4 4-4 4'/></g><path fill='currentColor' d='M84 4l3 3-3 3-3-3z'/>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<path fill='currentColor' fill-rule='evenodd' d='M0 120V96l30-18 22 12 40-40 28 24 26-14 34 24 34-20 26-24 26 24 34 18 30-24 26 14 36-28 32 34 28-12 28 20v34zM222 119V94a18 18 0 0 1 36 0v25zM208 96V82l5 3v11zM267 96V82l5 3v11z'/>",
  },
  motion: 'forge',
  dice: { material: 'runestone', table: 'slate' },
  sound: 'stone',
  effect: 'forge',
} as const satisfies WorldSkin;

/** Elven: leaf filigree and moonlight on night-green, silver on pale in the day. */
const ELVEN = {
  id: 'elven',
  schemes: {
    light: {
      background: '#f1f5ef',
      foreground: '#16231e',
      card: '#fbfcf9',
      muted: '#e6ede5',
      'muted-foreground': '#475a51',
      border: '#d6e1d5',
      'control-border': '#6d8378',
      danger: '#b91c1c',
      accent: '#2f6b4f',
      'accent-hover': '#245540',
      'accent-foreground': '#ffffff',
      'chart-bar': '#83958c',
      ornament: '#5f8f78',
      glow: '#b9d4f5',
    },
    dark: {
      background: '#0b1412',
      foreground: '#e8f0ea',
      card: '#111d1a',
      muted: '#182824',
      'muted-foreground': '#a3b8b0',
      border: '#22342f',
      'control-border': '#5f7d74',
      danger: '#ff8f8f',
      accent: '#9fd8c0',
      'accent-hover': '#c0e8d6',
      'accent-foreground': '#06140f',
      'chart-bar': '#6f8a82',
      ornament: '#8fc4b0',
      glow: '#cfe3ff',
    },
  },
  font: {
    display: FONT_FILES.cormorant,
    numeral: FONT_FILES.cormorant,
    case: 'none',
    tracking: '0.01em',
  },
  radius: '1.25rem',
  ambient:
    'radial-gradient(38% 26% at 88% 4%, color-mix(in oklab, var(--skin-glow) 34%, transparent), transparent 70%), radial-gradient(90% 60% at 10% -10%, color-mix(in oklab, var(--accent) 10%, transparent), transparent 70%)',
  pattern: {
    width: 120,
    height: 120,
    opacity: 0.14,
    markup:
      "<path fill='none' stroke='currentColor' stroke-width='1' stroke-linecap='round' d='M-4 92C20 70 34 96 58 74S92 40 124 52M58 74c4 10 14 16 26 14'/><g fill='currentColor'><path d='M22 80c-2-10 4-16 12-18-1 9-5 15-12 18zM44 82c8-4 14-2 18 4-8 3-14 1-18-4zM80 50c0-9 6-14 14-14-1 8-6 13-14 14zM100 48c7-6 13-6 18-2-6 5-12 6-18 2zM84 88c4-5 9-6 13-4-3 5-8 6-13 4z'/><path d='M96 18L96.7 21.3L100 22L96.7 22.7L96 26L95.3 22.7L92 22L95.3 21.3zM30 101L30.6 103.4L33 104L30.6 104.6L30 107L29.4 104.6L27 104L29.4 103.4zM70 55.5L70.4 57.6L72.5 58L70.4 58.4L70 60.5L69.6 58.4L67.5 58L69.6 57.6z'/></g>",
  },
  ornament: {
    width: 48,
    height: 48,
    opacity: 0.75,
    markup:
      "<path fill='none' stroke='currentColor' stroke-width='1.3' stroke-linecap='round' d='M3 45C3 22 14 8 34 4M3 45C10 30 22 24 30 26c6 2 5 9 0 9-4 0-4-5-1-5'/><path fill='currentColor' d='M34 4c3-3 9-3 12-1-3 3-8 4-12 1zM12 20c-1-5 2-9 6-10 0 5-2 8-6 10zM21 9c1-4 5-6 8-5-1 4-4 6-8 5z'/>",
  },
  divider: {
    width: 168,
    height: 16,
    opacity: 0.8,
    markup:
      "<path fill='none' stroke='currentColor' stroke-width='1.2' stroke-linecap='round' d='M2 8C20 2 34 14 52 8S70 4 74 8M166 8C148 2 134 14 116 8S98 4 94 8'/><path fill='currentColor' d='M84 1a7 7 0 1 0 6 11 6 6 0 1 1-6-11zM30 6c2-4 6-5 9-4-2 4-6 5-9 4zM138 6c-2-4-6-5-9-4 2 4 6 5 9 4z'/>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<g fill='currentColor'><path d='M0 120v-8q60-10 120-2t120 0 120-2 120 2v10zM44 114V58h4v56zM112 114V44h5v70zM196 114V70h3v44zM300 114V40h5v74zM372 114V62h4v52zM436 114V50h4v64z'/><ellipse cx='46' cy='56' rx='13' ry='30'/><ellipse cx='114.5' cy='40' rx='16' ry='34'/><ellipse cx='197.5' cy='66' rx='10' ry='22'/><ellipse cx='302.5' cy='36' rx='17' ry='32'/><ellipse cx='374' cy='58' rx='12' ry='26'/><ellipse cx='438' cy='46' rx='14' ry='32'/></g>",
  },
  motion: 'moon',
  dice: { material: 'moonstone', table: 'mat' },
  sound: 'glass',
  effect: 'leaves',
} as const satisfies WorldSkin;

/** Dragon: scales and embers, crimson and gold on soot, ash and bone by day. */
const DRAGON = {
  id: 'dragon',
  schemes: {
    light: {
      background: '#f3ebe4',
      foreground: '#221110',
      card: '#fbf6f2',
      muted: '#ebdfd6',
      'muted-foreground': '#62453d',
      border: '#dccbc0',
      'control-border': '#94776c',
      danger: '#9d174d',
      accent: '#a4201c',
      'accent-hover': '#861915',
      'accent-foreground': '#ffffff',
      'chart-bar': '#97786d',
      ornament: '#a8452c',
      glow: '#ff6a2a',
    },
    dark: {
      background: '#120808',
      foreground: '#f5e6dc',
      card: '#1d0e0d',
      muted: '#2a1513',
      'muted-foreground': '#c4a596',
      border: '#3a1d1a',
      'control-border': '#9a6a5e',
      danger: '#ff7b72',
      accent: '#ff6f5e',
      'accent-hover': '#ff9385',
      'accent-foreground': '#1a0505',
      'chart-bar': '#8c6a60',
      ornament: '#b8432c',
      glow: '#ff4d1a',
    },
  },
  font: {
    display: FONT_FILES.grenze,
    numeral: FONT_FILES.grenze,
    case: 'none',
    tracking: '0.01em',
  },
  radius: '0.625rem',
  ambient:
    'radial-gradient(110% 50% at 50% 115%, color-mix(in oklab, var(--skin-glow) 30%, transparent), transparent 70%), radial-gradient(70% 40% at 100% 0%, color-mix(in oklab, var(--skin-glow) 12%, transparent), transparent 70%)',
  pattern: {
    width: 28,
    height: 28,
    opacity: 0.14,
    markup:
      "<path fill='none' stroke='currentColor' stroke-width='1.1' d='M0 0a14 14 0 0 0 28 0M-14 14a14 14 0 0 0 28 0M14 14a14 14 0 0 0 28 0M0 28a14 14 0 0 0 28 0'/>",
  },
  ornament: {
    width: 48,
    height: 48,
    opacity: 0.75,
    markup:
      "<path fill='currentColor' d='M2 2c16 2 30 10 40 26C30 19 18 14 4 13zM2 2c2 16 10 30 26 40C19 30 14 18 13 4zM2 2l20 20-4 1z'/>",
  },
  divider: {
    width: 168,
    height: 16,
    opacity: 0.8,
    markup:
      "<path fill='none' stroke='currentColor' stroke-width='1.4' d='M0 13H168'/><path fill='currentColor' d='M58 13l6-7 2 7zM70 13l7-11 3 11zM84 13l7-12 3 12zM98 13l7-11 3 11zM112 13l6-7 2 7z'/>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<path fill='currentColor' d='M0 120v-14c50-12 92-4 132-10s74-30 124-18 86 26 122 14 70-20 102-8v36zM52 104l9-20 7 18zM92 100l11-24 7 22zM136 94l12-26 7 24zM176 82l13-28 8 26zM222 76l13-26 7 25zM268 82l12-24 7 22zM316 94l10-20 6 18zM362 96l9-18 6 16zM404 88l8-16 5 14zM330 90l42-72 8 34 26-24 4 34 30-14-8 40z'/>",
  },
  motion: 'embers',
  dice: { material: 'dragonscale', table: 'slate' },
  sound: 'bone',
  effect: 'dragonfire',
} as const satisfies WorldSkin;

/** Cosmic horror: deep-sea greens, tentacles curling in from the corners, and something that will not keep still. */
const COSMIC_HORROR = {
  id: 'cosmic-horror',
  schemes: {
    light: {
      background: '#e9f1ee',
      foreground: '#0b1f1c',
      card: '#f6faf8',
      muted: '#dde9e5',
      'muted-foreground': '#3c5852',
      border: '#cbdcd6',
      'control-border': '#627f78',
      danger: '#a51818',
      accent: '#0f5e57',
      'accent-hover': '#0b4a44',
      'accent-foreground': '#ffffff',
      'chart-bar': '#7c948e',
      ornament: '#2f7a6b',
      glow: '#2fae8e',
    },
    dark: {
      background: '#04100f',
      foreground: '#d9efe8',
      card: '#081a18',
      muted: '#0e2522',
      'muted-foreground': '#8fb3a9',
      border: '#143430',
      'control-border': '#4f7d73',
      danger: '#f87171',
      accent: '#4fe3b8',
      'accent-hover': '#86f0cf',
      'accent-foreground': '#02130d',
      'chart-bar': '#5c8a80',
      ornament: '#2f8f7a',
      glow: '#1fbf8f',
    },
  },
  font: {
    display: FONT_FILES.fell,
    // Fell has only old-style figures, its 1 a small capital I: a roll's numbers are set in Cormorant's lining ones.
    numeral: FONT_FILES.cormorant,
    case: 'none',
    tracking: '0',
  },
  radius: '1rem',
  ambient:
    'radial-gradient(90% 60% at 50% 120%, color-mix(in oklab, var(--skin-glow) 26%, transparent), transparent 70%), linear-gradient(to bottom, transparent 40%, color-mix(in oklab, var(--skin-glow) 8%, transparent))',
  pattern: {
    width: 140,
    height: 140,
    opacity: 0.18,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1'><path d='M20 40c10-8 22-8 32 0-10 8-22 8-32 0zM90 100c6 10 18 10 22 0s-4-18-12-12M10 122c8-6 16 6 24 0s16 6 24 0M78 52c4 12-2 22-12 24'/><circle cx='36' cy='40' r='3.5'/><circle cx='110' cy='30' r='2'/><circle cx='118' cy='20' r='1.2'/><circle cx='103' cy='17' r='1.5'/><circle cx='60' cy='104' r='1.4'/></g>",
  },
  ornament: {
    width: 52,
    height: 52,
    opacity: 0.75,
    markup:
      "<g fill='none' stroke='currentColor' stroke-linecap='round'><path stroke-width='5' d='M0 8C12 8 22 12 28 20'/><path stroke-width='3.2' d='M28 20C34 28 34 38 28 42'/><path stroke-width='2' d='M28 42C22 46 17 41 20 37c2-3 6-1 5 2'/></g><g fill='currentColor'><circle cx='10' cy='14' r='1.4'/><circle cx='18' cy='16.5' r='1.3'/><circle cx='24' cy='22' r='1.2'/><circle cx='26.5' cy='29' r='1'/><circle cx='26' cy='35.5' r='.8'/></g>",
  },
  divider: {
    width: 168,
    height: 18,
    opacity: 0.8,
    markup:
      "<g fill='none' stroke='currentColor' stroke-linecap='round'><path stroke-width='1.6' d='M2 9c10-6 18 6 28 0s18 6 28 0 14 4 16 0M166 9c-10-6-18 6-28 0s-18 6-28 0-14 4-16 0'/><path stroke-width='1.4' d='M74 9c6-7 14-7 20 0-6 7-14 7-20 0z'/></g><circle fill='currentColor' cx='84' cy='9' r='2.6'/>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<path fill='currentColor' d='M0 120v-16q20-8 40 0t40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0 40 0v16zM286 108l14-72 18 4-10 68zM322 108l26-58 14 8-22 50zM366 108l4-40 12 2-2 38zM246 108l-10-46 12-2 12 48zM88 110c-6-30 10-52 2-74-4-12 6-20 14-14 6 5 2 12-3 10 6 10-4 28 2 46 3 12 0 22-4 32z'/>",
  },
  motion: 'abyss',
  dice: { material: 'abyssal', table: 'none' },
  sound: 'abyss',
  effect: 'rift',
} as const satisfies WorldSkin;

/** Western: dusty sand, saloon planks and stitched leather, headings set like a wanted poster. */
const WESTERN = {
  id: 'western',
  schemes: {
    light: {
      background: '#ece5d6',
      foreground: '#2b241a',
      card: '#f7f3ea',
      muted: '#e2d9c6',
      'muted-foreground': '#5a5040',
      border: '#d6cbb5',
      'control-border': '#7b6e58',
      danger: '#9c1e18',
      accent: '#6b5a45',
      'accent-hover': '#574937',
      'accent-foreground': '#ffffff',
      'chart-bar': '#8c7f68',
      ornament: '#8f7c5e',
      glow: '#e8c98f',
    },
    dark: {
      background: '#17140f',
      foreground: '#eee6d6',
      card: '#211d17',
      muted: '#2c271f',
      'muted-foreground': '#b9ad99',
      border: '#3b342a',
      'control-border': '#857a66',
      danger: '#ff8a7a',
      accent: '#cdb592',
      'accent-hover': '#ddc8a9',
      'accent-foreground': '#1c160c',
      'chart-bar': '#8c8170',
      ornament: '#a8977a',
      glow: '#e8b46a',
    },
  },
  font: {
    display: FONT_FILES.rye,
    numeral: FONT_FILES.rye,
    case: 'uppercase',
    tracking: '0.04em',
  },
  radius: '0.25rem',
  ambient:
    'radial-gradient(130% 70% at 50% -25%, color-mix(in oklab, var(--skin-glow) 26%, transparent), transparent 70%), radial-gradient(140% 100% at 50% 50%, transparent 60%, color-mix(in oklab, var(--foreground) 10%, transparent))',
  pattern: {
    width: 160,
    height: 48,
    opacity: 0.12,
    markup:
      "<g fill='none' stroke='currentColor'><path stroke-width='1.4' d='M0 .7H160M0 24.7H160M54 1v23M132 25v23'/><path stroke-width='.8' d='M0 8c30-3 60 3 90 0s50 2 70 0M0 15c20 2 50-3 80 0s60 3 80-1M0 33c40-3 70 3 100 0s45 2 60 0M0 41c30 2 60-2 90 0s50-3 70 1'/><ellipse stroke-width='.8' cx='100' cy='12' rx='5' ry='2.2'/></g><g fill='currentColor'><circle cx='50' cy='5' r='1.1'/><circle cx='58' cy='5' r='1.1'/><circle cx='128' cy='29' r='1.1'/><circle cx='136' cy='29' r='1.1'/></g>",
  },
  ornament: {
    width: 46,
    height: 46,
    opacity: 0.75,
    markup:
      "<path fill='none' stroke='currentColor' stroke-width='1.4' stroke-linecap='round' stroke-dasharray='4 3' d='M5 44V5h39'/><path fill='currentColor' d='M17 10L18.7 14.7L23.7 14.8L19.8 17.9L21.1 22.7L17 19.9L12.9 22.7L14.2 17.9L10.3 14.8L15.3 14.7z'/>",
  },
  divider: {
    width: 168,
    height: 16,
    opacity: 0.8,
    markup:
      "<path fill='none' stroke='currentColor' stroke-width='1.2' d='M0 4.5H72M96 4.5H168M0 11.5H72M96 11.5H168'/><path fill='currentColor' d='M84 1L85.7 5.7L90.7 5.8L86.8 8.9L88.1 13.7L84 10.9L79.9 13.7L81.2 8.9L77.3 5.8L82.3 5.7z'/>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<circle fill='currentColor' fill-opacity='0.45' cx='232' cy='76' r='26'/><path fill='currentColor' d='M0 120V98h30l8-30h64l10 30h46l6-14h52l6 14h258v22zM330 98V44a7 7 0 0 1 14 0v54zM330 76h-10a6 6 0 0 1-6-6V56a4 4 0 0 1 8 0v12h8zM344 70h8V54a4 4 0 0 1 8 0v14a6 6 0 0 1-6 6h-10zM420 98V66a5 5 0 0 1 10 0v32zM420 84h-6a4 4 0 0 1-4-4v-8a3 3 0 0 1 6 0v6h4z'/>",
  },
  motion: 'dust',
  dice: { material: 'oak', table: 'wood' },
  sound: 'wood',
  effect: 'gunsmoke',
} as const satisfies WorldSkin;

/** Ocean: the deep sea over a drowned city, waves and pearls in blue, light falling through the water from above. */
const OCEAN = {
  id: 'ocean',
  schemes: {
    light: {
      background: '#e9f0f7',
      foreground: '#0b1a2e',
      card: '#f6f9fc',
      muted: '#dde7f1',
      'muted-foreground': '#3d5470',
      border: '#c9d7e6',
      'control-border': '#6a819c',
      danger: '#a8172a',
      accent: '#1d4f91',
      'accent-hover': '#173f75',
      'accent-foreground': '#ffffff',
      'chart-bar': '#7d92ab',
      ornament: '#4a78ad',
      glow: '#7cc4ff',
    },
    dark: {
      background: '#06101f',
      foreground: '#dce9f7',
      card: '#0b1a2f',
      muted: '#11233d',
      'muted-foreground': '#93abc8',
      border: '#1a3150',
      'control-border': '#5577a0',
      danger: '#ff8a8a',
      accent: '#7fb2ff',
      'accent-hover': '#a6caff',
      'accent-foreground': '#04101f',
      'chart-bar': '#5d7896',
      ornament: '#3f78c0',
      glow: '#3d8bff',
    },
  },
  font: {
    display: FONT_FILES.marcellus,
    // Marcellus's 1 is all but its capital I: a roll's numbers are set in Cormorant's lining figures.
    numeral: FONT_FILES.cormorant,
    case: 'none',
    tracking: '0.02em',
  },
  radius: '1.5rem',
  ambient:
    'radial-gradient(120% 60% at 50% -22%, color-mix(in oklab, var(--skin-glow) 28%, transparent), transparent 70%), linear-gradient(to bottom, transparent 45%, color-mix(in oklab, var(--accent) 10%, transparent))',
  pattern: {
    width: 120,
    height: 60,
    opacity: 0.13,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.1' stroke-linecap='round'><path d='M0 14c10-6 20-6 30 0s20 6 30 0 20-6 30 0 20 6 30 0M-30 44c10-6 20-6 30 0s20 6 30 0 20-6 30 0 20 6 30 0 20-6 30 0 20 6 30 0'/><circle cx='18' cy='31' r='2.4'/><circle cx='24' cy='24.5' r='1.4'/><circle cx='20' cy='19.5' r='.9'/><circle cx='88' cy='30' r='1.7'/><circle cx='93' cy='25' r='1'/></g>",
  },
  ornament: {
    width: 46,
    height: 46,
    opacity: 0.75,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.4' stroke-linecap='round'><path d='M3 44V20C3 10 10 3 20 3h24'/><path d='M9 38C9 21 20 9 36 9c-7 0-12 5-12 11 0 4 3 6 6 5'/></g><g fill='currentColor'><circle cx='29.5' cy='17.5' r='2'/><circle cx='44' cy='3' r='1.6'/><circle cx='3' cy='44' r='1.6'/></g>",
  },
  divider: {
    width: 168,
    height: 16,
    opacity: 0.8,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.3' stroke-linecap='round' stroke-linejoin='round'><path d='M2 9c6-5 12-5 18 0s12 5 18 0 12-5 18 0 12 5 18 0M166 9c-6-5-12-5-18 0s-12 5-18 0-12-5-18 0-12 5-18 0M84 15l-7.5-7.5a8 8 0 0 1 15 0zM84 15V3M84 15l-4-10.5M84 15l4-10.5'/></g>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<g fill='currentColor'><path d='M0 120v-12q40-8 80-2t80 0 80-4 80 2 80 0 80-2v18z'/><path fill-rule='evenodd' d='M70 108V46l6-5 4 5 6-9 5 7 9-4v68zM79 62a4 4 0 0 1 8 0v10h-8zM79 84a4 4 0 0 1 8 0v10h-8zM120 108V84a16 16 0 0 1 32 0v24h-6V86a10 10 0 0 0-20 0v22zM200 108V72h12v36zM196 72v-5h20v5zM226 108v-8h36v8zM336 108V56a14 14 0 0 1 28 0v52zM344 68a6 6 0 0 1 12 0v14h-12zM410 108V74l5-7 5 7v34z'/><path d='M347 42.4l3-14 3 14z'/></g><g fill='none' stroke='currentColor' stroke-width='3' stroke-linecap='round'><path d='M30 110c-8-14 6-24-2-38s4-22 0-32M44 110c6-12-6-20 2-32M178 110c-6-12 6-22-2-34s4-18 0-26M300 110c6-14-6-22 2-36M312 110c-6-10 4-18-2-28M458 110c-6-14 6-24-2-38s4-20 0-30'/></g><g fill='currentColor' fill-opacity='0.6'><circle cx='96' cy='30' r='2.2'/><circle cx='92' cy='20' r='1.5'/><circle cx='97' cy='11' r='1'/><circle cx='352' cy='18' r='1.6'/><circle cx='349' cy='9' r='1.1'/></g>",
  },
  motion: 'tide',
  dice: { material: 'nacre', table: 'sand' },
  sound: 'surf',
  effect: 'splash',
} as const satisfies WorldSkin;

/** Desert: sun-baked sand and sandstone, carvings in lapis, gold by day and gold under a night of deep blue. */
const DESERT = {
  id: 'desert',
  schemes: {
    light: {
      background: '#f3e7c9',
      foreground: '#2a1d08',
      card: '#fbf5e4',
      muted: '#ecdcb4',
      'muted-foreground': '#5e4920',
      border: '#dfca98',
      'control-border': '#8e7440',
      danger: '#a1231b',
      accent: '#7a5600',
      'accent-hover': '#634500',
      'accent-foreground': '#ffffff',
      'chart-bar': '#a48b55',
      ornament: '#2d5a9e',
      glow: '#ffc23d',
    },
    dark: {
      background: '#0d1222',
      foreground: '#f4ead0',
      card: '#141a2e',
      muted: '#1b2240',
      'muted-foreground': '#b8ad92',
      border: '#273056',
      'control-border': '#6f7aa6',
      danger: '#ff8a80',
      accent: '#f2c14e',
      'accent-hover': '#f7d47e',
      'accent-foreground': '#1a1300',
      'chart-bar': '#7d84a3',
      ornament: '#c79a3a',
      glow: '#ffb33a',
    },
  },
  font: {
    display: FONT_FILES.messiri,
    numeral: FONT_FILES.messiri,
    case: 'none',
    tracking: '0.03em',
  },
  radius: '0.5rem',
  ambient:
    'radial-gradient(45% 32% at 82% -6%, color-mix(in oklab, var(--skin-glow) 36%, transparent), transparent 70%), linear-gradient(to top, color-mix(in oklab, var(--skin-glow) 12%, transparent), transparent 45%)',
  pattern: {
    width: 96,
    height: 96,
    opacity: 0.11,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.2' stroke-linecap='round' stroke-linejoin='round'><path d='M.6 0V96M48.6 0V96'/><circle cx='24' cy='13' r='5'/><path d='M13 37l5-4 5 4 5-4 5 4M16 67l8-14 8 14zM20 60h8M24 77v15M24 77c5 2 6 7 1 10M58 27c6-7 18-7 24 0-6 7-18 7-24 0zM58 49c4-3 8 3 12 0s8 3 12 0M58 55c4-3 8 3 12 0s8 3 12 0M58 87h24v-5h-5v-5h-5v-5h-4v5h-5v5h-5z'/></g><g fill='currentColor'><circle cx='24' cy='13' r='1.6'/><circle cx='70' cy='27' r='2.2'/></g>",
  },
  ornament: {
    width: 44,
    height: 44,
    opacity: 0.75,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.5' stroke-linejoin='miter'><path d='M3 41V3h38M9 35V17h4v-4h4V9h18'/></g><circle fill='currentColor' cx='22' cy='22' r='3.2'/><path fill='none' stroke='currentColor' stroke-width='1.2' stroke-linecap='round' d='M22 14.5v-2.5M22 29.5v2.5M14.5 22h-2.5M29.5 22h2.5M16.7 16.7l-1.8-1.8M27.3 27.3l1.8 1.8'/>",
  },
  divider: {
    width: 168,
    height: 16,
    opacity: 0.8,
    markup:
      "<path fill='none' stroke='currentColor' stroke-width='1.3' d='M0 8H52M116 8H168'/><path fill='currentColor' d='M78 8c-7-6-17-7-26-4 5 0 9 1 12 2-5 0-10 1-14 3 5 0 10 0 13 1-4 1-7 2-9 4 9 1 17-1 24-6zM90 8c7-6 17-7 26-4-5 0-9 1-12 2 5 0 10 1 14 3-5 0-10 0-13 1 4 1 7 2 9 4-9 1-17-1-24-6z'/><circle fill='currentColor' cx='84' cy='8' r='5'/>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<circle fill='currentColor' fill-opacity='0.4' cx='262' cy='44' r='16'/><path fill='currentColor' d='M0 120V100q60-18 120-4t120 2 120-8 120 6v24zM292 98l63-68 65 68zM402 96l30-32 30 32zM58 99l7-47h40l7 47zM118 99l7-47h40l7 47zM62 52v-5h46v5zM122 52v-5h46v5zM103 66v-9h24v9zM268 99l3-42 3-6 3 6 3 42zM211 100c2-14 0-28-4-40l3-1c5 12 7 26 5 41zM208 60c-8-6-18-6-24 0 8-2 16-1 24 0zM208 60c6-8 16-9 22-4-8 0-15 1-22 4zM208 60c-4-8-12-12-20-10 8 2 14 6 20 10zM208 60c2-8 10-12 18-10-8 2-13 6-18 10zM208 60c-2 8-8 14-14 16 4-6 8-11 14-16zM208 60c4 6 6 14 4 20-1-7-2-13-4-20zM239 98c1-10 0-20-3-28l2-1c4 9 5 19 4 29zM237 70c-6-4-13-4-17 0 6-1 11-1 17 0zM237 70c4-6 11-7 16-3-6 0-11 1-16 3zM237 70c-3-6-9-8-14-7 6 1 10 4 14 7zM237 70c2-6 7-8 12-7-5 1-9 4-12 7z'/>",
  },
  motion: 'heat',
  dice: { material: 'lapis', table: 'sandstone' },
  sound: 'clay',
  effect: 'sandstorm',
} as const satisfies WorldSkin;

/** Cyberpunk: a megacity at night in the rain, neon pink and cyan over circuit traces; chrome and daylight by day. */
const CYBERPUNK = {
  id: 'cyberpunk',
  schemes: {
    light: {
      background: '#efedf5',
      foreground: '#16121f',
      card: '#faf9fd',
      muted: '#e6e2ef',
      'muted-foreground': '#4f4760',
      border: '#d8d2e4',
      'control-border': '#7d7391',
      danger: '#b0151d',
      accent: '#a3136b',
      'accent-hover': '#86105a',
      'accent-foreground': '#ffffff',
      'chart-bar': '#8a809c',
      ornament: '#1f86a0',
      glow: '#ff3fb4',
    },
    dark: {
      background: '#0a0710',
      foreground: '#f2eaf7',
      card: '#140f1d',
      muted: '#1d1628',
      'muted-foreground': '#b3a6c4',
      border: '#2c2240',
      'control-border': '#7a6a94',
      danger: '#ff8f8f',
      accent: '#ff4fbf',
      'accent-hover': '#ff7dd0',
      'accent-foreground': '#1a0414',
      'chart-bar': '#7d6f92',
      ornament: '#22b8cc',
      glow: '#ff2fa8',
    },
  },
  font: {
    display: FONT_FILES.oxanium,
    numeral: FONT_FILES.oxanium,
    case: 'uppercase',
    tracking: '0.05em',
  },
  radius: '0.125rem',
  ambient:
    'radial-gradient(70% 45% at 100% 0%, color-mix(in oklab, var(--skin-glow) 24%, transparent), transparent 70%), radial-gradient(80% 50% at 0% 110%, color-mix(in oklab, var(--skin-ornament) 20%, transparent), transparent 70%)',
  pattern: {
    width: 120,
    height: 120,
    opacity: 0.13,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.1' stroke-linecap='round' stroke-linejoin='round'><path d='M0 20H34l12 12H76M120 20H104l-8 8v7M24 0v6M24 120V96l10-10V63M60 0v9M60 120v-9M0 76h20l8 8h25M120 76h-12l-6-6V57M94 0v4M94 120v-18l-10-10H73M44 36v4M50 36v4M56 36v4M44 54v4M50 54v4M56 54v4'/><circle cx='79' cy='32' r='3'/><circle cx='96' cy='38' r='3'/><circle cx='34' cy='60' r='3'/><circle cx='60' cy='12' r='3'/><circle cx='60' cy='108' r='3'/><circle cx='56' cy='84' r='3'/><circle cx='102' cy='54' r='3'/><circle cx='70' cy='92' r='3'/><rect x='40' y='40' width='22' height='14' rx='1'/></g><g fill='currentColor'><circle cx='24' cy='8' r='2'/><circle cx='94' cy='6' r='2'/></g>",
  },
  ornament: {
    width: 44,
    height: 44,
    opacity: 0.75,
    markup:
      "<g fill='none' stroke='currentColor' stroke-linecap='square'><path stroke-width='1.6' d='M3 40V12l9-9h28'/><path stroke-width='1' d='M9 30V15l6-6h15M21 21l4 4h7'/><circle stroke-width='1' cx='34.5' cy='25' r='2.5'/></g><g fill='currentColor'><rect x='36' y='1' width='6' height='4'/><rect x='1' y='36' width='4' height='6'/><circle cx='19' cy='19' r='2'/></g>",
  },
  divider: {
    width: 168,
    height: 14,
    opacity: 0.8,
    markup:
      "<g fill='none' stroke='currentColor' stroke-width='1.4' stroke-linecap='square'><path d='M0 7H58l5-5h11M168 7H110l-5 5H94'/></g><g fill='currentColor'><path d='M84 1l6 6-6 6-6-6z'/><rect x='66' y='9' width='6' height='2'/><rect x='96' y='3' width='6' height='2'/></g>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<path fill='currentColor' fill-rule='evenodd' d='M0 120V68H30V82H54V36H92V70H118V52H150V16H194V76H218V46H254V64H276V24H318V60H348V40H386V74H408V30H448V62H480V120zM4 74h3v4h-3zM10 82h3v4h-3zM4 98h3v4h-3zM10 98h3v4h-3zM10 106h3v4h-3zM4 114h3v4h-3zM40 96h3v4h-3zM58 42h3v4h-3zM58 58h3v4h-3zM76 58h3v4h-3zM64 66h3v4h-3zM82 106h3v4h-3zM64 114h3v4h-3zM82 114h3v4h-3zM102 84h3v4h-3zM102 100h3v4h-3zM102 108h3v4h-3zM128 66h3v4h-3zM134 66h3v4h-3zM128 82h3v4h-3zM122 90h3v4h-3zM128 98h3v4h-3zM134 98h3v4h-3zM140 98h3v4h-3zM134 106h3v4h-3zM154 38h3v4h-3zM178 46h3v4h-3zM160 54h3v4h-3zM166 54h3v4h-3zM154 62h3v4h-3zM160 62h3v4h-3zM172 62h3v4h-3zM154 70h3v4h-3zM160 86h3v4h-3zM178 86h3v4h-3zM184 94h3v4h-3zM154 102h3v4h-3zM178 102h3v4h-3zM184 102h3v4h-3zM154 110h3v4h-3zM204 90h3v4h-3zM210 106h3v4h-3zM210 114h3v4h-3zM228 76h3v4h-3zM228 84h3v4h-3zM240 84h3v4h-3zM222 92h3v4h-3zM240 92h3v4h-3zM246 92h3v4h-3zM222 100h3v4h-3zM228 100h3v4h-3zM222 108h3v4h-3zM240 108h3v4h-3zM246 108h3v4h-3zM264 70h3v4h-3zM270 78h3v4h-3zM258 86h3v4h-3zM264 86h3v4h-3zM280 30h3v4h-3zM298 30h3v4h-3zM286 38h3v4h-3zM304 38h3v4h-3zM280 46h3v4h-3zM304 46h3v4h-3zM280 54h3v4h-3zM286 54h3v4h-3zM286 62h3v4h-3zM304 62h3v4h-3zM280 86h3v4h-3zM298 94h3v4h-3zM322 82h3v4h-3zM328 82h3v4h-3zM322 98h3v4h-3zM328 98h3v4h-3zM352 46h3v4h-3zM358 46h3v4h-3zM352 54h3v4h-3zM370 62h3v4h-3zM352 78h3v4h-3zM358 78h3v4h-3zM364 86h3v4h-3zM376 86h3v4h-3zM376 94h3v4h-3zM370 102h3v4h-3zM364 110h3v4h-3zM396 104h3v4h-3zM430 36h3v4h-3zM442 36h3v4h-3zM412 52h3v4h-3zM442 52h3v4h-3zM412 60h3v4h-3zM442 60h3v4h-3zM430 68h3v4h-3zM436 68h3v4h-3zM418 84h3v4h-3zM436 84h3v4h-3zM418 92h3v4h-3zM442 92h3v4h-3zM424 100h3v4h-3zM470 68h3v4h-3zM452 76h3v4h-3zM458 76h3v4h-3zM452 84h3v4h-3zM464 84h3v4h-3zM470 84h3v4h-3zM458 108h3v4h-3zM470 108h3v4h-3z'/><path fill='currentColor' d='M171 16V2h2v14zM166 7h12v1.6h-12zM296 24V10h2v14zM72 36V26h2v10zM427 30V16h2v14z'/>",
  },
  motion: 'rain',
  dice: { material: 'neon', table: 'circuit' },
  sound: 'chrome',
  effect: 'glitch',
} as const satisfies WorldSkin;

/** Arcane: a wizard's tower at night, star charts and runic circles in violet, glyphs glowing like candlelight. */
const ARCANE = {
  id: 'arcane',
  schemes: {
    light: {
      background: '#f2eef9',
      foreground: '#1e1532',
      card: '#faf8fd',
      muted: '#e8e1f3',
      'muted-foreground': '#54476c',
      border: '#d9cfe8',
      'control-border': '#7e6d9b',
      danger: '#a3163a',
      accent: '#5b2a86',
      'accent-hover': '#4a216f',
      'accent-foreground': '#ffffff',
      'chart-bar': '#8d7fa8',
      ornament: '#7a58ad',
      glow: '#9a6cf5',
    },
    dark: {
      background: '#100b1f',
      foreground: '#ece5fb',
      card: '#19132e',
      muted: '#231b3c',
      'muted-foreground': '#b3a7cf',
      border: '#30264d',
      'control-border': '#7b6c9f',
      danger: '#ff8c9e',
      accent: '#c6a6ff',
      'accent-hover': '#d8c2ff',
      'accent-foreground': '#1a0b33',
      'chart-bar': '#7d709d',
      ornament: '#9a7fd8',
      glow: '#a77dff',
    },
  },
  font: {
    display: FONT_FILES.metamorphous,
    numeral: FONT_FILES.metamorphous,
    case: 'none',
    tracking: '0.01em',
  },
  radius: '0.75rem',
  ambient:
    'radial-gradient(60% 40% at 12% -6%, color-mix(in oklab, var(--skin-glow) 28%, transparent), transparent 70%), radial-gradient(100% 55% at 50% 118%, color-mix(in oklab, var(--accent) 12%, transparent), transparent 70%)',
  pattern: {
    width: 120,
    height: 120,
    opacity: 0.13,
    markup:
      "<g fill='none' stroke='currentColor' stroke-linecap='round'><path stroke-width='0.8' d='M14 34L34 22L52 34L46 56M52 34L72 42'/><circle stroke-width='0.9' cx='88' cy='88' r='14'/><path stroke-width='0.9' d='M88 70v4M88 102v4M70 88h4M102 88h4'/></g><g fill='currentColor'><circle cx='14' cy='34' r='1.6'/><circle cx='34' cy='22' r='2'/><circle cx='52' cy='34' r='1.6'/><circle cx='46' cy='56' r='1.4'/><circle cx='72' cy='42' r='1.2'/><circle cx='88' cy='88' r='2.2'/><circle cx='66' cy='76' r='0.9'/><circle cx='112' cy='112' r='0.8'/><circle cx='6' cy='110' r='0.9'/><circle cx='80' cy='8' r='0.8'/><path d='M100 12L101.5 16.5L106 18L101.5 19.5L100 24L98.5 19.5L94 18L98.5 16.5zM24 92L25 95L28 96L25 97L24 100L23 97L20 96L23 95zM18 62a8 8 0 1 0 6 13 6.5 6.5 0 1 1-6-13z'/></g>",
  },
  ornament: {
    width: 48,
    height: 48,
    opacity: 0.75,
    markup:
      "<g fill='none' stroke='currentColor' stroke-linecap='round'><path stroke-width='1.3' d='M3 46V3h43M42 3A39 39 0 0 1 3 42'/><path stroke-width='1' d='M34 3A31 31 0 0 1 3 34M32.9 11L40.7 13.1M29.8 18.5L36.8 22.5M24.9 24.9L30.6 30.6M18.5 29.8L22.5 36.8M11 32.9L13.1 40.7'/></g><path fill='currentColor' d='M14 6L15.9 12.1L22 14L15.9 15.9L14 22L12.1 15.9L6 14L12.1 12.1z'/>",
  },
  divider: {
    width: 168,
    height: 16,
    opacity: 0.8,
    markup:
      "<g fill='none' stroke='currentColor' stroke-linecap='round'><path stroke-width='1.2' d='M2 8H70M98 8H166'/><circle stroke-width='1.3' cx='84' cy='8' r='6.5'/></g><g fill='currentColor'><path d='M84 3L85.2 6.8L89 8L85.2 9.2L84 13L82.8 9.2L79 8L82.8 6.8zM40 4L40.9 7.1L44 8L40.9 8.9L40 12L39.1 8.9L36 8L39.1 7.1zM128 4L128.9 7.1L132 8L128.9 8.9L128 12L127.1 8.9L124 8L127.1 7.1z'/><circle cx='58' cy='8' r='1.5'/><circle cx='110' cy='8' r='1.5'/></g>",
  },
  scenery: {
    width: 480,
    height: 120,
    opacity: 1,
    markup:
      "<path fill='currentColor' fill-opacity='0.45' d='M92 16a15 15 0 1 0 11 26 12 12 0 1 1-11-26z'/><path fill='currentColor' d='M0 120V108C40 100 80 104 120 106S200 100 240 102S290 92 310 86L330 84L352 88C380 96 420 100 480 98V120zM126 106V70h10v36zM124 70l7-18 7 18zM298 92V64h20v28zM294 64l14-24 14 24zM314 40a20 20 0 0 1 40 0zM338 28l28-16 2.5 4.5-28 16z'/><path fill='currentColor' fill-rule='evenodd' d='M318 88V40h32v48zM330 68v-8a4 4 0 0 1 8 0v8z'/>",
  },
  motion: 'stars',
  dice: { material: 'amethyst', table: 'starcloth' },
  sound: 'crystal',
  effect: 'sigil',
} as const satisfies WorldSkin;

/** The built-in world skins, in the order the picker shows them. */
export const WORLD_SKINS = [
  DWARF,
  ELVEN,
  DRAGON,
  COSMIC_HORROR,
  WESTERN,
  OCEAN,
  DESERT,
  CYBERPUNK,
  ARCANE,
] as const satisfies readonly WorldSkin[];

export type SkinId = (typeof WORLD_SKINS)[number]['id'];

/** No skin: the app's own look, exactly as it is without this feature. */
export const NO_SKIN = 'none';

/** The ids of skins made on the device all start so: never a built-in's, and safe as an attribute value. */
export const CUSTOM_SKIN_PREFIX = 'my-';

export type CustomSkinId = `${typeof CUSTOM_SKIN_PREFIX}${string}`;

/** What Settings → Appearance → Skins stores: a world skin, one made on the device, or none. */
export type SkinChoice = SkinId | CustomSkinId | typeof NO_SKIN;

export const SKIN_IDS: readonly SkinId[] = WORLD_SKINS.map((skin) => skin.id);

/** The built-in choices in the order the picker shows them: none first, the default. */
export const SKIN_CHOICES: readonly SkinChoice[] = [NO_SKIN, ...SKIN_IDS];

/** Whether a value is shaped like the id of a skin made on the device: the prefix, then up to 24 of a–z and 0–9. */
export function isCustomSkinId(value: unknown): value is CustomSkinId {
  return typeof value === 'string' && /^my-[a-z0-9]{1,24}$/.test(value);
}

/** A built-in choice, or the id of a skin made on the device (which may since have gone: worldSkin then finds none). */
export function isSkinChoice(value: unknown): value is SkinChoice {
  // includes() matches by identity, so only one of the id strings passes.
  return (
    (SKIN_CHOICES as readonly unknown[]).includes(value) ||
    isCustomSkinId(value)
  );
}

/**
 * The skins made on the device, as skins (customSkin.ts makes them from what is stored): the app sets them once loaded
 * and after every change, and whatever looks a skin up by id finds them next to the built-ins.
 */
let customSkins: readonly WorldSkin[] = [];
const customListeners = new Set<() => void>();

export function setCustomSkins(skins: readonly WorldSkin[]): void {
  customSkins = skins;
  for (const listener of customListeners) listener();
}

/** The skins made on the device, as last set; the same list until they change, so it can be an external store. */
export function listCustomSkins(): readonly WorldSkin[] {
  return customSkins;
}

/** Calls `listener` whenever the skins made on the device change; returns how to stop. */
export function subscribeCustomSkins(listener: () => void): () => void {
  customListeners.add(listener);
  return () => customListeners.delete(listener);
}

/** The skin of an id, built in or made on the device; undefined for none and for an id it does not know. */
export function worldSkin(id: string): WorldSkin | undefined {
  return (
    WORLD_SKINS.find((skin) => skin.id === id) ??
    customSkins.find((skin) => skin.id === id)
  );
}

/** The settings the feedback reads, as far as a skin decides them. */
type FeedbackSettings = Pick<
  Settings,
  'soundPack' | 'diceSkin' | 'diceTable' | 'skinTable'
> & {
  readonly appearance: { readonly skin: SkinChoice };
};

/**
 * The sound pack and 3D dice actually used: while a skin is on, its own; with none, the visitor's choices, which a
 * skin never overwrites, so they are all still there when the skin goes. A skin's table can be left out, so its dice
 * land on the bare background.
 */
export function skinFeedback(settings: FeedbackSettings): {
  readonly soundPack: SoundPackId;
  readonly diceSkin: string;
  readonly diceTable: string;
} {
  const skin = worldSkin(settings.appearance.skin);
  return skin
    ? {
        soundPack: skin.sound,
        diceSkin: skin.dice.material,
        diceTable: settings.skinTable ? skin.dice.table : 'none',
      }
    : {
        soundPack: settings.soundPack,
        diceSkin: settings.diceSkin,
        diceTable: settings.diceTable,
      };
}

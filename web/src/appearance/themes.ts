/**
 * The theme registry. A theme is plain, serialisable data: token values per scheme, and optional references to
 * bundled assets, fonts and a background component. The built-in themes below are presets of exactly that shape;
 * a theme someone builds on the device will be one too (a copy of a preset, changed, stored as JSON).
 *
 * Everything iterates this list: the stylesheet that defines the built-ins (themeCss.ts, inlined by the layout), the
 * head script (appearance.ts), the Settings picker, the background layer (Ambient.tsx) and the contrast check
 * (themeCheck.ts, run over every preset × scheme × accent by contrast.test.ts). Things data cannot express live in an
 * optional stylesheet of the theme's own, every rule scoped by `[data-palette='<id>']` (today only
 * `src/app/themes/aurora.css`, its moving background), so it can be split out and loaded with the theme.
 */

export type Scheme = 'light' | 'dark';

/** Colours the contrast check covers: text 4.5:1 and marks 3:1 on the surfaces (themeCheck.ts). */
export const COLOUR_TOKENS = [
  'background',
  'foreground',
  'card',
  'muted',
  'muted-foreground',
  'border',
  'control-border',
  'danger',
  'series-1',
  'series-2',
  'series-3',
  'series-4',
  'series-5',
  'series-6',
  'chart-bar',
  'chart-expected',
] as const;
export type ColourToken = (typeof COLOUR_TOKENS)[number];

/**
 * How surfaces are made, any CSS value: the card's fill (it may be see-through), its radius, the highlight along its
 * top edge and its shadow, the frosted bars, the dialog backdrop, the light behind the page and the grain's strength.
 */
export const SURFACE_TOKENS = [
  'card-surface',
  'radius-card',
  'highlight',
  'card-shadow',
  'glass',
  'backdrop',
  'ambient',
  'grain-opacity',
] as const;
export type SurfaceToken = (typeof SURFACE_TOKENS)[number];

/**
 * Tokens a theme may set and the base leaves unset: `font-display` (headings) and `font-numeral` (big figures),
 * else the system font, which body text always keeps; `pattern` (a repeating image over the page background);
 * `card-ornament` (an image layer on every card: a frame, a corner flourish).
 */
export const OPTIONAL_TOKENS = [
  'font-display',
  'font-numeral',
  'pattern',
  'card-ornament',
] as const;
export type OptionalToken = (typeof OPTIONAL_TOKENS)[number];

/** A scheme's tokens, each the value of the custom property `--<name>`; a theme may add its own (`--aurora-1`). */
export type TokenSet = Readonly<Record<ColourToken | SurfaceToken, string>> &
  Readonly<Partial<Record<OptionalToken, string>>> &
  Readonly<Record<string, string>>;

/** An image a theme uses: one shipped with the app, by id, or one the visitor added, by its key in IndexedDB. */
export type AssetRef = { readonly bundled: string } | { readonly blob: string };

export interface ThemeDefinition {
  /** The value of `data-palette`; the i18n key `appearance.palettes.<id>` names the built-ins. */
  readonly id: string;
  /** The schemes the theme comes in, each a complete token set. One scheme fixes it, whatever the light/dark choice. */
  readonly schemes: Readonly<Partial<Record<Scheme, TokenSet>>>;
  /** A background component drawn behind the page while the theme is on (Ambient.tsx's LAYERS). */
  readonly layer?: 'aurora';
  /** Images resolved to `--pattern` and the page background when the theme is applied. */
  readonly assets?: {
    readonly background?: AssetRef;
    readonly pattern?: AssetRef;
  };
  /** Bundled font ids for `--font-display` / `--font-numeral`, loaded only while the theme is on. */
  readonly fonts?: { readonly display?: string; readonly numeral?: string };
}

/** The accent tokens one scheme of an accent sets. */
export interface AccentTokens {
  readonly accent: string;
  readonly 'accent-hover': string;
  readonly 'accent-foreground': string;
}

export interface AccentDefinition {
  /** The value of `data-accent`; the i18n key `appearance.accents.<id>` names it. */
  readonly id: string;
  /** The accent on light surfaces (also the picker's swatch) and on dark ones. */
  readonly light: AccentTokens;
  readonly dark: AccentTokens;
  /** What fills a button on a light surface, when that is a brighter shade than the one for text and lines. */
  readonly lightFill?: AccentTokens;
}

// Chart series: Okabe-Ito, distinguishable with every common colour-vision deficiency.
const SERIES_LIGHT = {
  'series-1': '#0072b2',
  'series-2': '#c75b00',
  'series-3': '#00805d',
  'series-4': '#b3487f',
  'series-5': '#4a7fa3',
  'series-6': '#7a6a00',
} as const;

const SERIES_DARK = {
  'series-1': '#56b4e9',
  'series-2': '#e69f00',
  'series-3': '#2fc29a',
  'series-4': '#e38fc0',
  'series-5': '#a9c8e8',
  'series-6': '#f0e442',
} as const;

/** Graphite: neutral zinc greys, hairline borders. The default, and the base every theme's tokens complete. */
const GRAPHITE = {
  id: 'graphite',
  schemes: {
    light: {
      background: '#fafafa',
      foreground: '#18181b',
      card: '#ffffff',
      muted: '#f1f1f3',
      'muted-foreground': '#52525b',
      border: '#e4e4e7',
      'control-border': '#85858e',
      danger: '#b91c1c',
      ...SERIES_LIGHT,
      'chart-bar': '#8a8a93',
      'chart-expected': '#18181b',
      'card-surface': 'var(--card)',
      'radius-card': '0.875rem',
      highlight: 'rgb(255 255 255 / 0.9)',
      'card-shadow':
        '0 1px 2px rgb(24 24 27 / 0.04), 0 8px 24px -18px rgb(24 24 27 / 0.18)',
      glass: 'color-mix(in oklab, var(--background) 74%, transparent)',
      backdrop: 'rgb(9 9 11 / 0.45)',
      ambient:
        'radial-gradient(120% 70% at 50% -20%, color-mix(in oklab, var(--accent) 9%, transparent), transparent 70%)',
      'grain-opacity': '0.05',
    },
    dark: {
      background: '#09090b',
      foreground: '#f4f4f5',
      card: '#131316',
      muted: '#1c1c20',
      'muted-foreground': '#a1a1aa',
      border: '#27272c',
      'control-border': '#6b6b74',
      danger: '#f87171',
      ...SERIES_DARK,
      'chart-bar': '#71717a',
      'chart-expected': '#f4f4f5',
      'card-surface': 'var(--card)',
      'radius-card': '0.875rem',
      highlight: 'rgb(255 255 255 / 0.05)',
      'card-shadow':
        '0 1px 0 rgb(0 0 0 / 0.4), 0 16px 40px -24px rgb(0 0 0 / 0.9)',
      glass: 'color-mix(in oklab, var(--background) 70%, transparent)',
      backdrop: 'rgb(0 0 0 / 0.6)',
      ambient:
        'radial-gradient(110% 60% at 50% -20%, color-mix(in oklab, var(--accent) 12%, transparent), transparent 70%)',
      'grain-opacity': '0.07',
    },
  },
} as const satisfies ThemeDefinition;

/** Midnight, dark only: blue-black, cool steel greys, a moonlit sheen along every top edge. */
const MIDNIGHT = {
  id: 'midnight',
  schemes: {
    dark: {
      background: '#060912',
      foreground: '#e6ebf5',
      card: '#0c1120',
      muted: '#141b2e',
      'muted-foreground': '#98a4bb',
      border: '#1b2335',
      'control-border': '#61708c',
      danger: '#f87171',
      ...SERIES_DARK,
      'chart-bar': '#6e7b95',
      'chart-expected': '#e6ebf5',
      'card-surface': 'var(--card)',
      'radius-card': '1rem',
      highlight: 'rgb(170 190 255 / 0.08)',
      'card-shadow':
        '0 1px 0 rgb(0 0 0 / 0.5), 0 24px 48px -28px rgb(0 0 0 / 0.95), 0 0 0 1px rgb(120 150 255 / 0.02)',
      glass: 'color-mix(in oklab, var(--background) 68%, transparent)',
      backdrop: 'rgb(2 4 10 / 0.66)',
      ambient:
        'radial-gradient(90% 55% at 85% -15%, color-mix(in oklab, var(--accent) 14%, transparent), transparent 70%), radial-gradient(80% 50% at 0% 0%, rgb(56 90 180 / 0.14), transparent 70%), linear-gradient(to bottom, #0a1020, #060912 60%)',
      'grain-opacity': '0.08',
    },
  },
} as const satisfies ThemeDefinition;

/** Aurora, dark only: violet-black under a slow, drifting mesh of light; cards are faintly see-through. */
const AURORA = {
  id: 'aurora',
  layer: 'aurora',
  schemes: {
    dark: {
      background: '#0a0910',
      foreground: '#f3f0fa',
      card: '#121019',
      muted: '#1b1825',
      'muted-foreground': '#aba5c0',
      border: '#25212f',
      'control-border': '#6f6987',
      danger: '#f87171',
      ...SERIES_DARK,
      'chart-bar': '#79738f',
      'chart-expected': '#f3f0fa',
      'card-surface': 'color-mix(in oklab, var(--card) 86%, transparent)',
      'radius-card': '1.125rem',
      highlight: 'rgb(255 255 255 / 0.07)',
      'card-shadow': '0 24px 60px -30px rgb(0 0 0 / 0.9)',
      glass: 'color-mix(in oklab, var(--background) 60%, transparent)',
      backdrop: 'rgb(6 4 12 / 0.6)',
      ambient: 'none',
      'grain-opacity': '0.08',
      // The mesh's three lights (themes/aurora.css): the accent, teal and orchid.
      'aurora-1': 'var(--accent)',
      'aurora-2': '#2dd4bf',
      'aurora-3': '#e879f9',
    },
  },
} as const satisfies ThemeDefinition;

/** Porcelain, light only: cool white, airy, soft lifted cards. */
const PORCELAIN = {
  id: 'porcelain',
  schemes: {
    light: {
      background: '#f6f7f9',
      foreground: '#10131a',
      card: '#ffffff',
      muted: '#eef0f4',
      'muted-foreground': '#4d5566',
      border: '#e6e9ef',
      'control-border': '#7d8494',
      danger: '#b91c1c',
      ...SERIES_LIGHT,
      'chart-bar': '#858c9a',
      'chart-expected': '#10131a',
      'card-surface': 'var(--card)',
      'radius-card': '1.25rem',
      highlight: 'rgb(255 255 255 / 1)',
      'card-shadow':
        '0 1px 2px rgb(16 19 26 / 0.04), 0 12px 32px -14px rgb(30 42 70 / 0.16)',
      glass: 'color-mix(in oklab, var(--background) 70%, transparent)',
      backdrop: 'rgb(30 36 50 / 0.3)',
      ambient:
        'radial-gradient(70% 45% at 100% 0%, color-mix(in oklab, var(--accent) 10%, transparent), transparent 70%), radial-gradient(60% 40% at 0% 10%, rgb(160 190 230 / 0.18), transparent 70%)',
      'grain-opacity': '0.04',
    },
  },
} as const satisfies ThemeDefinition;

/** Mono: pure white and black (true black for OLED in dark), square-ish corners, no shadows, every line crisp. */
const MONO = {
  id: 'mono',
  schemes: {
    light: {
      background: '#ffffff',
      foreground: '#000000',
      card: '#ffffff',
      muted: '#f0f0f0',
      'muted-foreground': '#3d3d3d',
      border: '#d9d9d9',
      'control-border': '#6b6b6b',
      danger: '#b3001b',
      ...SERIES_LIGHT,
      'chart-bar': '#6b6b6b',
      'chart-expected': '#000000',
      'card-surface': 'var(--card)',
      'radius-card': '0.5rem',
      highlight: 'transparent',
      'card-shadow': 'none',
      glass: 'color-mix(in oklab, var(--background) 82%, transparent)',
      backdrop: 'rgb(0 0 0 / 0.5)',
      ambient: 'none',
      'grain-opacity': '0.045',
    },
    dark: {
      background: '#000000',
      foreground: '#ffffff',
      card: '#0b0b0b',
      muted: '#171717',
      'muted-foreground': '#bdbdbd',
      border: '#2a2a2a',
      'control-border': '#8a8a8a',
      danger: '#ff6b6b',
      ...SERIES_DARK,
      'chart-bar': '#8a8a8a',
      'chart-expected': '#ffffff',
      'card-surface': 'var(--card)',
      'radius-card': '0.5rem',
      highlight: 'transparent',
      'card-shadow': 'none',
      glass: 'color-mix(in oklab, var(--background) 78%, transparent)',
      backdrop: 'rgb(0 0 0 / 0.72)',
      ambient: 'none',
      'grain-opacity': '0.07',
    },
  },
} as const satisfies ThemeDefinition;

/** The built-in themes, in the order the picker shows them; the first is the default and the base. */
export const THEMES = [
  GRAPHITE,
  MIDNIGHT,
  AURORA,
  PORCELAIN,
  MONO,
] as const satisfies readonly ThemeDefinition[];

export type Palette = (typeof THEMES)[number]['id'];

/** The accents, the first the default: DiceBuddy's green on nobuddy.org. Ink is no hue at all, the type colour. */
export const ACCENT_DEFINITIONS = [
  {
    id: 'emerald',
    light: {
      accent: '#036b4f',
      'accent-hover': '#02573f',
      'accent-foreground': '#ffffff',
    },
    dark: {
      accent: '#4fe0b0',
      'accent-hover': '#8aeccb',
      'accent-foreground': '#03140d',
    },
    lightFill: {
      accent: '#4fe0b0',
      'accent-hover': '#3dcf9f',
      'accent-foreground': '#03140d',
    },
  },
  {
    id: 'indigo',
    light: {
      accent: '#4f46e5',
      'accent-hover': '#4338ca',
      'accent-foreground': '#ffffff',
    },
    dark: {
      accent: '#818cf8',
      'accent-hover': '#a5b4fc',
      'accent-foreground': '#09090b',
    },
  },
  {
    id: 'violet',
    light: {
      accent: '#7c3aed',
      'accent-hover': '#6d28d9',
      'accent-foreground': '#ffffff',
    },
    dark: {
      accent: '#a78bfa',
      'accent-hover': '#c4b5fd',
      'accent-foreground': '#0b0712',
    },
  },
  {
    id: 'sky',
    light: {
      accent: '#0369a1',
      'accent-hover': '#075985',
      'accent-foreground': '#ffffff',
    },
    dark: {
      accent: '#38bdf8',
      'accent-hover': '#7dd3fc',
      'accent-foreground': '#03131c',
    },
  },
  {
    id: 'amber',
    light: {
      accent: '#a84b08',
      'accent-hover': '#8a3c0c',
      'accent-foreground': '#ffffff',
    },
    dark: {
      accent: '#fbbf24',
      'accent-hover': '#fcd34d',
      'accent-foreground': '#160f02',
    },
  },
  {
    id: 'rose',
    light: {
      accent: '#be123c',
      'accent-hover': '#9f1239',
      'accent-foreground': '#ffffff',
    },
    dark: {
      accent: '#fb7185',
      'accent-hover': '#fda4af',
      'accent-foreground': '#17050a',
    },
  },
  {
    id: 'ink',
    light: {
      accent: '#18181b',
      'accent-hover': '#3f3f46',
      'accent-foreground': '#ffffff',
    },
    dark: {
      accent: '#f4f4f5',
      'accent-hover': '#d4d4d8',
      'accent-foreground': '#09090b',
    },
  },
] as const satisfies readonly AccentDefinition[];

export type Accent = (typeof ACCENT_DEFINITIONS)[number]['id'];

/** The registry entry of a built-in theme, the default for an id it does not know. */
export function theme(id: string): ThemeDefinition {
  return THEMES.find((entry) => entry.id === id) ?? THEMES[0];
}

/** The registry entry of an accent, the default for an id it does not know. */
export function accent(id: string): AccentDefinition {
  return (
    ACCENT_DEFINITIONS.find((entry) => entry.id === id) ?? ACCENT_DEFINITIONS[0]
  );
}

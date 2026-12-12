/**
 * World skins from data to CSS, and the check a skin passes before it is shown. Built-in skins become one stylesheet,
 * src/app/themes/skins.css (generated; a unit test fails when it is out of step and `npx vitest run -u` rewrites it),
 * each rule keyed on `[data-skin][data-theme]`, so it outranks the palette and accent rules before it and a preview
 * carrying the attributes shows the real thing. A skin's fonts are not in it: their @font-face rules are put on the
 * page only while that skin is on (fontFaceCss), so nobody downloads a font for a world they never chose.
 */

import { hasDiceSkin, hasSurface } from '@/components/roll3d/skins';
import { isEffectId } from '@/effects/registry';
import { isSoundPackId } from '@/feedback/packs';

import {
  checkTokens,
  contrast,
  isTokenName,
  luminance,
  parseHex,
  resolveTokens,
  toHex,
  type Issue,
  type ResolvedTokens,
} from './themeCheck';
import { declarations } from './themeCss';
import { THEMES, type Scheme } from './themes';
import {
  NO_SKIN,
  SKIN_MOTIONS,
  WORLD_SKINS,
  type SkinArt,
  type SkinColours,
  type SkinFont,
  type WorldSkin,
} from './worldSkins';

const SCHEMES = ['light', 'dark'] as const;

/** Where the font files are served, under the app's base path. */
export const SKIN_FONT_DIRECTORY = '/skins/fonts/';

/**
 * SVG markup as the body of a data URL inside `url("…")`: everything that could end the string, the declaration or the
 * rule, or open a comment, percent-encoded. Double quotes become single ones, which SVG reads the same.
 */
export function encodeSvg(svg: string): string {
  return svg
    .replace(/"/g, "'")
    .replace(/\s+/g, ' ')
    .replace(
      /[%#<>{};*\\]/g,
      (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
    );
}

/** A piece of artwork as a CSS image in `colour`, turned half round for the opposite corner. */
export function artUrl(art: SkinArt, colour: string, turned = false): string {
  const { width, height } = art;
  const inner = turned
    ? `<g transform='rotate(180 ${width / 2} ${height / 2})'>${art.markup}</g>`
    : art.markup;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}' color='${colour}'><g opacity='${art.opacity}'>${inner}</g></svg>`;
  return `url("data:image/svg+xml,${encodeSvg(svg)}")`;
}

/** `a` with `amount` (0–1) of `b` laid over it, as the browser composites a translucent `b`: two #rrggbb colours. */
export function mixHex(a: string, b: string, amount: number): string {
  const under = parseHex(a)!;
  const over = parseHex(b)!;
  return toHex(
    under.map((channel, index) => channel + (over[index] - channel) * amount),
  );
}

/** The text colours that may sit right on the page background, held to 4.5:1 there as they are on the surfaces. */
const PAGE_TEXTS = [
  'foreground',
  'muted-foreground',
  'accent',
  'danger',
] as const;

/**
 * How much of the artwork's colour may lie over the page background, at most `wanted` (0–1), in hundredths, with every
 * text that can sit on the page still at 4.5:1 over the mix: the most texture the scheme can carry where a line of the
 * pattern runs under a word. None for colours that are not #rrggbb (checkSkin reports those).
 */
export function textureBudget(colours: SkinColours, wanted: number): number {
  const colourful = [colours.background, colours.ornament].concat(
    PAGE_TEXTS.map((text) => colours[text]),
  );
  if (!colourful.every((colour) => parseHex(colour))) return 0;
  const readable = (hundredths: number) => {
    const under = mixHex(
      colours.background,
      colours.ornament,
      hundredths / 100,
    );
    // Stryker disable next-line EqualityOperator: a mix lands exactly on 4.5:1 only by chance.
    return PAGE_TEXTS.every((text) => contrast(colours[text], under) >= 4.5);
  };
  let hundredths = Math.round(wanted * 100);
  while (hundredths > 0 && !readable(hundredths)) hundredths -= 1;
  return hundredths / 100;
}

/** How much stronger the pattern is drawn with the skin turned all the way up. */
export const EXTREME_PATTERN = 1.6;

/** The pattern's opacity with the skin turned all the way up: {@link EXTREME_PATTERN} times as strong, within budget. */
export function extremePattern(skin: WorldSkin, scheme: Scheme): number {
  const wanted = Math.min(1, skin.pattern.opacity * EXTREME_PATTERN);
  return Math.max(
    skin.pattern.opacity,
    textureBudget(skin.schemes[scheme], wanted),
  );
}

/** How the scenery and the vignette are shaded: a colour, how much of it, and the vignette's edge. */
export interface Shade {
  readonly colour: string;
  readonly opacity: number;
  readonly edge: string;
}

/** Into the dark, for light text: the scenery in shadow against the forge's glow, the edges of the page darker. */
export const SHADOW: Shade = {
  colour: '#000000',
  opacity: 0.6,
  edge: 'rgb(0 0 0 / 0.5)',
};

/** Into the light, for dark text: the scenery in mist over the day's parchment, the edges paler. */
export const MIST: Shade = {
  colour: '#ffffff',
  opacity: 0.7,
  edge: 'rgb(255 255 255 / 0.55)',
};

/**
 * How the scenery and vignette are drawn in a scheme: away from the text, darker than the page under light text and
 * lighter under dark text, so that they can only add contrast. Colours that are not #rrggbb count as dark text.
 */
export function sceneryShade(colours: SkinColours): Shade {
  const known = parseHex(colours.foreground) && parseHex(colours.background);
  return known && luminance(colours.foreground) > luminance(colours.background)
    ? SHADOW
    : MIST;
}

/** The pointer with the skin turned all the way up: an arrow in the accent, edged in the text colour. */
export function cursorUrl(colours: SkinColours): string {
  return artUrl(
    {
      width: 24,
      height: 24,
      opacity: 1,
      markup: `<path fill='currentColor' stroke='${colours.foreground}' stroke-width='1.5' stroke-linejoin='round' d='M4 2l14 9.5-6.5 1.5 3.8 7.2-2.8 1.5-3.8-7.3L4 19z'/>`,
    },
    colours.accent,
  );
}

/** The font's family, then its fallbacks: a CSS font-family list. */
export function fontStack(font: SkinFont): string {
  return `'${font.family}', ${font.fallback}`;
}

/**
 * Every token of a skin in one scheme, ready to check or to apply: the base theme's surfaces completed by the skin's
 * colours, light, type and artwork, with its accent. `--skin-glow` is the light the ambient gradients are mixed from;
 * `--accent-glow` makes the roll button and the bottom bar's pill shine in the accent.
 */
export function skinTokens(skin: WorldSkin, scheme: Scheme): ResolvedTokens {
  const base = THEMES[0].schemes[scheme];
  const {
    ornament,
    glow,
    accent,
    'accent-hover': accentHover,
    'accent-foreground': accentForeground,
    ...surfaces
  } = skin.schemes[scheme];
  const dark = scheme === 'dark';
  const shade = sceneryShade(skin.schemes[scheme]);
  return resolveTokens(
    {
      ...base,
      ...surfaces,
      'chart-expected': surfaces.foreground,
      'radius-card': skin.radius,
      highlight: dark
        ? 'color-mix(in oklab, var(--skin-glow) 10%, transparent)'
        : base.highlight,
      'card-shadow': `${base['card-shadow']}, 0 0 28px -20px color-mix(in oklab, var(--skin-glow) ${dark ? 40 : 25}%, transparent)`,
      ambient: skin.ambient,
      'skin-glow': glow,
      'accent-glow': 'color-mix(in oklab, var(--accent) 55%, transparent)',
      pattern: artUrl(skin.pattern, ornament),
      'card-ornament': `${artUrl(skin.ornament, ornament)}, ${artUrl(skin.ornament, ornament, true)}`,
      'heading-ornament': artUrl(skin.divider, ornament),
      'divider-width': `${skin.divider.width}px`,
      'divider-height': `${skin.divider.height}px`,
      'font-display': fontStack(skin.font.display),
      'font-numeral': fontStack(skin.font.numeral),
      'heading-case': skin.font.case,
      'heading-tracking': skin.font.tracking,
      // Turned all the way up (world.css, [data-extreme]): the pattern stronger, the scenery, a vignette in the dark, the
      // pointer in the accent.
      'skin-ornament': ornament,
      'pattern-strong': artUrl(
        { ...skin.pattern, opacity: extremePattern(skin, scheme) },
        ornament,
      ),
      scenery: skin.scenery
        ? artUrl({ ...skin.scenery, opacity: shade.opacity }, shade.colour)
        : 'none',
      // Away from the text too: the edges darker in the dark, paler in the day.
      vignette: `radial-gradient(130% 95% at 50% 30%, transparent 55%, ${shade.edge})`,
      cursor: cursorUrl(skin.schemes[scheme]),
    },
    {
      accent,
      'accent-hover': accentHover,
      'accent-foreground': accentForeground,
    },
  );
}

/** The stylesheet of the built-in skins: one rule per skin and scheme. */
export function skinStylesheet(
  skins: readonly WorldSkin[] = WORLD_SKINS,
): string {
  return skins
    .flatMap((skin) =>
      SCHEMES.map(
        (scheme) =>
          `[data-skin='${skin.id}'][data-theme='${scheme}']{color-scheme:${scheme};${declarations(skinTokens(skin, scheme))}}`,
      ),
    )
    .join('\n');
}

/** A skin's fonts, each file once. */
function fontsOf(skin: WorldSkin): SkinFont[] {
  const { display, numeral } = skin.font;
  return display.file === numeral.file ? [display] : [display, numeral];
}

/** The @font-face rule of one bundled font, the file under `basePath`. */
export function fontFaceRule(font: SkinFont, basePath: string): string {
  return `@font-face{font-family:'${font.family}';src:url('${basePath}${SKIN_FONT_DIRECTORY}${font.file}') format('woff2');font-weight:${font.weight};font-style:${font.style};font-display:swap${font.lining ? ";font-feature-settings:'lnum'" : ''}${font.size ? `;size-adjust:${font.size}%` : ''}}`;
}

/** The @font-face rules of a skin, the files under `basePath`: what goes on the page while the skin is on. */
export function fontFaceCss(skin: WorldSkin, basePath: string): string {
  return fontsOf(skin)
    .map((font) => fontFaceRule(font, basePath))
    .join('\n');
}

/** The font descriptions to hand `document.fonts.load`, so a chosen skin's files arrive (and are cached) at once. */
export function fontLoads(skin: WorldSkin): string[] {
  return fontsOf(skin).map(
    (font) => `${font.style} ${font.weight} 1em '${font.family}'`,
  );
}

const ART_ELEMENTS = new Set([
  'g',
  'path',
  'circle',
  'ellipse',
  'rect',
  'line',
  'polyline',
  'polygon',
]);

const ART_ATTRIBUTES = new Set([
  'd',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'width',
  'height',
  'points',
  'transform',
  'fill',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-dasharray',
  'opacity',
  'fill-opacity',
  'stroke-opacity',
  'fill-rule',
]);

/**
 * Whether markup is plain drawing: only shapes and groups, only geometry and paint attributes in single quotes, no
 * text between the tags, no references (`url(…)`, `href`), no entities. A skin made on the device can bring nothing else.
 */
export function isSafeArt(markup: string): boolean {
  const tag = /<\/?([a-z]+)((?:\s+[a-z][a-z0-9-]*='[^'<>&]*')*)\s*\/?>/g;
  let rest = markup;
  for (const match of markup.matchAll(tag)) {
    const [, name, attributes] = match;
    if (!ART_ELEMENTS.has(name)) return false;
    for (const [, attribute, value] of attributes.matchAll(
      /([a-z][a-z0-9-]*)='([^']*)'/g,
    ))
      if (!ART_ATTRIBUTES.has(attribute) || /url\(/i.test(value)) return false;
    rest = rest.replace(match[0], '');
  }
  return rest.trim() === '';
}

export type SkinIssue =
  | { readonly kind: 'id'; readonly value: string }
  | {
      readonly kind: 'tokens';
      readonly scheme: Scheme;
      readonly issue: Issue;
    }
  | { readonly kind: 'art'; readonly part: string }
  | { readonly kind: 'font'; readonly part: string }
  | {
      readonly kind: 'reference';
      readonly part: string;
      readonly value: string;
    };

function artIssues(skin: WorldSkin): SkinIssue[] {
  return (['pattern', 'ornament', 'divider', 'scenery'] as const)
    .filter((part) => {
      const art = skin[part];
      return !(
        art === undefined ||
        (isSafeArt(art.markup) &&
          art.width > 0 &&
          art.width <= 512 &&
          art.height > 0 &&
          art.height <= 512 &&
          art.opacity > 0 &&
          art.opacity <= 1)
      );
    })
    .map((part) => ({ kind: 'art', part }));
}

function fontIssues(skin: WorldSkin): SkinIssue[] {
  return (['display', 'numeral'] as const)
    .filter((part) => {
      const font = skin.font[part];
      return !(
        /^[a-z0-9-]+\.woff2$/.test(font.file) &&
        /^[A-Za-z0-9 ]+$/.test(font.family) &&
        /^[A-Za-z0-9 ,'-]+$/.test(font.fallback) &&
        Number.isInteger(font.weight / 100) &&
        font.weight >= 100 &&
        font.weight <= 900 &&
        (font.size === undefined ||
          (Number.isInteger(font.size) && font.size >= 50 && font.size <= 200))
      );
    })
    .map((part) => ({ kind: 'font', part }));
}

function referenceIssues(skin: WorldSkin): SkinIssue[] {
  const references: [string, string, boolean][] = [
    ['material', skin.dice.material, hasDiceSkin(skin.dice.material)],
    ['table', skin.dice.table, hasSurface(skin.dice.table)],
    ['sound', skin.sound, isSoundPackId(skin.sound)],
    ['effect', skin.effect, isEffectId(skin.effect)],
    [
      'motion',
      String(skin.motion),
      skin.motion === undefined ||
        (SKIN_MOTIONS as readonly string[]).includes(skin.motion),
    ],
  ];
  return references
    .filter(([, , known]) => !known)
    .map(([part, value]) => ({ kind: 'reference', part, value }));
}

/**
 * Everything wrong with a skin: an id that cannot be an attribute value, tokens that are missing, unsafe or below the
 * contrast minimums in either scheme (themeCheck.ts), artwork that is more than drawing, a font that is not a file of
 * ours, and references to a die material, table, sound pack, effect or motion that does not exist. Empty: show it.
 */
export function checkSkin(skin: WorldSkin): SkinIssue[] {
  const issues: SkinIssue[] = [];
  if (!isTokenName(skin.id) || skin.id === NO_SKIN)
    issues.push({ kind: 'id', value: skin.id });
  for (const scheme of SCHEMES) {
    const { ornament, glow } = skin.schemes[scheme];
    for (const [token, value] of [
      ['ornament', ornament],
      ['glow', glow],
    ] as const)
      if (!parseHex(value))
        issues.push({
          kind: 'tokens',
          scheme,
          issue: { kind: 'notHex', token, value },
        });
    for (const issue of checkTokens(skinTokens(skin, scheme)))
      issues.push({ kind: 'tokens', scheme, issue });
  }
  return [
    ...issues,
    ...artIssues(skin),
    ...fontIssues(skin),
    ...referenceIssues(skin),
  ];
}

/**
 * Themes from data to CSS, two ways. Built-in themes become one stylesheet, src/app/themes/tokens.css (generated; a
 * unit test fails when it is out of step and `npx vitest run -u` rewrites it), each rule keyed on the attributes the
 * head script sets: nothing to compute at runtime, part of the app's one cached stylesheet. A theme that exists only
 * on the device becomes a map of custom properties, set on an element's style at runtime.
 */

import { isSafeValue, isTokenName, resolveTokens } from './themeCheck';
import {
  accent as accentById,
  ACCENT_DEFINITIONS,
  theme as themeById,
  THEMES,
  type AccentDefinition,
  type Scheme,
  type ThemeDefinition,
  type TokenSet,
} from './themes';

const BASE = THEMES[0];
const DEFAULT_ACCENT = ACCENT_DEFINITIONS[0];

export function declarations(tokens: Readonly<Record<string, string>>): string {
  return Object.entries(tokens)
    .map(([name, value]) => `--${name}:${value};`)
    .join('');
}

/** The schemes a theme comes in, in a stable order. */
export function schemesOf(theme: ThemeDefinition): Scheme[] {
  return (['light', 'dark'] as const).filter(
    (scheme) => theme.schemes[scheme] !== undefined,
  );
}

/**
 * The stylesheet of the built-in themes and accents. The base theme in each scheme on `:root`/`[data-theme]` with the
 * default accent; every other theme on `[data-palette]` (with `[data-theme]` when it comes in both schemes); every other
 * accent on `[data-accent]`, its dark values under `[data-theme='dark']`. Theme rules never set accent tokens, so any
 * theme goes with any accent; the selectors match any element, so a preview carrying the attributes shows the real thing.
 */
export function themeStylesheet(
  themes: readonly ThemeDefinition[] = THEMES,
  accents: readonly AccentDefinition[] = ACCENT_DEFINITIONS,
): string {
  const [base, ...rest] = themes;
  const [defaultAccent, ...otherAccents] = accents;
  const rules: string[] = [];
  for (const scheme of schemesOf(base)) {
    const selector =
      scheme === 'light' ? ":root,[data-theme='light']" : "[data-theme='dark']";
    rules.push(
      `${selector}{color-scheme:${scheme};${declarations(
        resolveTokens(base.schemes[scheme]!, defaultAccent[scheme]),
      )}}`,
    );
  }
  for (const theme of rest) {
    const schemes = schemesOf(theme);
    for (const scheme of schemes) {
      const selector =
        schemes.length === 1
          ? `[data-palette='${theme.id}']`
          : `[data-palette='${theme.id}'][data-theme='${scheme}']`;
      rules.push(
        `${selector}{color-scheme:${scheme};${declarations(theme.schemes[scheme]!)}}`,
      );
    }
  }
  for (const accent of otherAccents) {
    rules.push(
      `[data-accent='${accent.id}']{${declarations({ ...accent.light, 'chart-highlight': accent.light.accent })}}`,
      `[data-theme='dark'][data-accent='${accent.id}']{${declarations({ ...accent.dark, 'chart-highlight': accent.dark.accent })}}`,
    );
  }
  // Screen only, and never under a world skin, which brings its own accent.
  for (const { id, lightFill } of accents)
    if (lightFill)
      rules.push(
        `@media screen{[data-theme='light'][data-accent='${id}']:not([data-skin]){${declarations(
          Object.fromEntries(
            Object.entries(lightFill).map(([name, value]) => [
              name.replace('accent', 'accent-fill'),
              value,
            ]),
          ),
        )}}}`,
      );
  rules.push(printRule());
  return rules.join('\n');
}

/**
 * What a page is printed in, whatever is on screen: Mono's light scheme with the ink accent, black on white, as a
 * printer has no dark page to put light text on and most print without background colours (the cheat sheet, issue
 * #58). Important, so it wins over every theme rule and over a device theme set on the element itself.
 */
export function printRule(
  theme: ThemeDefinition = themeById('mono'),
  accent: AccentDefinition = accentById('ink'),
): string {
  return `@media print{:root{color-scheme:light;${Object.entries(
    themeProperties(theme, 'light', accent),
  )
    .map(([name, value]) => `${name}:${value} !important;`)
    .join('')}}}`;
}

/**
 * The custom properties that put a theme on an element at runtime: the base theme's tokens completed by the theme's,
 * with the accent, for one scheme. Names and values that could break out of a style declaration are dropped.
 */
export function themeProperties(
  theme: ThemeDefinition,
  scheme: Scheme,
  accent: AccentDefinition = DEFAULT_ACCENT,
): Record<`--${string}`, string> {
  const own: TokenSet | undefined =
    theme.schemes[scheme] ?? Object.values(theme.schemes)[0];
  const tokens = resolveTokens(
    { ...BASE.schemes[scheme], ...own },
    accent[scheme],
  );
  return Object.fromEntries(
    Object.entries(tokens)
      .filter(([name, value]) => isTokenName(name) && isSafeValue(value))
      .map(([name, value]) => [`--${name}`, value]),
  );
}

/** Sets custom properties on an element (a theme made on the device), and returns how to take them off again. */
export function applyProperties(
  element: {
    style: Pick<CSSStyleDeclaration, 'setProperty' | 'removeProperty'>;
  },
  properties: Readonly<Record<string, string>>,
): () => void {
  const names = Object.keys(properties).filter(
    (name) => /^--[a-z][a-z0-9-]*$/.test(name) && isSafeValue(properties[name]),
  );
  for (const name of names) element.style.setProperty(name, properties[name]);
  return () => {
    for (const name of names) element.style.removeProperty(name);
  };
}

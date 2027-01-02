import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { checkTokens, contrast, resolveTokens } from './themeCheck';
import { schemesOf } from './themeCss';
import {
  ACCENT_DEFINITIONS,
  THEMES,
  type AccentDefinition,
  type ThemeDefinition,
} from './themes';

/** Every look someone can pick: each theme in each scheme it comes in, with each accent. */
const LOOKS = THEMES.flatMap((theme) =>
  schemesOf(theme).flatMap((scheme) =>
    ACCENT_DEFINITIONS.map((accent) => ({
      title: `${theme.id} ${scheme} with ${accent.id}`,
      tokens: resolveTokens(
        (theme as ThemeDefinition).schemes[scheme]!,
        accent[scheme],
      ),
    })),
  ),
);

describe('the looks', () => {
  it('are every theme in its schemes with every accent', () => {
    // Graphite and Mono come in both schemes, Midnight, Aurora and Porcelain in one: 7 × 7 accents.
    expect(LOOKS).toHaveLength(7 * ACCENT_DEFINITIONS.length);
  });

  // WCAG 4.5:1 for text on every surface it sits on, 3:1 for control edges, focus rings and chart marks.
  it.each(LOOKS)('$title clears every contrast minimum', ({ tokens }) => {
    expect(checkTokens(tokens)).toEqual([]);
  });

  it('keep the text on a brighter button fill readable, hovered too', () => {
    const fills = (ACCENT_DEFINITIONS as readonly AccentDefinition[]).flatMap(
      ({ lightFill }) => lightFill ?? [],
    );
    expect(fills).toHaveLength(1);
    for (const fill of fills)
      for (const ground of [fill.accent, fill['accent-hover']])
        expect(
          contrast(fill['accent-foreground'], ground),
        ).toBeGreaterThanOrEqual(4.5);
  });
});

describe('contrast', () => {
  it('matches the WCAG reference values', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrast('#ffffff', '#ffffff')).toBe(1);
    expect(contrast('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
  });
});

describe('browser chrome', () => {
  const read = (path: string) =>
    readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
  const [graphite] = THEMES;

  it('paints the address bar and splash screen in the page background', () => {
    const layout = read('../app/layout.tsx');
    expect(layout).toContain(
      `{ media: '(prefers-color-scheme: light)', color: '${graphite.schemes.light.background}' }`,
    );
    expect(layout).toContain(
      `{ media: '(prefers-color-scheme: dark)', color: '${graphite.schemes.dark.background}' }`,
    );
    const manifest = JSON.parse(read('../../public/site.webmanifest')) as {
      background_color: string;
      theme_color: string;
    };
    expect(manifest.background_color).toBe(graphite.schemes.dark.background);
    expect(manifest.theme_color).toBe(graphite.schemes.dark.background);
  });
});

describe('theme stylesheets', () => {
  const themesDirectory = new URL('../app/themes/', import.meta.url);
  const globals = readFileSync(
    fileURLToPath(new URL('../app/globals.css', import.meta.url)),
    'utf8',
  );

  it('leave the tokens to the registry: no hand-written stylesheet sets a colour token', () => {
    const extra = THEMES.map((theme) => theme.id).filter((id) =>
      globals.includes(`@import './themes/${id}.css'`),
    );
    for (const source of [
      globals,
      ...extra.map((id) =>
        readFileSync(
          fileURLToPath(new URL(`${id}.css`, themesDirectory)),
          'utf8',
        ),
      ),
    ])
      expect(source).not.toMatch(
        /--(background|foreground|card|muted|accent|border|danger):\s*#/,
      );
  });

  it("scope every rule of a theme's own stylesheet to that theme", () => {
    for (const theme of THEMES) {
      if (!globals.includes(`@import './themes/${theme.id}.css'`)) continue;
      const css = readFileSync(
        fileURLToPath(new URL(`${theme.id}.css`, themesDirectory)),
        'utf8',
      ).replace(/\/\*[\s\S]*?\*\//g, '');
      const selectors = [...css.matchAll(/(^|\})\s*([^{}@]+?)\s*\{/g)]
        .map((match) => match[2].trim())
        .filter((selector) => !/^(from|to|\d+%)$/.test(selector));
      expect(selectors.length).toBeGreaterThan(0);
      for (const selector of selectors)
        for (const part of selector.split(','))
          expect(part).toContain(`[data-palette='${theme.id}']`);
    }
  });
});

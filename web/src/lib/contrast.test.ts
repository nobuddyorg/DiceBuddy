import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/** The theme tokens as globals.css declares them, so the palette is checked where it is defined. */
const css = readFileSync(
  fileURLToPath(new URL('../app/globals.css', import.meta.url)),
  'utf8',
);

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`no ${selector} block in globals.css`);
  const body = css.slice(start, css.indexOf('}', start));
  return Object.fromEntries(
    [...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map(
      ([, name, value]) => [name, value.toLowerCase()],
    ),
  );
}

/** WCAG 2.x relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const channel = (offset: number) => {
    const c = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const SURFACES = ['background', 'card', 'muted'] as const;

/** Text the app sets on these surfaces: 4.5:1 (WCAG 1.4.3). */
const TEXT: readonly (readonly [string, string])[] = [
  ...['foreground', 'muted-foreground', 'accent', 'danger'].flatMap((text) =>
    SURFACES.map((surface) => [text, surface] as const),
  ),
  ['accent-foreground', 'accent'],
  ['accent-foreground', 'accent-hover'],
  // A selected segment or chip is the page inverted.
  ['background', 'foreground'],
];

/** Control edges, focus rings, the switch thumb and chart marks: 3:1 (WCAG 1.4.11). */
const NON_TEXT: readonly (readonly [string, string])[] = [
  ...['control-border', 'accent'].flatMap((edge) =>
    SURFACES.map((surface) => [edge, surface] as const),
  ),
  ...[
    'chart-bar',
    'chart-highlight',
    'chart-expected',
    'series-1',
    'series-2',
    'series-3',
    'series-4',
    'series-5',
    'series-6',
  ].map((mark) => [mark, 'card'] as const),
];

const THEMES = {
  light: tokens(':root'),
  dark: tokens("[data-theme='dark']"),
};

describe.each(Object.entries(THEMES))('the %s theme', (_, palette) => {
  it('declares every token it is checked for', () => {
    for (const [a, b] of [...TEXT, ...NON_TEXT]) {
      expect(palette[a], a).toMatch(/^#[0-9a-f]{6}$/);
      expect(palette[b], b).toMatch(/^#[0-9a-f]{6}$/);
    }
  });

  it.each(TEXT)('%s on %s reaches 4.5:1', (text, surface) => {
    expect(contrast(palette[text], palette[surface])).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it.each(NON_TEXT)('%s on %s reaches 3:1', (mark, surface) => {
    expect(contrast(palette[mark], palette[surface])).toBeGreaterThanOrEqual(3);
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

  it('paints the address bar and splash screen in the page background', () => {
    const layout = read('../app/layout.tsx');
    expect(layout).toContain(
      `{ media: '(prefers-color-scheme: light)', color: '${THEMES.light.background}' }`,
    );
    expect(layout).toContain(
      `{ media: '(prefers-color-scheme: dark)', color: '${THEMES.dark.background}' }`,
    );
    const manifest = JSON.parse(read('../../public/site.webmanifest')) as {
      background_color: string;
      theme_color: string;
    };
    expect(manifest.background_color).toBe(THEMES.dark.background);
    expect(manifest.theme_color).toBe(THEMES.dark.background);
  });
});

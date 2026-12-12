import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { checkTokens, contrast } from './themeCheck';
import {
  artUrl,
  checkSkin,
  cursorUrl,
  encodeSvg,
  EXTREME_PATTERN,
  extremePattern,
  fontFaceCss,
  fontFaceRule,
  fontLoads,
  fontStack,
  isSafeArt,
  MIST,
  mixHex,
  sceneryShade,
  SHADOW,
  SKIN_FONT_DIRECTORY,
  skinStylesheet,
  skinTokens,
  textureBudget,
} from './skinCss';
import { THEMES } from './themes';
import { WORLD_SKINS, type SkinArt, type WorldSkin } from './worldSkins';

const [DWARF, ELVEN, DRAGON, COSMIC, WESTERN] = WORLD_SKINS;
const SCHEMES = ['light', 'dark'] as const;

/** The declarations of one rule of a stylesheet, by its exact selector. */
function rule(css: string, selector: string): Record<string, string> {
  const line = css.split('\n').find((text) => text.startsWith(`${selector}{`));
  if (!line) throw new Error(`no rule for ${selector}`);
  return Object.fromEntries(
    line
      .slice(selector.length + 1, -1)
      .split(';')
      .filter(Boolean)
      .map((declaration) => {
        const colon = declaration.indexOf(':');
        return [declaration.slice(0, colon), declaration.slice(colon + 1)];
      }),
  );
}

/** A built-in skin with some of its parts changed, as a skin made on the device might be. */
function variant(changes: Record<string, unknown>): WorldSkin {
  return { ...DWARF, ...changes };
}

const ART: SkinArt = {
  width: 10,
  height: 20,
  opacity: 0.5,
  markup: "<path d='M0 0h10'/>",
};

describe('skinStylesheet', () => {
  it('is what src/app/themes/skins.css holds (regenerate with `npx vitest run -u`)', async () => {
    await expect(
      `/* Generated from src/appearance/worldSkins.ts by src/appearance/skinCss.test.ts: edit the registry, then run \`npx vitest run -u\`. */\n${skinStylesheet()}\n`,
    ).toMatchFileSnapshot('../app/themes/skins.css');
  });

  it('keys every skin on skin and scheme, one rule each, with its tokens', () => {
    const css = skinStylesheet();
    expect(css.split('\n')).toHaveLength(WORLD_SKINS.length * 2);
    for (const skin of WORLD_SKINS)
      for (const scheme of SCHEMES) {
        const declared = rule(
          css,
          `[data-skin='${skin.id}'][data-theme='${scheme}']`,
        );
        expect(declared['color-scheme']).toBe(scheme);
        expect(declared['--background']).toBe(skin.schemes[scheme].background);
        expect(declared['--accent']).toBe(skin.schemes[scheme].accent);
      }
    expect(skinStylesheet([ELVEN])).toBe(
      [
        `[data-skin='elven'][data-theme='light']{color-scheme:light;`,
        `[data-skin='elven'][data-theme='dark']{color-scheme:dark;`,
      ]
        .map((start, index) =>
          index === 0
            ? `${start}${Object.entries(skinTokens(ELVEN, 'light'))
                .map(([name, value]) => `--${name}:${value};`)
                .join('')}}`
            : `${start}${Object.entries(skinTokens(ELVEN, 'dark'))
                .map(([name, value]) => `--${name}:${value};`)
                .join('')}}`,
        )
        .join('\n'),
    );
  });
});

describe('every skin', () => {
  // WCAG 4.5:1 for text on every surface it sits on, 3:1 for control edges, focus rings and chart marks.
  for (const skin of WORLD_SKINS)
    for (const scheme of SCHEMES)
      it(`${skin.id} in ${scheme} clears every contrast minimum and passes the check`, () => {
        expect(checkTokens(skinTokens(skin, scheme))).toEqual([]);
        expect(checkSkin(skin)).toEqual([]);
      });

  it('keeps its artwork faint behind text: the pattern is a whisper, the ornaments a little stronger', () => {
    for (const skin of WORLD_SKINS) {
      expect(skin.pattern.opacity).toBeLessThanOrEqual(0.2);
      expect(skin.ornament.opacity).toBeLessThanOrEqual(0.8);
    }
  });

  it('draws its artwork in a colour that stands apart from the page, but not as strongly as text', () => {
    for (const skin of WORLD_SKINS)
      for (const scheme of SCHEMES) {
        const colours = skin.schemes[scheme];
        const ratio = contrast(colours.ornament, colours.background);
        expect(ratio).toBeGreaterThan(1.5);
        expect(ratio).toBeLessThan(
          contrast(colours.foreground, colours.background),
        );
      }
  });

  it('ships its font files, with their licences, where the @font-face rules point', () => {
    const fonts = new URL('../../public/skins/fonts/', import.meta.url);
    for (const skin of WORLD_SKINS)
      for (const font of [skin.font.display, skin.font.numeral]) {
        expect(existsSync(fileURLToPath(new URL(font.file, fonts)))).toBe(true);
        const licence = font.file.replace(/-latin-.*$/, '');
        expect(
          readFileSync(
            fileURLToPath(new URL(`OFL-${licence}.txt`, fonts)),
            'utf8',
          ),
        ).toContain('SIL Open Font License, Version 1.1');
      }
  });
});

describe('encodeSvg', () => {
  it('percent-encodes whatever could end the string, the declaration or the rule, or open a comment', () => {
    expect(encodeSvg('<a b="c">%#{};*\\</a>')).toBe(
      "%3Ca b='c'%3E%25%23%7B%7D%3B%2A%5C%3C/a%3E",
    );
  });

  it('folds runs of white space into one space and keeps the rest as it is', () => {
    expect(encodeSvg('a \n\t b/c:d,e(f)')).toBe('a b/c:d,e(f)');
  });
});

describe('artUrl', () => {
  it('wraps the markup in an SVG of its size, in the colour and at the opacity given', () => {
    expect(artUrl(ART, '#123456')).toBe(
      `url("data:image/svg+xml,${encodeSvg(
        "<svg xmlns='http://www.w3.org/2000/svg' width='10' height='20' viewBox='0 0 10 20' color='#123456'><g opacity='0.5'><path d='M0 0h10'/></g></svg>",
      )}")`,
    );
  });

  it('turns it half round about its centre for the opposite corner', () => {
    expect(artUrl(ART, '#123456', true)).toBe(
      `url("data:image/svg+xml,${encodeSvg(
        "<svg xmlns='http://www.w3.org/2000/svg' width='10' height='20' viewBox='0 0 10 20' color='#123456'><g opacity='0.5'><g transform='rotate(180 5 10)'><path d='M0 0h10'/></g></g></svg>",
      )}")`,
    );
  });
});

describe('skinTokens', () => {
  it('completes the base theme with the colours, light, type and artwork of the skin', () => {
    const tokens = skinTokens(WESTERN, 'light');
    const base = THEMES[0].schemes.light;
    const colours = WESTERN.schemes.light;
    expect(tokens).toEqual({
      ...base,
      background: colours.background,
      foreground: colours.foreground,
      card: colours.card,
      muted: colours.muted,
      'muted-foreground': colours['muted-foreground'],
      border: colours.border,
      'control-border': colours['control-border'],
      danger: colours.danger,
      'chart-bar': colours['chart-bar'],
      'chart-expected': colours.foreground,
      'radius-card': '0.25rem',
      'card-shadow': `${base['card-shadow']}, 0 0 28px -20px color-mix(in oklab, var(--skin-glow) 25%, transparent)`,
      ambient: WESTERN.ambient,
      'skin-glow': colours.glow,
      'accent-glow': 'color-mix(in oklab, var(--accent) 55%, transparent)',
      pattern: artUrl(WESTERN.pattern, colours.ornament),
      'card-ornament': `${artUrl(WESTERN.ornament, colours.ornament)}, ${artUrl(WESTERN.ornament, colours.ornament, true)}`,
      'heading-ornament': artUrl(WESTERN.divider, colours.ornament),
      'divider-width': '168px',
      'divider-height': '16px',
      'font-display': "'Rye', Rockwell, 'Courier New', Georgia, serif",
      'font-numeral': "'Rye', Rockwell, 'Courier New', Georgia, serif",
      'heading-case': 'uppercase',
      'heading-tracking': '0.04em',
      'skin-ornament': colours.ornament,
      'pattern-strong': artUrl(
        { ...WESTERN.pattern, opacity: 0.15 },
        colours.ornament,
      ),
      scenery: artUrl({ ...WESTERN.scenery, opacity: 0.7 }, '#ffffff'),
      vignette:
        'radial-gradient(130% 95% at 50% 30%, transparent 55%, rgb(255 255 255 / 0.55))',
      cursor: cursorUrl(colours),
      accent: colours.accent,
      'accent-hover': colours['accent-hover'],
      'accent-foreground': colours['accent-foreground'],
      'chart-highlight': colours.accent,
    });
  });

  it('lights the dark scheme from the skin: a glowing top edge and a stronger halo', () => {
    const tokens = skinTokens(DRAGON, 'dark');
    expect(tokens.highlight).toBe(
      'color-mix(in oklab, var(--skin-glow) 10%, transparent)',
    );
    expect(tokens['card-shadow']).toBe(
      `${THEMES[0].schemes.dark['card-shadow']}, 0 0 28px -20px color-mix(in oklab, var(--skin-glow) 40%, transparent)`,
    );
    expect(skinTokens(DRAGON, 'light').highlight).toBe(
      THEMES[0].schemes.light.highlight,
    );
  });

  it('shades the scenery and vignette into the dark under light text, and leaves out scenery a skin has none of', () => {
    const tokens = skinTokens(DRAGON, 'dark');
    expect(tokens.scenery).toBe(
      artUrl({ ...DRAGON.scenery, opacity: 0.6 }, '#000000'),
    );
    expect(tokens.vignette).toBe(
      'radial-gradient(130% 95% at 50% 30%, transparent 55%, rgb(0 0 0 / 0.5))',
    );
    expect(skinTokens(variant({ scenery: undefined }), 'dark').scenery).toBe(
      'none',
    );
  });

  it('sets headings as written where the skin does not ask for capitals', () => {
    expect(skinTokens(COSMIC, 'dark')['heading-case']).toBe('none');
    expect(skinTokens(COSMIC, 'dark')['font-numeral']).not.toBe(
      skinTokens(COSMIC, 'dark')['font-display'],
    );
  });
});

describe('fonts', () => {
  it('stack a family before its fallbacks', () => {
    expect(fontStack(DWARF.font.display)).toBe(
      "'Cinzel', 'Trajan Pro', Georgia, serif",
    );
  });

  it('declare each file once, under the base path, shown at once and swapped in when it arrives', () => {
    expect(SKIN_FONT_DIRECTORY).toBe('/skins/fonts/');
    expect(fontFaceCss(DWARF, '/DiceBuddy')).toBe(
      "@font-face{font-family:'Cinzel';src:url('/DiceBuddy/skins/fonts/cinzel-latin-700-normal.woff2') format('woff2');font-weight:700;font-style:normal;font-display:swap}",
    );
    expect(fontFaceCss(COSMIC, '')).toBe(
      [
        "@font-face{font-family:'IM Fell English';src:url('/skins/fonts/im-fell-english-latin-400-normal.woff2') format('woff2');font-weight:400;font-style:normal;font-display:swap;size-adjust:106%}",
        "@font-face{font-family:'Cormorant Garamond';src:url('/skins/fonts/cormorant-garamond-latin-600-normal.woff2') format('woff2');font-weight:600;font-style:normal;font-display:swap;font-feature-settings:'lnum';size-adjust:112%}",
      ].join('\n'),
    );
    // One font alone: what the skin editor puts on the page for its font tiles.
    expect(fontFaceRule(DWARF.font.display, '/B')).toBe(
      "@font-face{font-family:'Cinzel';src:url('/B/skins/fonts/cinzel-latin-700-normal.woff2') format('woff2');font-weight:700;font-style:normal;font-display:swap}",
    );
  });

  it('name every file to load when a skin is chosen', () => {
    expect(fontLoads(DWARF)).toEqual(["normal 700 1em 'Cinzel'"]);
    expect(fontLoads(COSMIC)).toEqual([
      "normal 400 1em 'IM Fell English'",
      "normal 600 1em 'Cormorant Garamond'",
    ]);
    expect(
      Object.fromEntries(WORLD_SKINS.map((skin) => [skin.id, fontLoads(skin)])),
    ).toEqual({
      dwarf: ["normal 700 1em 'Cinzel'"],
      elven: ["normal 600 1em 'Cormorant Garamond'"],
      dragon: ["normal 600 1em 'Grenze Gotisch'"],
      'cosmic-horror': [
        "normal 400 1em 'IM Fell English'",
        "normal 600 1em 'Cormorant Garamond'",
      ],
      western: ["normal 400 1em 'Rye'"],
      ocean: [
        "normal 400 1em 'Marcellus'",
        "normal 600 1em 'Cormorant Garamond'",
      ],
      desert: ["normal 600 1em 'El Messiri'"],
      cyberpunk: ["normal 600 1em 'Oxanium'"],
      arcane: ["normal 400 1em 'Metamorphous'"],
    });
  });

  it('come with fallbacks fit for each world', () => {
    expect(
      WORLD_SKINS.map((skin) => [
        fontStack(skin.font.display),
        fontStack(skin.font.numeral),
      ]),
    ).toEqual([
      [
        "'Cinzel', 'Trajan Pro', Georgia, serif",
        "'Cinzel', 'Trajan Pro', Georgia, serif",
      ],
      [
        "'Cormorant Garamond', Garamond, 'Palatino Linotype', Georgia, serif",
        "'Cormorant Garamond', Garamond, 'Palatino Linotype', Georgia, serif",
      ],
      [
        "'Grenze Gotisch', 'Old English Text MT', Georgia, serif",
        "'Grenze Gotisch', 'Old English Text MT', Georgia, serif",
      ],
      [
        "'IM Fell English', 'Iowan Old Style', 'Palatino Linotype', Georgia, serif",
        "'Cormorant Garamond', Garamond, 'Palatino Linotype', Georgia, serif",
      ],
      [
        "'Rye', Rockwell, 'Courier New', Georgia, serif",
        "'Rye', Rockwell, 'Courier New', Georgia, serif",
      ],
      [
        "'Marcellus', Optima, Candara, 'Palatino Linotype', Georgia, serif",
        "'Cormorant Garamond', Garamond, 'Palatino Linotype', Georgia, serif",
      ],
      [
        "'El Messiri', Optima, Candara, 'Palatino Linotype', Georgia, serif",
        "'El Messiri', Optima, Candara, 'Palatino Linotype', Georgia, serif",
      ],
      [
        "'Oxanium', Eurostile, 'Bank Gothic', 'Arial Narrow', sans-serif",
        "'Oxanium', Eurostile, 'Bank Gothic', 'Arial Narrow', sans-serif",
      ],
      [
        "'Metamorphous', 'Palatino Linotype', 'Book Antiqua', Georgia, serif",
        "'Metamorphous', 'Palatino Linotype', 'Book Antiqua', Georgia, serif",
      ],
    ]);
  });
});

describe('isSafeArt', () => {
  it('takes shapes and groups with geometry and paint, in single quotes', () => {
    expect(
      isSafeArt(
        [
          "<g transform='rotate(4)' opacity='0.5' fill-opacity='1' stroke-opacity='1'>",
          "<path d='M0 0' fill='none' stroke='currentColor' stroke-width='1' stroke-linecap='round' stroke-linejoin='round' stroke-dasharray='1 2'/>",
          "<circle cx='1' cy='1' r='1'/><ellipse cx='1' cy='1' rx='1' ry='2'/>",
          "<rect x='0' y='0' width='1' height='1'/><line x1='0' y1='0' x2='1' y2='1'/>",
          "<polyline points='0 0 1 1'/><polygon points='0 0 1 1 2 0'></polygon>",
          '</g>',
        ].join(' '),
      ),
    ).toBe(true);
    expect(isSafeArt('')).toBe(true);
    expect(isSafeArt("<path d='M0 0' />")).toBe(true);
    expect(isSafeArt("<path  d='M0 0'\n fill='none'/>")).toBe(true);
    expect(isSafeArt("<path fill-rule='evenodd' d='M0 0'/>")).toBe(true);
  });

  it('refuses anything else: other elements, attributes, references, text, entities, double quotes', () => {
    for (const markup of [
      '<script>alert(1)</script>',
      "<image href='x.png'/>",
      "<use href='#a'/>",
      "<foreignObject width='1'/>",
      "<path onload='x()'/>",
      "<path style='fill:red'/>",
      "<path fill='url(#g)'/>",
      "<path fill='URL(#g)'/>",
      "<path d='M0 0'/>text",
      "<path d='M0 0'/> &amp;",
      '<path d="M0 0"/>',
      "<path d='M0 0 &lt;'/>",
      '<Path/>',
    ])
      expect({ markup, safe: isSafeArt(markup) }).toEqual({
        markup,
        safe: false,
      });
  });
});

describe('checkSkin', () => {
  it('finds nothing wrong with a built-in skin', () => {
    for (const skin of WORLD_SKINS) expect(checkSkin(skin)).toEqual([]);
  });

  it('refuses an id that cannot be an attribute value, and none', () => {
    for (const id of ['none', 'Dwarf', 'a b', "x']", ''])
      expect(checkSkin(variant({ id }))).toEqual([{ kind: 'id', value: id }]);
  });

  it('reports colours that are no colours, and text that is too faint, per scheme', () => {
    const issues = checkSkin(
      variant({
        schemes: {
          light: {
            ...DWARF.schemes.light,
            ornament: 'brown',
            glow: '#ff8a3',
            'muted-foreground': '#cccccc',
          },
          dark: DWARF.schemes.dark,
        },
      }),
    );
    expect(issues.slice(0, 2)).toEqual([
      {
        kind: 'tokens',
        scheme: 'light',
        issue: { kind: 'notHex', token: 'ornament', value: 'brown' },
      },
      {
        kind: 'tokens',
        scheme: 'light',
        issue: { kind: 'notHex', token: 'glow', value: '#ff8a3' },
      },
    ]);
    expect(issues.slice(2).length).toBeGreaterThan(0);
    for (const issue of issues.slice(2))
      expect(issue).toMatchObject({
        kind: 'tokens',
        scheme: 'light',
        issue: { kind: 'contrast', token: 'muted-foreground' },
      });
    expect(
      checkSkin(
        variant({
          schemes: {
            light: DWARF.schemes.light,
            dark: { ...DWARF.schemes.dark, glow: 'orange' },
          },
        }),
      ),
    ).toEqual([
      {
        kind: 'tokens',
        scheme: 'dark',
        issue: { kind: 'notHex', token: 'glow', value: 'orange' },
      },
    ]);
  });

  it('reports a value that could break out of its declaration', () => {
    expect(checkSkin(variant({ radius: '1rem;}body{display:none' }))).toEqual([
      {
        kind: 'tokens',
        scheme: 'light',
        issue: {
          kind: 'unsafe',
          token: 'radius-card',
          value: '1rem;}body{display:none',
        },
      },
      {
        kind: 'tokens',
        scheme: 'dark',
        issue: {
          kind: 'unsafe',
          token: 'radius-card',
          value: '1rem;}body{display:none',
        },
      },
    ]);
  });

  it('reports artwork that is more than drawing, or out of size and opacity', () => {
    const art = (changes: Partial<SkinArt>) =>
      checkSkin(variant({ ornament: { ...DWARF.ornament, ...changes } }));
    expect(art({ markup: '<script/>' })).toEqual([
      { kind: 'art', part: 'ornament' },
    ]);
    for (const changes of [
      { width: 0 },
      { width: 513 },
      { height: 0 },
      { height: 513 },
      { opacity: 0 },
      { opacity: 1.01 },
    ])
      expect(art(changes)).toEqual([{ kind: 'art', part: 'ornament' }]);
    for (const changes of [
      { width: 512, height: 512, opacity: 1 },
      { width: 0.5, height: 0.5, opacity: 0.01 },
    ])
      expect(art(changes)).toEqual([]);
    expect(
      checkSkin(
        variant({
          pattern: { ...DWARF.pattern, markup: 'x' },
          divider: { ...DWARF.divider, markup: 'y' },
        }),
      ),
    ).toEqual([
      { kind: 'art', part: 'pattern' },
      { kind: 'art', part: 'divider' },
    ]);
    // Scenery is for going all the way: a skin may have none, but what it has is drawing too.
    expect(checkSkin(variant({ scenery: undefined }))).toEqual([]);
    expect(
      checkSkin(variant({ scenery: { ...DWARF.scenery, width: 600 } })),
    ).toEqual([{ kind: 'art', part: 'scenery' }]);
  });

  it('reports a font that is not one of our files, or a weight that does not exist', () => {
    const font = (changes: Record<string, unknown>) =>
      checkSkin(
        variant({
          font: {
            ...DWARF.font,
            numeral: { ...DWARF.font.numeral, ...changes },
          },
        }),
      );
    for (const changes of [
      { file: 'https://cdn.example/font.woff2' },
      { file: '../x.woff2' },
      { file: 'cinzel.woff' },
      { file: 'x.woff2 ' },
      { family: "Cinzel'" },
      { family: 'Cinzel!' },
      { family: '!Cinzel' },
      { fallback: 'serif!' },
      { fallback: '!serif' },
      { fallback: 'serif)' },
      { weight: 650 },
      { weight: 0 },
      { weight: 1000 },
      { size: 49 },
      { size: 201 },
      { size: 100.5 },
    ])
      expect({ changes, issues: font(changes) }).toEqual({
        changes,
        issues: [{ kind: 'font', part: 'numeral' }],
      });
    for (const changes of [
      { weight: 100 },
      { weight: 900 },
      { size: 50 },
      { size: 200 },
      { size: undefined },
    ])
      expect(font(changes)).toEqual([]);
    expect(
      checkSkin(
        variant({
          font: {
            ...DWARF.font,
            display: { ...DWARF.font.display, file: 'x' },
          },
        }),
      ),
    ).toEqual([{ kind: 'font', part: 'display' }]);
  });

  it('reports a die material, table, sound pack, effect or motion that does not exist', () => {
    expect(
      checkSkin(
        variant({
          dice: { material: 'jade', table: 'velvet' },
          sound: 'kazoo',
          effect: 'fireworks',
          motion: 'blizzard',
        }),
      ),
    ).toEqual([
      { kind: 'reference', part: 'material', value: 'jade' },
      { kind: 'reference', part: 'table', value: 'velvet' },
      { kind: 'reference', part: 'sound', value: 'kazoo' },
      { kind: 'reference', part: 'effect', value: 'fireworks' },
      { kind: 'reference', part: 'motion', value: 'blizzard' },
    ]);
    expect(checkSkin(variant({ motion: undefined }))).toEqual([]);
    expect(
      checkSkin(variant({ dice: { material: 'glass', table: 'none' } })),
    ).toEqual([]);
  });
});

describe('turned all the way up', () => {
  it('mixes colours as the browser lays a translucent one over another', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#102030', '#ffffff', 0)).toBe('#102030');
    expect(mixHex('#102030', '#405060', 1)).toBe('#405060');
    expect(mixHex('#ff0000', '#0000ff', 0.25)).toBe('#bf0040');
  });

  it('lets as much texture lie over the page as leaves every text on it at 4.5:1', () => {
    expect(
      WORLD_SKINS.map((skin) =>
        SCHEMES.map((scheme) => textureBudget(skin.schemes[scheme], 1)),
      ),
    ).toEqual([
      [0.18, 0.26],
      [0.23, 0.29],
      [0.24, 0.44],
      [0.3, 0.33],
      [0.15, 0.33],
      [0.3, 0.45],
      [0.13, 0.33],
      [0.25, 0.25],
      [0.3, 0.4],
    ]);
    const colours = DWARF.schemes.dark;
    // No more than asked for, in hundredths.
    expect(textureBudget(colours, 0.123)).toBe(0.12);
    expect(textureBudget(colours, 0)).toBe(0);
    // Artwork in the page's own colour never costs contrast.
    expect(
      textureBudget({ ...colours, ornament: colours.background }, 0.9),
    ).toBe(0.9);
    // None where even the bare page fails, and none for colours that are no colours.
    expect(
      textureBudget({ ...colours, foreground: colours.background }, 0.5),
    ).toBe(0);
    for (const token of [
      'background',
      'ornament',
      'foreground',
      'muted-foreground',
      'accent',
      'danger',
    ] as const)
      expect(textureBudget({ ...colours, [token]: 'red' }, 0.5)).toBe(0);
  });

  it('keeps every skin’s own pattern within that budget, so its faint lines never cost a word its contrast', () => {
    for (const skin of WORLD_SKINS)
      for (const scheme of SCHEMES)
        expect(textureBudget(skin.schemes[scheme], skin.pattern.opacity)).toBe(
          skin.pattern.opacity,
        );
  });

  it('draws the pattern stronger, as far as the budget lets it and never fainter than without', () => {
    expect(EXTREME_PATTERN).toBe(1.6);
    expect(
      WORLD_SKINS.map((skin) =>
        SCHEMES.map((scheme) => extremePattern(skin, scheme)),
      ),
    ).toEqual([
      [0.18, 0.18],
      [0.22, 0.22],
      [0.22, 0.22],
      [0.29, 0.29],
      [0.15, 0.19],
      [0.21, 0.21],
      [0.13, 0.18],
      [0.21, 0.21],
      [0.21, 0.21],
    ]);
    // A scheme with no room left keeps its pattern as it is.
    const tight = variant({
      schemes: {
        light: DWARF.schemes.light,
        dark: { ...DWARF.schemes.dark, foreground: '#5a4d40' },
      },
    });
    expect(extremePattern(tight, 'dark')).toBe(DWARF.pattern.opacity);
    // At most all of it, however strong the pattern already is.
    const solid = variant({
      pattern: { ...DWARF.pattern, opacity: 0.9 },
      schemes: {
        light: DWARF.schemes.light,
        dark: {
          ...DWARF.schemes.dark,
          ornament: DWARF.schemes.dark.background,
        },
      },
    });
    expect(extremePattern(solid, 'dark')).toBe(1);
  });

  it('shades scenery away from the text: into the dark under light text, into the light under dark text', () => {
    expect(SHADOW).toEqual({
      colour: '#000000',
      opacity: 0.6,
      edge: 'rgb(0 0 0 / 0.5)',
    });
    expect(MIST).toEqual({
      colour: '#ffffff',
      opacity: 0.7,
      edge: 'rgb(255 255 255 / 0.55)',
    });
    for (const skin of WORLD_SKINS) {
      expect(sceneryShade(skin.schemes.light)).toBe(MIST);
      expect(sceneryShade(skin.schemes.dark)).toBe(SHADOW);
    }
    const dark = DWARF.schemes.dark;
    expect(sceneryShade({ ...dark, foreground: dark.background })).toBe(MIST);
    expect(sceneryShade({ ...dark, foreground: 'white' })).toBe(MIST);
    expect(sceneryShade({ ...dark, background: 'black' })).toBe(MIST);
  });

  it('only ever adds contrast with its scenery: every text on the page stays on the far side of it', () => {
    for (const skin of WORLD_SKINS)
      for (const scheme of SCHEMES) {
        const colours = skin.schemes[scheme];
        const shade = sceneryShade(colours);
        const under = mixHex(colours.background, shade.colour, shade.opacity);
        for (const text of [
          'foreground',
          'muted-foreground',
          'accent',
          'danger',
        ] as const)
          expect(contrast(colours[text], under)).toBeGreaterThan(
            contrast(colours[text], colours.background),
          );
      }
  });

  it('points with an arrow in the accent, edged in the text colour', () => {
    const colours = WESTERN.schemes.dark;
    expect(cursorUrl(colours)).toBe(
      artUrl(
        {
          width: 24,
          height: 24,
          opacity: 1,
          markup: `<path fill='currentColor' stroke='${colours.foreground}' stroke-width='1.5' stroke-linejoin='round' d='M4 2l14 9.5-6.5 1.5 3.8 7.2-2.8 1.5-3.8-7.3L4 19z'/>`,
        },
        colours.accent,
      ),
    );
  });
});

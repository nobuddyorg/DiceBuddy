import { describe, expect, it } from 'vitest';

import {
  checkCustomSkin,
  cleanName,
  COLOUR_TOKENS,
  copySkin,
  customSkinStylesheet,
  DEFAULT_SCRIM,
  FONT_IDS,
  NAME_LENGTH,
  NO_ART,
  parseCustomSkin,
  recipeOf,
  SKIN_MATERIALS,
  SKIN_TABLES,
  skinPageCss,
  toWorldSkin,
  type CustomSkin,
} from './customSkin';
import { checkSkin, fontFaceCss, skinStylesheet } from './skinCss';
import { fitToImage } from './skinColours';
import { FONT_FILES, WORLD_SKINS, type SkinColours } from './worldSkins';

const [DWARF, ELVEN, , COSMIC, WESTERN] = WORLD_SKINS;

const mine = (overrides: Partial<CustomSkin> = {}): CustomSkin => ({
  ...copySkin(DWARF, 'my-abc', 'Mine'),
  ...overrides,
});

describe('what a skin of ones own can be made of', () => {
  it('is the bundled fonts, every die material and table, the colours of a scheme', () => {
    expect(FONT_IDS).toEqual([
      'cinzel',
      'cormorant',
      'grenze',
      'fell',
      'rye',
      'marcellus',
      'messiri',
      'oxanium',
      'metamorphous',
    ]);
    expect(SKIN_MATERIALS).toEqual([
      'auto',
      'graphite',
      'ivory',
      'glass',
      'metal',
      'resin',
      'runestone',
      'moonstone',
      'dragonscale',
      'abyssal',
      'oak',
      'nacre',
      'lapis',
      'neon',
      'amethyst',
    ]);
    expect(SKIN_TABLES).toEqual([
      'none',
      'mat',
      'slate',
      'wood',
      'sand',
      'sandstone',
      'circuit',
      'starcloth',
    ]);
    expect(COLOUR_TOKENS).toEqual(Object.keys(DWARF.schemes.light));
    expect(NO_ART).toBe('none');
    expect(NAME_LENGTH).toBe(40);
    expect(DEFAULT_SCRIM).toBe(0.7);
  });
});

describe('copySkin', () => {
  it('copies a world skin as a recipe: its colours, font, artwork, dice and sound', () => {
    expect(copySkin(WESTERN, 'my-1', 'Saloon')).toEqual({
      id: 'my-1',
      name: 'Saloon',
      base: 'western',
      schemes: WESTERN.schemes,
      font: 'rye',
      pattern: 'western',
      ornament: 'western',
      dice: { material: 'oak', table: 'wood' },
      sound: 'wood',
      scrim: DEFAULT_SCRIM,
    });
    expect(copySkin(COSMIC, 'my-2', 'Deep').font).toBe('fell');
  });

  it('copies a skin of ones own under a new id and name, and nothing else of it', () => {
    const original = mine({ pattern: 'elven', scrim: 0.9 });
    const stored = { ...original, createdAt: 5, image: new Blob() };
    expect(copySkin(stored, 'my-copy', 'Copy')).toEqual({
      ...original,
      id: 'my-copy',
      name: 'Copy',
    });
  });

  it('makes from every world a skin that passes the same check as the world', () => {
    for (const world of WORLD_SKINS)
      expect(checkCustomSkin(copySkin(world, 'my-x', world.id), false)).toEqual(
        [],
      );
  });
});

describe('toWorldSkin', () => {
  it('is the world it was made from, so a copy looks exactly like it', () => {
    for (const world of WORLD_SKINS) {
      const skin = toWorldSkin(copySkin(world, 'my-x', 'X'));
      expect(skin).toEqual({ ...world, id: 'my-x', name: 'X' });
    }
  });

  it('puts the choices over the base world: font, artwork from other worlds, dice and sound', () => {
    const skin = toWorldSkin(
      mine({
        font: 'rye',
        pattern: 'elven',
        ornament: 'western',
        dice: { material: 'glass', table: 'mat' },
        sound: 'felt',
      }),
    );
    expect(skin.font).toEqual({
      display: FONT_FILES.rye,
      numeral: FONT_FILES.rye,
      case: DWARF.font.case,
      tracking: DWARF.font.tracking,
    });
    expect(skin.pattern).toBe(ELVEN.pattern);
    expect(skin.ornament).toBe(WESTERN.ornament);
    expect(skin.divider).toBe(WESTERN.divider);
    // The land along the foot of the page comes with the pattern over it.
    expect(skin.scenery).toBe(ELVEN.scenery);
    expect(skin.dice).toEqual({ material: 'glass', table: 'mat' });
    expect(skin.sound).toBe('felt');
    expect([skin.radius, skin.ambient, skin.motion, skin.effect]).toEqual([
      DWARF.radius,
      DWARF.ambient,
      DWARF.motion,
      DWARF.effect,
    ]);
  });

  it('sets the figures of an old-style face in Cormorant’s lining ones', () => {
    expect(toWorldSkin(mine({ font: 'fell' })).font).toMatchObject({
      display: FONT_FILES.fell,
      numeral: FONT_FILES.cormorant,
    });
  });

  it('sets the figures of a face whose 1 reads as an I in Cormorant’s too', () => {
    expect(toWorldSkin(mine({ font: 'marcellus' })).font).toMatchObject({
      display: FONT_FILES.marcellus,
      numeral: FONT_FILES.cormorant,
    });
  });

  it('draws no artwork where none is chosen', () => {
    const skin = toWorldSkin(mine({ pattern: 'none', ornament: 'none' }));
    const empty = { width: 1, height: 1, opacity: 1, markup: '' };
    expect([skin.pattern, skin.ornament, skin.divider]).toEqual([
      empty,
      empty,
      empty,
    ]);
    expect(skin.scenery).toBeUndefined();
    expect(checkSkin(skin)).toEqual([]);
  });
});

describe('the CSS of a skin made on the device', () => {
  it('is the built-ins’ stylesheet with every selector one attribute stronger', () => {
    const skin = toWorldSkin(mine());
    const css = customSkinStylesheet([skin]);
    expect(css).toBe(
      skinStylesheet([skin]).replace(
        /\[data-skin='my-abc'\]/g,
        "[data-skin][data-skin='my-abc']",
      ),
    );
    expect(css.split('\n')).toHaveLength(2);
    expect(css.match(/^\[data-skin\]\[data-skin='my-abc'\]/gm)).toHaveLength(2);
  });

  it('goes on the page with the fonts; a built-in skin brings only its fonts', () => {
    const skin = toWorldSkin(mine());
    expect(skinPageCss(skin, '/Base')).toBe(
      `${fontFaceCss(skin, '/Base')}\n${customSkinStylesheet([skin])}`,
    );
    expect(skinPageCss(DWARF, '/Base')).toBe(fontFaceCss(DWARF, '/Base'));
  });
});

describe('checkCustomSkin', () => {
  it('passes a skin made from a world, with or without an image under a veil thick enough', () => {
    expect(checkCustomSkin(mine(), false)).toEqual([]);
    const light = fitToImage(DWARF.schemes.light, 'light', 0.7).colours;
    const dark = fitToImage(DWARF.schemes.dark, 'dark', 0.7).colours;
    expect(
      checkCustomSkin(mine({ schemes: { light, dark }, scrim: 0.7 }), true),
    ).toEqual([]);
  });

  it('refuses text that would not read over an image, scheme by scheme', () => {
    expect(checkCustomSkin(mine({ scrim: 0.7 }), true)).toEqual([
      { kind: 'scrim', scheme: 'light', scrim: 0.7 },
      { kind: 'scrim', scheme: 'dark', scrim: 0.7 },
    ]);
    const dark = fitToImage(DWARF.schemes.dark, 'dark', 0.7).colours;
    expect(
      checkCustomSkin(
        mine({ schemes: { light: DWARF.schemes.light, dark }, scrim: 0.7 }),
        true,
      ),
    ).toEqual([{ kind: 'scrim', scheme: 'light', scrim: 0.7 }]);
  });

  it('refuses an id that is not one of a skin made on the device', () => {
    expect(
      checkCustomSkin(mine({ id: 'dwarf2' as `my-${string}` }), false),
    ).toEqual([{ kind: 'id', value: 'dwarf2' }]);
  });

  it('holds the colours to the contrast minimums of the built-ins', () => {
    const light: SkinColours = {
      ...DWARF.schemes.light,
      foreground: '#cccccc',
    };
    const issues = checkCustomSkin(
      mine({ schemes: { ...DWARF.schemes, light } }),
      false,
    );
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.every((issue) => issue.kind === 'tokens')).toBe(true);
  });
});

describe('cleanName', () => {
  it('trims, drops control characters and keeps at most 40 characters', () => {
    expect(cleanName('  Forge night \n')).toBe('Forge night');
    expect(cleanName('a\u0000b\u0007c\td')).toBe('abcd');
    expect(cleanName('x'.repeat(50))).toBe('x'.repeat(40));
    // Characters, not UTF-16 units: an emoji is never cut in half.
    expect(cleanName('🐉'.repeat(41))).toBe('🐉'.repeat(40));
    expect(cleanName(`${'x'.repeat(39)} y`)).toBe('x'.repeat(39));
    // Trimmed before it is cut, so leading space does not cost the name its end.
    expect(cleanName(`   ${'x'.repeat(40)}`)).toBe('x'.repeat(40));
  });

  it('has nothing for a name that is empty or not text', () => {
    for (const value of ['', '   ', '\n\t', undefined, 42, null])
      expect(cleanName(value)).toBeUndefined();
  });
});

describe('parseCustomSkin', () => {
  const recipe = recipeOf(mine());
  const json = () =>
    JSON.parse(JSON.stringify(recipe)) as Record<string, unknown>;

  it('reads back a recipe exactly, and is what a shared skin carries: no id', () => {
    expect(parseCustomSkin(json())).toEqual(recipe);
    expect(recipe).not.toHaveProperty('id');
    expect(Object.keys(recipe)).toEqual([
      'name',
      'base',
      'schemes',
      'font',
      'pattern',
      'ornament',
      'dice',
      'sound',
      'scrim',
    ]);
  });

  it('drops every field it does not know, at every level', () => {
    const raw = json();
    const schemes = raw.schemes as Record<string, Record<string, unknown>>;
    const extra = {
      ...raw,
      id: 'my-evil',
      markup: "<script>alert('x')</script>",
      css: 'body{display:none}',
      schemes: {
        ...schemes,
        light: { ...schemes.light, '--x': 'url(javascript:alert(1))' },
        sepia: schemes.light,
      },
      dice: { ...(raw.dice as object), shader: 'evil' },
    };
    expect(parseCustomSkin(extra)).toEqual(recipe);
  });

  it('cleans the name and lower-cases the colours', () => {
    const raw = json();
    const schemes = raw.schemes as Record<string, Record<string, unknown>>;
    const parsed = parseCustomSkin({
      ...raw,
      name: ' My\u0000 skin ',
      schemes: {
        ...schemes,
        dark: { ...schemes.dark, accent: '#F59E3B' },
      },
    });
    expect(parsed?.name).toBe('My skin');
    expect(parsed?.schemes.dark.accent).toBe('#f59e3b');
  });

  it('rounds the veil to hundredths and takes 0 and 1', () => {
    expect(parseCustomSkin({ ...json(), scrim: 0.666 })?.scrim).toBe(0.67);
    expect(parseCustomSkin({ ...json(), scrim: 0 })?.scrim).toBe(0);
    expect(parseCustomSkin({ ...json(), scrim: 1 })?.scrim).toBe(1);
  });

  it('refuses anything that is not a recipe', () => {
    for (const raw of [undefined, null, 'skin', 42, [], {}])
      expect(parseCustomSkin(raw)).toBeUndefined();
  });

  it('refuses a recipe with any field missing or wrong', () => {
    const wrong: Record<string, unknown[]> = {
      name: [undefined, '', 7],
      base: [undefined, 'none', 'pirate', 'my-abc'],
      schemes: [undefined, null, 'dark', {}],
      font: [undefined, 'Comic Sans', 'cinzel-latin-700-normal.woff2'],
      pattern: [undefined, 'pirate', "<svg onload='alert(1)'/>"],
      ornament: [undefined, 'pirate', '<path/>'],
      dice: [undefined, null, {}, { material: 'oak' }, { table: 'wood' }],
      sound: [undefined, 'kazoo'],
      scrim: [undefined, '0.5', -0.01, 1.01, Number.NaN, null],
    };
    for (const [field, values] of Object.entries(wrong))
      for (const value of values)
        expect(parseCustomSkin({ ...json(), [field]: value })).toBeUndefined();
    expect(
      parseCustomSkin({
        ...json(),
        dice: { material: 'plutonium', table: 'wood' },
      }),
    ).toBeUndefined();
    expect(
      parseCustomSkin({ ...json(), dice: { material: 'oak', table: 'lava' } }),
    ).toBeUndefined();
  });

  it('refuses colours that are not #rrggbb, in either scheme, and a scheme missing', () => {
    const raw = json();
    const schemes = raw.schemes as Record<string, Record<string, unknown>>;
    for (const scheme of ['light', 'dark'])
      for (const value of [
        undefined,
        '#fff',
        'red',
        '#ffffff ',
        ' #ffffff',
        'var(--x)',
        '#ffffffff',
        0xffffff,
      ])
        expect(
          parseCustomSkin({
            ...raw,
            schemes: {
              ...schemes,
              [scheme]: { ...schemes[scheme], card: value },
            },
          }),
        ).toBeUndefined();
    for (const scheme of ['light', 'dark'])
      expect(
        parseCustomSkin({
          ...raw,
          schemes: { ...schemes, [scheme]: undefined },
        }),
      ).toBeUndefined();
    // Every token is required, the last one too.
    const noGlow = Object.fromEntries(
      Object.entries(schemes.light).filter(([token]) => token !== 'glow'),
    );
    expect(
      parseCustomSkin({ ...raw, schemes: { ...schemes, light: noGlow } }),
    ).toBeUndefined();
  });

  it('takes every built-in part', () => {
    for (const font of FONT_IDS)
      expect(parseCustomSkin({ ...json(), font })?.font).toBe(font);
    for (const art of ['none', ...WORLD_SKINS.map((skin) => skin.id)])
      expect(
        parseCustomSkin({ ...json(), pattern: art, ornament: art }),
      ).toMatchObject({ pattern: art, ornament: art });
    for (const material of SKIN_MATERIALS)
      for (const table of SKIN_TABLES)
        expect(
          parseCustomSkin({ ...json(), dice: { material, table } })?.dice,
        ).toEqual({ material, table });
  });
});

import { describe, expect, it } from 'vitest';

import { DICE_SKINS, DICE_TABLES } from '@/storage/schema';

import { atlasLayout, cellUv, roundedMesh } from './mesh';
import { polyhedron, SHAPES } from './shapes';
import {
  contrast,
  hasDiceSkin,
  hasSurface,
  luminance,
  MOTIFS,
  prepareLook,
  registerDiceSkin,
  registerSurface,
  skinLook,
  skinMaterial,
  surfaceFactory,
  tableLook,
  tensLook,
  tinted,
  WORLD_DICE,
} from './skins';
import { dot, normalize } from './vec';

const THEMES = ['light', 'dark'] as const;

/** What every skin starts from. */
const STANDARD = {
  inkRoughness: 0.75,
  metalness: 0,
  clearcoat: 0,
  clearcoatRoughness: 0.3,
  transmission: 0,
  sheen: 0,
  brushed: false,
  shadow: 1,
  label: {
    fontFamily:
      'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
    fontWeight: 650,
  },
};

const GRAPHITE = {
  ...STANDARD,
  finish: 'graphite',
  body: '#2a2a2f',
  ink: '#f4f4f5',
  accent: '#a5b4fc',
  roughness: 0.58,
  clearcoat: 0.35,
  clearcoatRoughness: 0.45,
  inkRoughness: 0.5,
};

const IVORY = {
  ...STANDARD,
  finish: 'ivory',
  body: '#f1eee7',
  ink: '#1d1d22',
  accent: '#4f46e5',
  roughness: 0.42,
  clearcoat: 0.6,
  clearcoatRoughness: 0.22,
  sheen: 0.4,
};

const RESIN = {
  ...STANDARD,
  finish: 'resin',
  ink: '#ffffff',
  accent: '#c7d2fe',
  roughness: 0.32,
  clearcoat: 1,
  clearcoatRoughness: 0.06,
  inkRoughness: 0.6,
};

const GLASS = {
  ...STANDARD,
  finish: 'glass',
  roughness: 0.06,
  inkRoughness: 0.55,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
  transmission: 1,
  shadow: 0.45,
};

const METAL = {
  ...STANDARD,
  finish: 'metal',
  ink: '#141417',
  accent: '#3730a3',
  roughness: 0.3,
  inkRoughness: 0.8,
  metalness: 1,
  brushed: true,
};

const LOOKS = {
  graphite: { light: GRAPHITE, dark: GRAPHITE },
  ivory: { light: IVORY, dark: IVORY },
  resin: {
    light: { ...RESIN, body: '#4f46e5' },
    dark: { ...RESIN, body: '#5850ec' },
  },
  glass: {
    light: { ...GLASS, body: '#eceeff', ink: '#1e1b4b', accent: '#4338ca' },
    dark: { ...GLASS, body: '#dfe3ff', ink: '#f8fafc', accent: '#c7d2fe' },
  },
  metal: {
    light: { ...METAL, body: '#c4c8cf' },
    dark: { ...METAL, body: '#aeb3bb' },
  },
  auto: { light: IVORY, dark: GRAPHITE },
} as const;

const TABLES = {
  none: {
    light: { surface: 'none', roughness: 1, grain: 0, shadow: 0.2 },
    dark: { surface: 'none', roughness: 1, grain: 0, shadow: 0.55 },
  },
  mat: {
    light: {
      surface: 'mat',
      colour: '#dedee3',
      roughness: 0.92,
      grain: 0.04,
      shadow: 1,
    },
    dark: {
      surface: 'mat',
      colour: '#1d1d21',
      roughness: 0.92,
      grain: 0.04,
      shadow: 1,
    },
  },
  slate: {
    light: {
      surface: 'slate',
      colour: '#3a3b41',
      roughness: 0.78,
      grain: 0.1,
      shadow: 1,
    },
    dark: {
      surface: 'slate',
      colour: '#26272c',
      roughness: 0.78,
      grain: 0.1,
      shadow: 1,
    },
  },
} as const;

describe('the skins', () => {
  it('keep every label legible: ink against body at least 4.5 : 1 (glass on its page)', () => {
    for (const theme of THEMES)
      for (const skin of DICE_SKINS) {
        for (const look of [skinLook(skin, theme), tensLook(skin, theme)]) {
          // Clear glass shows what is behind it: the ink is set against the page, not the tint.
          const behind =
            look.transmission > 0
              ? theme === 'light'
                ? '#fafafa'
                : '#09090b'
              : look.body;
          expect({
            skin,
            theme,
            ok: contrast(look.ink, behind) >= 4.5,
          }).toEqual({
            skin,
            theme,
            ok: true,
          });
        }
      }
  });

  it('auto follows the theme', () => {
    expect(skinLook('auto', 'light').finish).toBe('ivory');
    expect(skinLook('auto', 'dark').finish).toBe('graphite');
  });

  it('give the tens die a look of its own', () => {
    for (const theme of THEMES)
      for (const skin of DICE_SKINS)
        expect(tensLook(skin, theme).body).not.toBe(skinLook(skin, theme).body);
  });

  it('dress a named die in its colour, with ink to match', () => {
    const red = tinted(skinLook('ivory', 'light'), '#b91c1c');
    expect(red.body).toBe('#b91c1c');
    expect(red.ink).toBe('#ffffff');
    const yellow = tinted(skinLook('graphite', 'dark'), '#facc15');
    expect(yellow.ink).toBe('#141417');
    expect(tinted(skinLook('glass', 'dark'), '#22c55e').ink).toBe(
      skinLook('glass', 'dark').ink,
    );
    expect(tinted(skinLook('ivory', 'light'), 'red')).toEqual(
      skinLook('ivory', 'light'),
    );
  });

  it('have a surface for every table choice; bare means shadows only', () => {
    for (const theme of THEMES)
      for (const table of DICE_TABLES)
        expect(tableLook(table, theme).surface).toBe(table);
    expect(tableLook('none', 'dark').colour).toBeUndefined();
    expect(tableLook('mat', 'light').colour).toBeDefined();
  });
});

describe('the skins, exactly', () => {
  it('give every skin its colours and finish in each theme', () => {
    for (const theme of THEMES)
      for (const [skin, looks] of Object.entries(LOOKS))
        expect({ skin, theme, look: skinLook(skin, theme) }).toEqual({
          skin,
          theme,
          look: looks[theme],
        });
    expect(DICE_SKINS.toSorted()).toEqual(Object.keys(LOOKS).sort());
  });

  it('give the tens die indigo resin, and resin’s own tens the theme’s neutral', () => {
    for (const theme of THEMES)
      for (const skin of ['graphite', 'ivory', 'glass', 'metal', 'auto'])
        expect(tensLook(skin, theme)).toEqual(LOOKS.resin[theme]);
    expect(tensLook('resin', 'light')).toEqual(GRAPHITE);
    expect(tensLook('resin', 'dark')).toEqual(IVORY);
  });

  it('lay every table out in each theme', () => {
    for (const theme of THEMES)
      for (const [table, looks] of Object.entries(TABLES))
        expect(tableLook(table, theme)).toEqual(looks[theme]);
  });

  it('measure luminance and contrast as WCAG does', () => {
    expect(luminance('#000000')).toBe(0);
    expect(luminance('#ffffff')).toBeCloseTo(1, 12);
    expect(luminance('#ff0000')).toBeCloseTo(0.2126, 12);
    expect(luminance('#00ff00')).toBeCloseTo(0.7152, 12);
    expect(luminance('#0000ff')).toBeCloseTo(0.0722, 12);
    expect(luminance('#808080')).toBeCloseTo(0.2158605001138992, 12);
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21, 12);
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 12);
  });

  it('tint only with a whole #rrggbb colour', () => {
    const look = skinLook('ivory', 'light');
    expect(tinted(look, 'x#b91c1c')).toBe(look);
    expect(tinted(look, '#b91c1c0')).toBe(look);
    expect(tinted(look, undefined)).toBe(look);
    expect(tinted(look, '#B91C1C').body).toBe('#B91C1C');
  });
});

describe('the registry', () => {
  it('lays a surface that is still loading as the bare page', () => {
    registerSurface('test-later', async () => ({
      id: 'test-later',
      look: (theme) => ({ ...tableLook('mat', theme), surface: 'test-later' }),
    }));
    expect(tableLook('test-later', 'dark')).toEqual(TABLES.none.dark);
    expect(surfaceFactory('test-later')).toBeUndefined();
  });

  it('takes new skins and surfaces, also ones that load in their own chunk', async () => {
    const material = () => ({}) as never;
    registerDiceSkin('test-forge', async () => ({
      id: 'test-forge',
      look: (theme) => ({ ...skinLook('metal', theme), finish: 'test-forge' }),
      material,
    }));
    const create = () => ({}) as never;
    registerSurface('test-stone', {
      id: 'test-stone',
      look: (theme) => ({
        ...tableLook('slate', theme),
        surface: 'test-stone',
      }),
      create,
    });
    // Until it has loaded, a lazy skin falls back to auto.
    expect(skinLook('test-forge', 'dark').finish).toBe('graphite');
    await prepareLook('test-forge', 'test-stone');
    expect(skinLook('test-forge', 'dark').finish).toBe('test-forge');
    expect(skinMaterial('test-forge')).toBe(material);
    expect(surfaceFactory('test-stone')).toBe(create);
    expect(tableLook('test-stone', 'light').surface).toBe('test-stone');
    expect(skinMaterial('ivory')).toBeUndefined();
    expect(tableLook('unknown', 'light').surface).toBe('none');
  });
});

describe('the rounded meshes', () => {
  for (const shape of SHAPES) {
    it(`${shape}: closed triangles facing out, UVs inside the atlas`, () => {
      const poly = polyhedron(shape);
      const mesh = roundedMesh(poly);
      expect(mesh.positions.length % 9).toBe(0);
      expect(mesh.normals.length).toBe(mesh.positions.length);
      expect(mesh.uvs.length / 2).toBe(mesh.positions.length / 3);
      for (const uv of mesh.uvs) {
        expect(uv).toBeGreaterThanOrEqual(0);
        expect(uv).toBeLessThanOrEqual(1);
      }
      for (let i = 0; i < mesh.positions.length; i += 9) {
        const a = [
          mesh.positions[i],
          mesh.positions[i + 1],
          mesh.positions[i + 2],
        ] as const;
        const n = [
          mesh.normals[i],
          mesh.normals[i + 1],
          mesh.normals[i + 2],
        ] as const;
        // Each vertex normal leans outwards.
        expect(dot(normalize(a), n)).toBeGreaterThan(0);
      }
      // The rounding never reaches below the face a die rests on.
      for (const point of mesh.hull)
        for (const face of poly.faces)
          expect(dot(point, face.normal)).toBeLessThanOrEqual(
            poly.inradius + 1e-9,
          );
    });
  }

  it('lay the atlas out with a spare cell', () => {
    expect(atlasLayout(20)).toEqual({ columns: 5, rows: 5, cells: 21 });
    expect(atlasLayout(6)).toEqual({ columns: 3, rows: 3, cells: 7 });
    expect(cellUv(atlasLayout(6), 0, 0, 0)).toEqual([1 / 6, 1 - 1 / 6]);
  });
});

describe('the world skins’ dice', () => {
  const label = (fontFamily: string, fontWeight: number) => ({
    fontFamily,
    fontWeight,
  });
  const RUNESTONE = {
    ...STANDARD,
    finish: 'runestone',
    body: '#3b3631',
    ink: '#ffb25c',
    accent: '#ffe0a8',
    roughness: 0.74,
    inkRoughness: 0.35,
    clearcoat: 0.12,
    motif: { kind: 'veins', colour: '#7a7068' },
    label: label("'Cinzel', Georgia, serif", 700),
  };
  const MOONSTONE = {
    ...STANDARD,
    finish: 'moonstone',
    body: '#e6ecf2',
    ink: '#1f3a52',
    accent: '#2f6b4f',
    roughness: 0.24,
    inkRoughness: 0.55,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    sheen: 0.8,
    motif: { kind: 'pearl', colour: '#bcd0f2' },
    label: label("'Cormorant Garamond', Garamond, Georgia, serif", 600),
  };
  const DRAGONSCALE = {
    ...STANDARD,
    finish: 'dragonscale',
    body: '#5c0f0c',
    ink: '#f3c25a',
    accent: '#ffe7a3',
    roughness: 0.36,
    inkRoughness: 0.3,
    clearcoat: 0.8,
    clearcoatRoughness: 0.18,
    motif: { kind: 'scales', colour: '#2b0605' },
    label: label(
      "'Grenze Gotisch', 'Old English Text MT', Georgia, serif",
      600,
    ),
  };
  const ABYSSAL = {
    ...STANDARD,
    finish: 'abyssal',
    body: '#0d3b36',
    ink: '#7dffd0',
    accent: '#d2fff1',
    roughness: 0.2,
    inkRoughness: 0.4,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    motif: { kind: 'swirl', colour: '#061f1c' },
    label: label("'Cormorant Garamond', Garamond, Georgia, serif", 600),
  };
  const OAK = {
    ...STANDARD,
    finish: 'oak',
    body: '#c08a52',
    ink: '#2a170a',
    accent: '#6b1d0b',
    roughness: 0.66,
    inkRoughness: 0.9,
    clearcoat: 0.25,
    clearcoatRoughness: 0.4,
    motif: { kind: 'grain', colour: '#8a5a2e' },
    label: label("'Rye', Rockwell, Georgia, serif", 400),
  };
  const NACRE = {
    ...STANDARD,
    finish: 'nacre',
    body: '#bcd3ec',
    ink: '#0d2a52',
    accent: '#1d5fbf',
    roughness: 0.22,
    inkRoughness: 0.5,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    sheen: 0.7,
    motif: { kind: 'nacre', colour: '#f3e8f7' },
    label: label("'Cormorant Garamond', Garamond, Georgia, serif", 600),
  };
  const LAPIS = {
    ...STANDARD,
    finish: 'lapis',
    body: '#1d3a7a',
    ink: '#f0c75e',
    accent: '#fff0b8',
    roughness: 0.3,
    inkRoughness: 0.25,
    clearcoat: 0.7,
    clearcoatRoughness: 0.2,
    motif: { kind: 'veins', colour: '#d4a93c' },
    label: label("'El Messiri', Optima, Georgia, serif", 600),
  };
  const NEON = {
    ...STANDARD,
    finish: 'neon',
    body: '#120d1c',
    ink: '#ff5cc8',
    accent: '#7af7ff',
    roughness: 0.18,
    inkRoughness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    motif: { kind: 'circuit', colour: '#1f6f86' },
    label: label("'Oxanium', Eurostile, 'Arial Narrow', sans-serif", 600),
  };
  const AMETHYST = {
    ...STANDARD,
    finish: 'amethyst',
    body: '#4a1d78',
    ink: '#f7e7b4',
    accent: '#fff6d6',
    roughness: 0.16,
    inkRoughness: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    sheen: 0.5,
    motif: { kind: 'crystal', colour: '#9b6ad6' },
    label: label("'Metamorphous', 'Palatino Linotype', Georgia, serif", 400),
  };
  const DICE = {
    runestone: [
      RUNESTONE,
      {
        ...RUNESTONE,
        body: '#5a4a3c',
        motif: { kind: 'veins', colour: '#8c7a68' },
      },
    ],
    moonstone: [
      MOONSTONE,
      {
        ...MOONSTONE,
        body: '#cfe3d6',
        motif: { kind: 'pearl', colour: '#a6d3bd' },
      },
    ],
    dragonscale: [
      DRAGONSCALE,
      {
        ...DRAGONSCALE,
        body: '#211a17',
        motif: { kind: 'scales', colour: '#0d0a09' },
      },
    ],
    abyssal: [
      ABYSSAL,
      {
        ...ABYSSAL,
        body: '#2a1f3d',
        motif: { kind: 'swirl', colour: '#150f20' },
      },
    ],
    oak: [
      OAK,
      {
        ...OAK,
        body: '#5a3a22',
        ink: '#f2e4cc',
        accent: '#ffd9a0',
        motif: { kind: 'grain', colour: '#3a2414' },
      },
    ],
    nacre: [
      NACRE,
      {
        ...NACRE,
        body: '#2f5f8f',
        ink: '#eaf3ff',
        accent: '#bfe0ff',
        motif: { kind: 'nacre', colour: '#5b8fc4' },
      },
    ],
    lapis: [
      LAPIS,
      {
        ...LAPIS,
        body: '#dcbc82',
        ink: '#2a1a05',
        accent: '#7a1f0f',
        roughness: 0.82,
        inkRoughness: 0.9,
        clearcoat: 0,
        motif: { kind: 'strata', colour: '#a77d45' },
      },
    ],
    neon: [
      NEON,
      {
        ...NEON,
        body: '#b9c0cc',
        ink: '#24082c',
        accent: '#a3136b',
        roughness: 0.22,
        metalness: 1,
        motif: { kind: 'circuit', colour: '#8b93a3' },
      },
    ],
    amethyst: [
      AMETHYST,
      {
        ...AMETHYST,
        body: '#1b1a4a',
        motif: { kind: 'crystal', colour: '#4b4a9a' },
      },
    ],
  };

  it('are cut from the same stone, scale or wood in either theme, with a tens die of their own', () => {
    expect([...WORLD_DICE]).toEqual(Object.keys(DICE));
    for (const theme of THEMES)
      for (const [skin, [look, tens]] of Object.entries(DICE)) {
        expect({ skin, look: skinLook(skin, theme) }).toEqual({ skin, look });
        expect({ skin, tens: tensLook(skin, theme) }).toEqual({ skin, tens });
      }
  });

  it('keep every label legible: ink against body at least 4.5 : 1', () => {
    for (const theme of THEMES)
      for (const skin of WORLD_DICE)
        for (const look of [skinLook(skin, theme), tensLook(skin, theme)])
          expect(contrast(look.ink, look.body)).toBeGreaterThanOrEqual(4.5);
  });

  it('paint only motifs the textures know', () => {
    expect(MOTIFS).toEqual([
      'veins',
      'pearl',
      'scales',
      'swirl',
      'grain',
      'nacre',
      'strata',
      'circuit',
      'crystal',
    ]);
    for (const skin of WORLD_DICE) {
      expect(MOTIFS).toContain(skinLook(skin, 'dark').motif!.kind);
      expect(MOTIFS).toContain(tensLook(skin, 'dark').motif!.kind);
    }
  });

  it('land the western dice on saloon planks', () => {
    expect(tableLook('wood', 'light')).toEqual({
      surface: 'wood',
      colour: '#8a5a36',
      roughness: 0.7,
      grain: 0.08,
      shadow: 1,
    });
    expect(tableLook('wood', 'dark').colour).toBe('#4a2f1c');
  });

  it('land the ocean dice on wet sand', () => {
    expect(tableLook('sand', 'light')).toEqual({
      surface: 'sand',
      colour: '#c2b08e',
      roughness: 0.95,
      grain: 0.14,
      shadow: 1,
    });
    expect(tableLook('sand', 'dark').colour).toBe('#4a4234');
  });

  it('land the desert dice on a slab of sandstone', () => {
    expect(tableLook('sandstone', 'light')).toEqual({
      surface: 'sandstone',
      colour: '#b8925a',
      roughness: 0.9,
      grain: 0.14,
      shadow: 1,
    });
    expect(tableLook('sandstone', 'dark').colour).toBe('#5c4526');
  });

  it('land the cyberpunk dice on a circuit board that builds itself, once its chunk has arrived', async () => {
    // Until then it is no table at all, as any surface still on its way.
    expect(tableLook('circuit', 'dark').surface).toBe('none');
    await prepareLook('neon', 'circuit');
    expect(tableLook('circuit', 'light')).toEqual({
      surface: 'circuit',
      colour: '#2a2533',
      roughness: 0.45,
      grain: 0,
      shadow: 1,
    });
    expect(tableLook('circuit', 'dark').colour).toBe('#120e18');
    expect(surfaceFactory('circuit')).toBeTypeOf('function');
  });

  it('land the arcane dice on a starry cloth, its stars pale on midnight-blue velvet', () => {
    expect(tableLook('starcloth', 'light')).toEqual({
      surface: 'starcloth',
      colour: '#2a3466',
      roughness: 0.94,
      grain: 0.05,
      shadow: 1,
      stars: '#f3e8ff',
    });
    expect(tableLook('starcloth', 'dark')).toMatchObject({
      colour: '#161c3c',
      stars: '#d8c8ff',
    });
    // The other tables have none.
    expect(tableLook('wood', 'dark').stars).toBeUndefined();
  });

  it('say which skins and surfaces are registered', () => {
    for (const skin of [...WORLD_DICE, ...DICE_SKINS])
      expect(hasDiceSkin(skin)).toBe(true);
    for (const table of [
      ...DICE_TABLES,
      'wood',
      'sand',
      'sandstone',
      'circuit',
      'starcloth',
    ])
      expect(hasSurface(table)).toBe(true);
    expect(hasDiceSkin('jade')).toBe(false);
    expect(hasSurface('velvet')).toBe(false);
  });
});

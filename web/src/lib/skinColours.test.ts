import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { minContrast, mix } from './colourFit';
import { checkSkin } from './skinCss';
import {
  COLOUR_PICKS,
  editColours,
  fitSurface,
  fitToImage,
  minScrim,
  readableOverImage,
  SCRIM_STEPS,
  textToward,
  underImage,
  type ColourPick,
} from './skinColours';
import { contrast, toHex } from './themeCheck';
import { THEMES, type Scheme } from './themes';
import { WORLD_SKINS, type SkinColours, type WorldSkin } from './worldSkins';

const [DWARF] = WORLD_SKINS;
const SERIES = [
  'series-1',
  'series-2',
  'series-3',
  'series-4',
  'series-5',
  'series-6',
] as const;

const hex = fc
  .tuple(
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
  )
  .map(toHex);

/** A world skin with one scheme's colours replaced. */
function withColours(
  skin: WorldSkin,
  scheme: Scheme,
  colours: SkinColours,
): WorldSkin {
  return { ...skin, schemes: { ...skin.schemes, [scheme]: colours } };
}

describe('the picks', () => {
  it('are the accent, the page, the cards and the text', () => {
    expect(COLOUR_PICKS).toEqual([
      'accent',
      'background',
      'card',
      'foreground',
    ]);
  });

  it('move text darker on light surfaces and lighter on dark ones', () => {
    expect(textToward('light')).toBe('darker');
    expect(textToward('dark')).toBe('lighter');
  });
});

describe('fitSurface', () => {
  it('keeps a surface already on its scheme’s side', () => {
    expect(fitSurface('#F7F4EF', 'light')).toBe('#f7f4ef');
    expect(fitSurface('#14110f', 'dark')).toBe('#14110f');
  });

  it('lightens a light scheme’s surface and darkens a dark one’s until the chart colours read on it', () => {
    for (const scheme of ['light', 'dark'] as const) {
      const picked = scheme === 'light' ? '#202020' : '#e0e0e0';
      const surface = fitSurface(picked, scheme);
      const series = SERIES.map((token) => THEMES[0].schemes[scheme][token]);
      expect(minContrast(surface, series)).toBeGreaterThanOrEqual(3);
      expect(surface).toBe(scheme === 'light' ? '#d9d9d9' : '#575757');
    }
  });
});

describe('editColours', () => {
  const light = DWARF.schemes.light;
  const dark = DWARF.schemes.dark;

  it('always leaves the skin passing its check, whatever is picked, in either scheme', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...WORLD_SKINS),
        fc.constantFrom<Scheme>('light', 'dark'),
        fc.constantFrom(...COLOUR_PICKS),
        hex,
        (skin, scheme, pick, value) => {
          const { colours } = editColours(
            skin.schemes[scheme],
            scheme,
            pick,
            value,
          );
          expect(checkSkin(withColours(skin, scheme, colours))).toEqual([]);
        },
      ),
      { numRuns: 150 },
    );
  });

  it('takes a pick that reads as it is, and says nothing', () => {
    expect(editColours(light, 'light', 'foreground', '#000000')).toEqual({
      colours: {
        ...light,
        foreground: '#000000',
        'muted-foreground': mix('#000000', light.card, 0.3),
      },
      adjusted: [],
    });
  });

  it('moves text that would not read to the nearest colour that does, and says so', () => {
    const { colours, adjusted } = editColours(
      light,
      'light',
      'foreground',
      '#EBE6DF',
    );
    expect(colours.foreground).toBe('#63615e');
    expect(
      minContrast(colours.foreground, [
        light.background,
        light.card,
        light.muted,
      ]),
    ).toBeGreaterThanOrEqual(4.5);
    expect(adjusted).toEqual([
      { token: 'foreground', from: '#ebe6df', to: '#63615e' },
      { token: 'muted-foreground', from: '#efeae4', to: '#62605d' },
    ]);
  });

  it('keeps a surface on its scheme’s side, works out what follows from it, and refits the text on it', () => {
    const { colours, adjusted } = editColours(
      dark,
      'dark',
      'background',
      '#ffffff',
    );
    expect(colours.background).toBe('#575757');
    expect(colours.muted).toBe(mix('#575757', dark.foreground, 0.06));
    expect(adjusted.map((change) => change.token)).toEqual([
      'background',
      'muted-foreground',
      'accent',
      'danger',
      'control-border',
    ]);
    expect(adjusted[0]).toEqual({
      token: 'background',
      from: '#ffffff',
      to: '#575757',
    });
  });

  it('says when a card colour was kept to its side, and when the chart bars moved for it', () => {
    expect(editColours(light, 'light', 'card', '#000000').adjusted).toEqual([
      { token: 'card', from: '#000000', to: '#d9d9d9' },
      { token: 'chart-bar', from: '#8c7e6f', to: '#857869' },
    ]);
  });

  it('draws the cards’ hairline from the new card colour', () => {
    const { colours } = editColours(light, 'light', 'card', '#fdfcfa');
    expect(colours.card).toBe('#fdfcfa');
    expect(colours.border).toBe(mix('#fdfcfa', light.foreground, 0.14));
    expect(colours.muted).toBe(light.muted);
  });

  it('gives a new accent its light, its artwork colour, readable type and a hover a shade away from it', () => {
    const dim = editColours(light, 'light', 'accent', '#1d4ed8');
    expect(dim.adjusted).toEqual([]);
    expect(dim.colours).toMatchObject({
      accent: '#1d4ed8',
      glow: '#1d4ed8',
      ornament: mix('#1d4ed8', light.card, 0.25),
      'accent-foreground': '#ffffff',
      'accent-hover': mix('#1d4ed8', '#000000', 0.15),
    });
    // A bright accent on a dark page: dark type, and a lighter hover.
    const bright = editColours(dark, 'dark', 'accent', '#ffd23f');
    const type = bright.colours['accent-foreground'];
    expect(type).toBe(mix(mix('#ffd23f', '#000000', 0.85), '#000000', 0));
    expect(contrast(type, '#ffd23f')).toBeGreaterThanOrEqual(4.5);
    expect(bright.colours['accent-hover']).toBe(
      mix('#ffd23f', '#ffffff', 0.15),
    );
    expect(
      contrast(type, bright.colours['accent-hover']),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('takes the type on a grey accent a shade further than usual when even that would not read', () => {
    // A black page and cards in the dark scheme keep a mid-grey accent, on which neither white nor the usual deep
    // shade of the accent itself reads.
    const black = editColours(
      editColours(dark, 'dark', 'background', '#000000').colours,
      'dark',
      'card',
      '#000000',
    ).colours;
    const { colours } = editColours(black, 'dark', 'accent', '#777777');
    const type = colours['accent-foreground'];
    expect(contrast('#ffffff', colours.accent)).toBeLessThan(4.5);
    expect(
      contrast(mix(colours.accent, '#000000', 0.85), colours.accent),
    ).toBeLessThan(4.5);
    expect(contrast(type, colours.accent)).toBeGreaterThanOrEqual(4.5);
    expect(type).not.toBe('#000000');
  });

  it('moves an accent that would not read on the page, and takes the light from the colour picked', () => {
    const { colours, adjusted } = editColours(
      light,
      'light',
      'accent',
      '#ffff00',
    );
    expect(adjusted).toEqual([
      { token: 'accent', from: '#ffff00', to: '#636300' },
    ]);
    expect(colours.glow).toBe('#ffff00');
    expect(colours.ornament).toBe(mix('#636300', light.card, 0.25));
  });

  it('leaves the accent’s type, hover and artwork alone while the accent stays', () => {
    const { colours } = editColours(light, 'light', 'card', '#ffffff');
    // And the quieter text, which follows only the text.
    expect(
      editColours(light, 'light', 'accent', '#1d4ed8').colours[
        'muted-foreground'
      ],
    ).toBe(light['muted-foreground']);
    for (const token of [
      'accent-foreground',
      'accent-hover',
      'ornament',
      'glow',
    ] as const)
      expect(colours[token]).toBe(light[token]);
  });

  it('with an image behind the page, keeps the page text readable over it too', () => {
    const { colours } = editColours(dark, 'dark', 'foreground', '#cccccc', 0.6);
    expect(readableOverImage(colours, 0.6)).toBe(true);
    // Without the image the same pick stays as it was.
    expect(
      editColours(dark, 'dark', 'foreground', '#cccccc').colours.foreground,
    ).toBe('#cccccc');
    expect(colours.foreground).not.toBe('#cccccc');
  });
});

describe('the image behind the page', () => {
  it('could be black or white under the veil, wherever text lands', () => {
    expect(underImage('#ffffff', 0.5)).toEqual(['#808080', '#ffffff']);
    expect(underImage('#000000', 1)).toEqual(['#000000', '#000000']);
  });

  it('needs a veil of three fifths over every world’s page colours', () => {
    for (const skin of WORLD_SKINS) expect(minScrim(skin.schemes)).toBe(0.6);
    expect(SCRIM_STEPS).toBe(20);
  });

  it('needs the whole page colour when its page is grey in either scheme', () => {
    const grey = { ...DWARF.schemes.light, background: '#777777' };
    expect(minScrim({ light: grey, dark: DWARF.schemes.dark })).toBe(1);
    expect(minScrim({ light: DWARF.schemes.light, dark: grey })).toBe(1);
  });

  it('is read against the actual text colours', () => {
    expect(readableOverImage(DWARF.schemes.light, 1)).toBe(true);
    expect(readableOverImage(DWARF.schemes.light, 0.6)).toBe(false);
    expect(
      readableOverImage(
        {
          ...DWARF.schemes.light,
          'muted-foreground': '#000000',
          accent: '#000000',
          danger: '#000000',
          foreground: '#000000',
        },
        0.6,
      ),
    ).toBe(true);
    // Every page text colour counts, not just the first.
    for (const token of [
      'foreground',
      'muted-foreground',
      'accent',
      'danger',
    ] as const) {
      const black = {
        ...DWARF.schemes.light,
        foreground: '#000000',
        'muted-foreground': '#000000',
        accent: '#000000',
        danger: '#000000',
      };
      expect(readableOverImage({ ...black, [token]: '#777777' }, 0.6)).toBe(
        false,
      );
    }
  });

  it('moves the page text where it must be, at any veil from the minimum up', () => {
    for (const skin of WORLD_SKINS)
      for (const scheme of ['light', 'dark'] as const)
        for (const scrim of [0.6, 0.75, 0.9]) {
          const { colours, adjusted } = fitToImage(
            skin.schemes[scheme],
            scheme,
            scrim,
          );
          expect(readableOverImage(colours, scrim)).toBe(true);
          expect(checkSkin(withColours(skin, scheme, colours))).toEqual([]);
          for (const change of adjusted)
            expect(change.from).toBe(skin.schemes[scheme][change.token]);
        }
  });

  it('reports what it moved, and nothing at a veil that needs nothing', () => {
    expect(fitToImage(DWARF.schemes.light, 'light', 1).adjusted).toEqual([]);
    expect(
      fitToImage(DWARF.schemes.light, 'light', 0.6).adjusted.map(
        (change) => change.token,
      ),
    ).toEqual(['muted-foreground', 'accent', 'danger']);
  });

  it('leaves text it cannot save under too thin a veil for the check to refuse', () => {
    const { colours } = fitToImage(DWARF.schemes.light, 'light', 0);
    expect(readableOverImage(colours, 0)).toBe(false);
    expect(colours.foreground).toBe(DWARF.schemes.light.foreground);
  });
});

describe('every pick, every scheme', () => {
  it('can be changed on its own', () => {
    for (const pick of COLOUR_PICKS as readonly ColourPick[])
      for (const scheme of ['light', 'dark'] as const) {
        const { colours } = editColours(
          DWARF.schemes[scheme],
          scheme,
          pick,
          '#3366cc',
        );
        expect(colours).not.toEqual(DWARF.schemes[scheme]);
      }
  });
});

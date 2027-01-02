import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import {
  ACCENTS,
  APPEARANCE_STORAGE_KEY,
  appearanceAttributes,
  CUSTOM_SKIN_STORAGE_KEY,
  appearanceInitScript,
  backgroundFor,
  burstPower,
  DEFAULT_APPEARANCE,
  EXTREME_BURST,
  fixedScheme,
  INTRO_STORAGE_KEY,
  lookBackground,
  lookFixedScheme,
  lookScheme,
  normalizeAppearance,
  PALETTES,
  parseAppearance,
  schemeFor,
  SKIN_FONTS_ID,
  type Appearance,
} from './appearance';
import { fontFaceCss } from './skinCss';
import { SKIN_IDS, WORLD_SKINS } from './worldSkins';
import { THEME_STORAGE_KEY } from './useTheme';

/** Runs the head script against a stand-in for the page: what localStorage holds and what the OS prefers. */
function runInitScript(
  stored: Record<string, string>,
  systemDark = false,
  throwing = false,
  session?: Record<string, string>,
): Record<string, string> {
  const attributes: Record<string, string> = {};
  const head = {
    appendChild: (element: { id: string; textContent: string }) => {
      attributes[`style#${element.id}`] = element.textContent;
    },
  };
  const documentElement = {
    setAttribute: (name: string, value: string) => {
      attributes[name] = value;
    },
    style: {
      setProperty: (name: string, value: string) => {
        attributes[`style ${name}`] = value;
      },
    },
  };
  const localStorage = {
    getItem: (key: string) => {
      if (throwing) throw new Error('blocked');
      return stored[key] ?? null;
    },
  };
  const window = { matchMedia: () => ({ matches: systemDark }) };
  runInNewContext(appearanceInitScript('/Base'), {
    document: {
      documentElement,
      head,
      createElement: (tag: string) => ({ tag, id: '', textContent: '' }),
    },
    localStorage,
    window,
    // Left out, as where sessionStorage is blocked: reading it throws.
    ...(session && {
      sessionStorage: { getItem: (key: string) => session[key] ?? null },
    }),
  });
  return attributes;
}

describe('normalizeAppearance', () => {
  it('keeps what it knows and defaults the rest', () => {
    expect(normalizeAppearance({ palette: 'mono', accent: 'rose' })).toEqual({
      ...DEFAULT_APPEARANCE,
      palette: 'mono',
      accent: 'rose',
    });
    expect(normalizeAppearance('aurora')).toEqual(DEFAULT_APPEARANCE);
    expect(normalizeAppearance(undefined)).toEqual(DEFAULT_APPEARANCE);
  });

  it('keeps a world skin it knows, and reads anything else as none', () => {
    expect(normalizeAppearance({ skin: 'dragon' })).toEqual({
      ...DEFAULT_APPEARANCE,
      skin: 'dragon',
    });
    expect(DEFAULT_APPEARANCE.skin).toBe('none');
    for (const skin of ['orcish', 'DRAGON', 1, undefined, 'my-', 'my-A'])
      expect(normalizeAppearance({ skin }).skin).toBe('none');
  });

  it('keeps the id of a skin made on the device: the app drops it once loaded if the skin has gone', () => {
    expect(normalizeAppearance({ skin: 'my-forge2' }).skin).toBe('my-forge2');
  });

  it('turns grain, reduced motion and going all the way on only for a real true', () => {
    expect(
      normalizeAppearance({ grain: true, reduceMotion: true, extreme: true }),
    ).toEqual({
      ...DEFAULT_APPEARANCE,
      grain: true,
      reduceMotion: true,
      extreme: true,
    });
    expect(
      normalizeAppearance({ grain: 'true', reduceMotion: 1, extreme: 'yes' }),
    ).toEqual(DEFAULT_APPEARANCE);
    expect(DEFAULT_APPEARANCE.extreme).toBe(false);
  });
});

describe('parseAppearance', () => {
  it('reads the stored copy, and anything unreadable as the default', () => {
    expect(parseAppearance(JSON.stringify({ palette: 'midnight' }))).toEqual({
      ...DEFAULT_APPEARANCE,
      palette: 'midnight',
    });
    expect(parseAppearance(null)).toBe(DEFAULT_APPEARANCE);
    // The keys are stored on the device: changing one forgets everyone's choice.
    expect(APPEARANCE_STORAGE_KEY).toBe('appearance');
    expect(INTRO_STORAGE_KEY).toBe('intro-played');
    expect(parseAppearance('{oops')).toEqual(DEFAULT_APPEARANCE);
    expect(parseAppearance('null')).toEqual(DEFAULT_APPEARANCE);
  });
});

describe('schemes', () => {
  it('fixes Midnight and Aurora to dark and Porcelain to light; Graphite and Mono follow the choice', () => {
    expect(fixedScheme('midnight')).toBe('dark');
    expect(fixedScheme('aurora')).toBe('dark');
    expect(fixedScheme('porcelain')).toBe('light');
    expect(fixedScheme('graphite')).toBeUndefined();
    expect(fixedScheme('mono')).toBeUndefined();
    expect(schemeFor('porcelain', 'dark')).toBe('light');
    expect(schemeFor('mono', 'dark')).toBe('dark');
  });

  it('gives the browser chrome the background of the scheme on screen', () => {
    expect(backgroundFor('graphite', 'dark')).toBe('#09090b');
    expect(backgroundFor('midnight', 'light')).toBe('#060912');
    expect(backgroundFor('porcelain', 'dark')).toBe('#f6f7f9');
    expect(backgroundFor('mono', 'light')).toBe('#ffffff');
  });
});

describe('a look with a world skin', () => {
  const look = (palette: Appearance['palette'], skin: Appearance['skin']) => ({
    ...DEFAULT_APPEARANCE,
    palette,
    skin,
  });

  it('follows the light/dark choice whatever the palette: every skin comes in both schemes', () => {
    expect(lookFixedScheme(look('midnight', 'none'))).toBe('dark');
    expect(lookFixedScheme(look('midnight', 'elven'))).toBeUndefined();
    expect(lookScheme(look('midnight', 'elven'), 'light')).toBe('light');
    expect(lookScheme(look('midnight', 'none'), 'light')).toBe('dark');
    expect(lookScheme(look('graphite', 'none'), 'light')).toBe('light');
    // A skin of one's own too, even before the app has loaded it.
    expect(lookFixedScheme(look('porcelain', 'my-x'))).toBeUndefined();
    expect(lookScheme(look('porcelain', 'my-x'), 'dark')).toBe('dark');
  });

  it("gives the browser chrome the skin's background, else the palette's", () => {
    expect(lookBackground(look('midnight', 'dwarf'), 'light')).toBe('#e4e5e7');
    expect(lookBackground(look('graphite', 'dwarf'), 'dark')).toBe('#131416');
    expect(lookBackground(look('midnight', 'none'), 'light')).toBe('#060912');
  });

  it('names the skin and its firing effect on <html>', () => {
    expect(appearanceAttributes(look('mono', 'cosmic-horror'))).toEqual({
      'data-palette': 'mono',
      'data-accent': 'emerald',
      'data-grain': undefined,
      'data-motion': undefined,
      'data-skin': 'cosmic-horror',
      'data-pick-effect': 'rift',
    });
  });
});

describe('appearanceAttributes', () => {
  it('names palette and accent always, grain and motion only when on', () => {
    expect(appearanceAttributes(DEFAULT_APPEARANCE)).toEqual({
      'data-palette': 'graphite',
      'data-accent': 'emerald',
      'data-grain': undefined,
      'data-motion': undefined,
      'data-skin': undefined,
      'data-pick-effect': undefined,
      'data-extreme': undefined,
    });
    expect(
      appearanceAttributes({
        palette: 'aurora',
        accent: 'emerald',
        grain: true,
        reduceMotion: true,
        skin: 'none',
        extreme: true,
      }),
    ).toEqual({
      'data-palette': 'aurora',
      'data-accent': 'emerald',
      'data-grain': '',
      'data-motion': 'reduce',
      'data-skin': undefined,
      'data-pick-effect': undefined,
      'data-extreme': undefined,
    });
  });

  it('turns a skin all the way up only while one is on', () => {
    const dragon = { ...DEFAULT_APPEARANCE, skin: 'dragon' } as const;
    expect(appearanceAttributes(dragon)['data-extreme']).toBeUndefined();
    expect(
      appearanceAttributes({ ...dragon, extreme: true })['data-extreme'],
    ).toBe('');
    // A skin made on the device that has gone (or is not loaded yet) is no skin.
    expect(
      appearanceAttributes({ ...dragon, skin: 'my-gone', extreme: true })[
        'data-extreme'
      ],
    ).toBeUndefined();
  });
});

describe('burstPower', () => {
  it('makes a pick go off bigger with a skin turned all the way up, and only then', () => {
    expect(EXTREME_BURST).toBe(1.75);
    expect(burstPower(DEFAULT_APPEARANCE, 1)).toBe(1);
    expect(burstPower({ ...DEFAULT_APPEARANCE, extreme: true }, 1)).toBe(1);
    expect(burstPower({ ...DEFAULT_APPEARANCE, skin: 'western' }, 0.25)).toBe(
      0.25,
    );
    expect(
      burstPower(
        { ...DEFAULT_APPEARANCE, skin: 'western', extreme: true },
        0.25,
      ),
    ).toBe(0.4375);
  });
});

describe('the head script', () => {
  it('starts a first visit in Graphite and emerald, in the scheme the system prefers', () => {
    expect(runInitScript({})).toEqual({
      'data-theme': 'light',
      'data-palette': 'graphite',
      'data-accent': 'emerald',
    });
    expect(runInitScript({}, true)['data-theme']).toBe('dark');
  });

  it('applies a stored look before the first paint', () => {
    expect(
      runInitScript({
        theme: 'light',
        [APPEARANCE_STORAGE_KEY]: JSON.stringify({
          palette: 'mono',
          accent: 'ink',
          grain: true,
          reduceMotion: true,
        }),
      }),
    ).toEqual({
      'data-theme': 'light',
      'data-palette': 'mono',
      'data-accent': 'ink',
      'data-grain': '',
      'data-motion': 'reduce',
    });
  });

  it("keeps a palette's own scheme over the light/dark choice", () => {
    const stored = (palette: string) => ({
      theme: 'light',
      [APPEARANCE_STORAGE_KEY]: JSON.stringify({ palette }),
    });
    expect(runInitScript(stored('midnight'))['data-theme']).toBe('dark');
    expect(runInitScript(stored('aurora'))['data-theme']).toBe('dark');
    expect(runInitScript({ ...stored('porcelain'), theme: 'dark' })).toEqual(
      expect.objectContaining({ 'data-theme': 'light' }),
    );
  });

  it('ignores names it does not know and a copy it cannot read', () => {
    expect(
      runInitScript({
        [APPEARANCE_STORAGE_KEY]: JSON.stringify({
          palette: 'neon',
          accent: 'lime',
        }),
      }),
    ).toEqual({
      'data-theme': 'light',
      'data-palette': 'graphite',
      'data-accent': 'emerald',
    });
    expect(
      runInitScript({ [APPEARANCE_STORAGE_KEY]: '{' })['data-palette'],
    ).toBe('graphite');
  });

  it("puts a device-made theme's custom properties on the page, safe ones only", () => {
    const attributes = runInitScript({
      [APPEARANCE_STORAGE_KEY]: JSON.stringify({
        properties: {
          '--background': '#fffdf5',
          '--card': 'red;}body{display:none',
          '--pattern': 'none /* x */',
          color: 'red',
        },
      }),
    });
    expect(attributes['style --background']).toBe('#fffdf5');
    expect(
      Object.keys(attributes).filter((name) => name.startsWith('style')),
    ).toEqual(['style --background']);
  });

  it('marks a tab that has already played the opening intro, so a reload paints at once', () => {
    expect(runInitScript({}, false, false, {})['data-intro']).toBeUndefined();
    expect(
      runInitScript({}, false, false, { [INTRO_STORAGE_KEY]: '1' })[
        'data-intro'
      ],
    ).toBe('played');
    // Without sessionStorage the look still applies.
    expect(runInitScript({})['data-palette']).toBe('graphite');
  });

  it("puts a stored skin, its effect and its fonts on the page, over a palette's fixed scheme", () => {
    const attributes = runInitScript({
      theme: 'light',
      [APPEARANCE_STORAGE_KEY]: JSON.stringify({
        palette: 'midnight',
        skin: 'western',
      }),
    });
    expect(attributes).toEqual({
      'data-theme': 'light',
      'data-palette': 'midnight',
      'data-accent': 'emerald',
      'data-skin': 'western',
      'data-pick-effect': 'gunsmoke',
      [`style#${SKIN_FONTS_ID}`]: fontFaceCss(WORLD_SKINS[4], '/Base'),
    });
    expect(SKIN_FONTS_ID).toBe('skin-fonts');
    for (const skin of WORLD_SKINS)
      expect(
        runInitScript({
          [APPEARANCE_STORAGE_KEY]: JSON.stringify({ skin: skin.id }),
        }),
      ).toMatchObject({
        'data-skin': skin.id,
        'data-pick-effect': skin.effect,
        [`style#${SKIN_FONTS_ID}`]: fontFaceCss(skin, '/Base'),
      });
  });

  it('turns a stored skin all the way up before the first paint, and only a skin', () => {
    const run = (stored: Record<string, unknown>) =>
      runInitScript({
        [APPEARANCE_STORAGE_KEY]: JSON.stringify(stored),
      })['data-extreme'];
    expect(run({ skin: 'elven', extreme: true })).toBe('');
    expect(run({ skin: 'elven', extreme: 'true' })).toBeUndefined();
    expect(run({ skin: 'elven' })).toBeUndefined();
    expect(run({ skin: 'none', extreme: true })).toBeUndefined();
    expect(run({ skin: 'pirate', extreme: true })).toBeUndefined();
  });

  it('puts no skin, no effect and no fonts on the page for none or a skin it does not know', () => {
    for (const skin of ['none', 'pirate', 'toString'])
      expect(
        Object.keys(
          runInitScript({
            [APPEARANCE_STORAGE_KEY]: JSON.stringify({
              palette: 'midnight',
              skin,
            }),
          }),
        ),
      ).toEqual(['data-theme', 'data-palette', 'data-accent']);
    expect(
      runInitScript({
        theme: 'light',
        [APPEARANCE_STORAGE_KEY]: JSON.stringify({
          palette: 'midnight',
          skin: 'pirate',
        }),
      })['data-theme'],
    ).toBe('dark');
  });

  it('puts a skin made on the device on the page from the copy the app keeps, if it is the one chosen', () => {
    const copy = { id: 'my-forge', effect: 'forge', css: '[data-skin]{}' };
    const run = (skin: string, stored: unknown = copy) =>
      runInitScript({
        theme: 'light',
        [APPEARANCE_STORAGE_KEY]: JSON.stringify({ palette: 'midnight', skin }),
        [CUSTOM_SKIN_STORAGE_KEY]: JSON.stringify(stored),
      });
    expect(CUSTOM_SKIN_STORAGE_KEY).toBe('appearance-skin');
    expect(run('my-forge')).toEqual({
      'data-theme': 'light',
      'data-palette': 'midnight',
      'data-accent': 'emerald',
      'data-skin': 'my-forge',
      'data-pick-effect': 'forge',
      [`style#${SKIN_FONTS_ID}`]: '[data-skin]{}',
    });
    const none = ['data-theme', 'data-palette', 'data-accent'];
    // Another skin chosen, a copy of another, an id of the wrong shape, no CSS, a copy it cannot read.
    expect(Object.keys(run('my-other'))).toEqual(none);
    expect(Object.keys(run('my-other', { ...copy, id: 'my-forge' }))).toEqual(
      none,
    );
    expect(Object.keys(run('my-x"y', { ...copy, id: 'my-x"y' }))).toEqual(none);
    expect(Object.keys(run('my-forge', { ...copy, css: 1 }))).toEqual(none);
    expect(Object.keys(run('my-forge', null))).toEqual(none);
    expect(run('my-forge', null)['data-theme']).toBe('dark');
    expect(
      Object.keys(
        runInitScript({
          [APPEARANCE_STORAGE_KEY]: JSON.stringify({ skin: 'my-forge' }),
          [CUSTOM_SKIN_STORAGE_KEY]: '{broken',
        }),
      ),
    ).toEqual(none);
    // A built-in wins over a copy that claims its id.
    expect(
      run('dwarf', { ...copy, id: 'dwarf' })[`style#${SKIN_FONTS_ID}`],
    ).toBe(fontFaceCss(WORLD_SKINS[0], '/Base'));
  });

  it('leaves the page to the stylesheet defaults when site data is blocked', () => {
    expect(runInitScript({}, false, true)).toEqual({});
  });

  it('knows every palette and accent the app does, and reads the light/dark choice where useTheme stores it', () => {
    const script = appearanceInitScript();
    for (const name of [...PALETTES, ...ACCENTS, ...SKIN_IDS])
      expect(script).toContain(`"${name}"`);
    // Without a base path the fonts are served from the root.
    expect(script).toContain(JSON.stringify(fontFaceCss(WORLD_SKINS[0], '')));
    expect(script).toContain(`localStorage.getItem('${THEME_STORAGE_KEY}')`);
  });
});

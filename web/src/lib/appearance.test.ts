import { runInNewContext } from 'node:vm';

import { describe, expect, it } from 'vitest';

import {
  ACCENTS,
  APPEARANCE_STORAGE_KEY,
  appearanceAttributes,
  appearanceInitScript,
  backgroundFor,
  DEFAULT_APPEARANCE,
  fixedScheme,
  INTRO_STORAGE_KEY,
  normalizeAppearance,
  PALETTES,
  parseAppearance,
  schemeFor,
} from './appearance';
import { THEME_STORAGE_KEY } from './useTheme';

/** Runs the head script against a stand-in for the page: what localStorage holds and what the OS prefers. */
function runInitScript(
  stored: Record<string, string>,
  systemDark = false,
  throwing = false,
  session?: Record<string, string>,
): Record<string, string> {
  const attributes: Record<string, string> = {};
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
  runInNewContext(appearanceInitScript(), {
    document: { documentElement },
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

  it('turns grain and reduced motion on only for a real true', () => {
    expect(normalizeAppearance({ grain: true, reduceMotion: true })).toEqual({
      ...DEFAULT_APPEARANCE,
      grain: true,
      reduceMotion: true,
    });
    expect(normalizeAppearance({ grain: 'true', reduceMotion: 1 })).toEqual(
      DEFAULT_APPEARANCE,
    );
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

describe('appearanceAttributes', () => {
  it('names palette and accent always, grain and motion only when on', () => {
    expect(appearanceAttributes(DEFAULT_APPEARANCE)).toEqual({
      'data-palette': 'graphite',
      'data-accent': 'indigo',
      'data-grain': undefined,
      'data-motion': undefined,
    });
    expect(
      appearanceAttributes({
        palette: 'aurora',
        accent: 'emerald',
        grain: true,
        reduceMotion: true,
      }),
    ).toEqual({
      'data-palette': 'aurora',
      'data-accent': 'emerald',
      'data-grain': '',
      'data-motion': 'reduce',
    });
  });
});

describe('the head script', () => {
  it('starts a first visit in Graphite and indigo, in the scheme the system prefers', () => {
    expect(runInitScript({})).toEqual({
      'data-theme': 'light',
      'data-palette': 'graphite',
      'data-accent': 'indigo',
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
      'data-accent': 'indigo',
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

  it('leaves the page to the stylesheet defaults when site data is blocked', () => {
    expect(runInitScript({}, false, true)).toEqual({});
  });

  it('knows every palette and accent the app does, and reads the light/dark choice where useTheme stores it', () => {
    const script = appearanceInitScript();
    for (const name of [...PALETTES, ...ACCENTS])
      expect(script).toContain(`"${name}"`);
    expect(script).toContain(`localStorage.getItem('${THEME_STORAGE_KEY}')`);
  });
});

import { describe, expect, it } from 'vitest';

import { checkTokens } from './themeCheck';
import {
  applyProperties,
  printRule,
  schemesOf,
  themeProperties,
  themeStylesheet,
} from './themeCss';
import {
  accent,
  ACCENT_DEFINITIONS,
  theme,
  THEMES,
  type ThemeDefinition,
} from './themes';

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

describe('printRule', () => {
  /** The declarations of the print rule, name to value. */
  const declarations = (css: string) =>
    Object.fromEntries(
      css
        .replace(/^@media print\{:root\{/, '')
        .replace(/\}\}$/, '')
        .split(';')
        .filter(Boolean)
        .map((declaration) => {
          const colon = declaration.indexOf(':');
          return [declaration.slice(0, colon), declaration.slice(colon + 1)];
        }),
    );

  it("prints in Mono's light scheme with the ink accent, every token important", () => {
    const css = printRule();
    expect(css.startsWith('@media print{:root{color-scheme:light;')).toBe(true);
    const tokens = declarations(css);
    expect(tokens['--background']).toBe('#ffffff !important');
    expect(tokens['--foreground']).toBe('#000000 !important');
    expect(tokens['--chart-bar']).toBe('#6b6b6b !important');
    expect(tokens['--accent']).toBe('#18181b !important');
    expect(tokens['--chart-highlight']).toBe('#18181b !important');
    expect(tokens['--card-shadow']).toBe('none !important');
    const values = Object.entries(tokens).filter(
      ([name]) => name !== 'color-scheme',
    );
    expect(values.length).toBeGreaterThan(20);
    expect(values.every(([, value]) => value.endsWith(' !important'))).toBe(
      true,
    );
  });

  it('takes any theme and accent, and closes the rule at the end of the stylesheet', () => {
    const tokens = declarations(printRule(theme('porcelain'), accent('rose')));
    expect(tokens['--background']).toBe('#f6f7f9 !important');
    expect(tokens['--accent']).toBe('#be123c !important');
    expect(themeStylesheet().split('\n').at(-1)).toBe(printRule());
  });
});

describe('themeStylesheet', () => {
  const css = themeStylesheet();

  it('is what src/app/themes/tokens.css holds (regenerate with `npx vitest run -u`)', async () => {
    await expect(
      `/* Generated from src/appearance/themes.ts by src/appearance/themeCss.test.ts: edit the registry, then run \`npx vitest run -u\`. */\n${css}\n`,
    ).toMatchFileSnapshot('../app/themes/tokens.css');
  });

  it('puts the base theme with the default accent on :root and the dark scheme', () => {
    const light = rule(css, ":root,[data-theme='light']");
    expect(light['color-scheme']).toBe('light');
    expect(light['--background']).toBe('#fafafa');
    expect(light['--accent']).toBe('#036b4f');
    expect(light['--chart-highlight']).toBe('#036b4f');
    expect(rule(css, "[data-theme='dark']")['--accent']).toBe('#4fe0b0');
  });

  it('fills buttons brighter on a light screen for the accent that has such a shade, and only there', () => {
    expect(css.match(/@media screen\{[^\n]*/g)).toEqual([
      "@media screen{[data-theme='light'][data-accent='emerald']:not([data-skin]){--accent-fill:#4fe0b0;--accent-fill-hover:#3dcf9f;--accent-fill-foreground:#03140d;}}",
    ]);
  });

  it('keys a one-scheme theme on its palette and a two-scheme one on palette and scheme', () => {
    expect(rule(css, "[data-palette='midnight']")).toMatchObject({
      'color-scheme': 'dark',
      '--background': '#060912',
    });
    expect(
      rule(css, "[data-palette='mono'][data-theme='dark']")['--background'],
    ).toBe('#000000');
    expect(
      rule(css, "[data-palette='mono'][data-theme='light']")['--background'],
    ).toBe('#ffffff');
  });

  it('gives themes no accent tokens and accents nothing else, so any theme goes with any accent', () => {
    for (const entry of THEMES.slice(1))
      for (const scheme of schemesOf(entry)) {
        const selector =
          schemesOf(entry).length === 1
            ? `[data-palette='${entry.id}']`
            : `[data-palette='${entry.id}'][data-theme='${scheme}']`;
        expect(
          Object.keys(rule(css, selector)).filter((name) =>
            name.startsWith('--accent'),
          ),
        ).toEqual([]);
      }
    for (const { id } of ACCENT_DEFINITIONS.slice(1)) {
      const expected = [
        '--accent',
        '--accent-foreground',
        '--accent-hover',
        '--chart-highlight',
      ];
      expect(Object.keys(rule(css, `[data-accent='${id}']`)).sort()).toEqual(
        expected,
      );
      expect(
        Object.keys(
          rule(css, `[data-theme='dark'][data-accent='${id}']`),
        ).sort(),
      ).toEqual(expected);
    }
  });

  it('lists the base first, so later, more specific themes win', () => {
    expect(css.indexOf(':root')).toBe(0);
    expect(css.indexOf("[data-palette='midnight']")).toBeGreaterThan(
      css.indexOf("[data-theme='dark']{"),
    );
  });
});

describe('themeProperties', () => {
  it('is the base theme completed by the theme and the accent, ready to set on a style', () => {
    const properties = themeProperties(theme('aurora'), 'dark', accent('rose'));
    expect(properties['--background']).toBe('#0a0910');
    expect(properties['--aurora-2']).toBe('#2dd4bf');
    expect(properties['--accent']).toBe('#fb7185');
    expect(properties['--chart-highlight']).toBe('#fb7185');
  });

  it('falls back to the scheme a theme has, and drops what could break out of a declaration', () => {
    const custom: ThemeDefinition = {
      id: 'custom',
      schemes: {
        light: {
          ...THEMES[0].schemes.light,
          background: '#fffdf5',
          pattern: 'url(x.png); color: red',
          'Bad Name': 'red',
        },
      },
    };
    const properties = themeProperties(custom, 'dark');
    expect(properties['--background']).toBe('#fffdf5');
    expect(properties['--pattern']).toBeUndefined();
    expect(Object.keys(properties)).not.toContain('--Bad Name');
  });

  it('gives every built-in look a complete, passing set of tokens', () => {
    for (const entry of THEMES)
      for (const scheme of schemesOf(entry))
        for (const { id } of ACCENT_DEFINITIONS) {
          const properties = themeProperties(entry, scheme, accent(id));
          const tokens = Object.fromEntries(
            Object.entries(properties).map(([name, value]) => [
              name.slice(2),
              value,
            ]),
          );
          expect(checkTokens(tokens)).toEqual([]);
        }
  });
});

describe('applyProperties', () => {
  it('sets safe custom properties and takes them off again', () => {
    const set = new Map<string, string>();
    const element = {
      style: {
        setProperty: (name: string, value: string | null) => {
          set.set(name, value ?? '');
        },
        removeProperty: (name: string) => {
          set.delete(name);
          return '';
        },
      },
    };
    const remove = applyProperties(element, {
      '--background': '#000000',
      '--card': 'red;}body{display:none',
      color: 'red',
      'x--muted': 'red',
      '--muted bad': 'red',
    });
    expect([...set.keys()]).toEqual(['--background']);
    remove();
    expect(set.size).toBe(0);
  });
});

describe('the registry', () => {
  it('falls back to the default theme and accent for an id it does not know', () => {
    expect(theme('nope')).toBe(THEMES[0]);
    expect(accent('nope')).toBe(ACCENT_DEFINITIONS[0]);
  });

  it('is plain data: it survives a trip through JSON unchanged', () => {
    expect(JSON.parse(JSON.stringify(THEMES))).toEqual(THEMES);
    expect(JSON.parse(JSON.stringify(ACCENT_DEFINITIONS))).toEqual(
      ACCENT_DEFINITIONS,
    );
  });
});

import { describe, expect, it } from 'vitest';

import {
  checkTokens,
  contrast,
  ensureContrast,
  isSafeValue,
  luminance,
  parseHex,
  resolveTokens,
  type ResolvedTokens,
} from './themeCheck';
import { ACCENT_DEFINITIONS, THEMES } from './themes';

const graphiteLight = resolveTokens(
  THEMES[0].schemes.light,
  ACCENT_DEFINITIONS[0].light,
);

describe('colours', () => {
  it('reads #rrggbb and nothing else', () => {
    expect(parseHex('#FF8000')).toEqual([255, 128, 0]);
    expect(parseHex('#fff')).toBeUndefined();
    expect(parseHex('red')).toBeUndefined();
    expect(() => luminance('red')).toThrow();
  });

  it('works out WCAG luminance and contrast', () => {
    expect(luminance('#ffffff')).toBeCloseTo(1);
    expect(luminance('#000000')).toBe(0);
    expect(contrast('#ffffff', '#000000')).toBeCloseTo(21);
  });
});

describe('isSafeValue', () => {
  it('lets CSS values through and stops anything that ends a declaration or a rule', () => {
    expect(
      isSafeValue(
        'radial-gradient(50% 50% at 0 0, rgb(1 2 3 / 0.5), transparent)',
      ),
    ).toBe(true);
    expect(isSafeValue('red; background: blue')).toBe(false);
    expect(isSafeValue('red}body{color:red')).toBe(false);
    expect(isSafeValue('red /* comment */')).toBe(false);
    expect(isSafeValue('url(javascript:alert(1))')).toBe(false);
  });
});

describe('checkTokens', () => {
  it('passes a built-in look', () => {
    expect(checkTokens(graphiteLight)).toEqual([]);
  });

  it('reports missing tokens, colours that are not #rrggbb and unsafe values before any contrast', () => {
    const rest: Record<string, string> = { ...graphiteLight };
    delete rest.foreground;
    expect(checkTokens(rest)).toContainEqual({
      kind: 'missing',
      token: 'foreground',
    });
    expect(checkTokens({ ...graphiteLight, card: 'white' })).toEqual([
      { kind: 'notHex', token: 'card', value: 'white' },
    ]);
    expect(
      checkTokens({ ...graphiteLight, ambient: 'none; color: red' }),
    ).toEqual([
      { kind: 'unsafe', token: 'ambient', value: 'none; color: red' },
    ]);
  });

  it('names each pair below its minimum, with the ratio it reaches', () => {
    const issues = checkTokens({
      ...graphiteLight,
      'muted-foreground': '#a0a0a0',
    });
    expect(issues.map((issue) => issue.kind)).toEqual([
      'contrast',
      'contrast',
      'contrast',
    ]);
    expect(issues[0]).toMatchObject({
      token: 'muted-foreground',
      on: 'background',
      required: 4.5,
    });
  });
});

describe('ensureContrast', () => {
  it('pulls failing text and marks towards black or white until they pass, surfaces untouched', () => {
    const chosen: ResolvedTokens = {
      ...graphiteLight,
      'muted-foreground': '#b0b0b0',
      accent: '#a5b4fc',
      'control-border': '#dddddd',
    };
    const fixed = ensureContrast(chosen);
    expect(checkTokens(fixed)).toEqual([]);
    expect(fixed.background).toBe(chosen.background);
    expect(fixed.card).toBe(chosen.card);
    expect(luminance(fixed['muted-foreground'])).toBeLessThan(
      luminance(chosen['muted-foreground']),
    );
  });

  it('lightens on a dark page, and moves the text, not the page, for the inverted pair', () => {
    const dark = resolveTokens(
      THEMES[0].schemes.dark,
      ACCENT_DEFINITIONS[0].dark,
    );
    const fixed = ensureContrast({
      ...dark,
      foreground: '#303036',
      'muted-foreground': '#404048',
    });
    expect(checkTokens(fixed)).toEqual([]);
    expect(fixed.background).toBe(dark.background);
    expect(luminance(fixed.foreground)).toBeGreaterThan(luminance('#303036'));
  });

  it('leaves a look with missing or malformed tokens for checkTokens to report', () => {
    const broken = { ...graphiteLight, card: 'white' };
    expect(ensureContrast(broken)).toBe(broken);
  });
});

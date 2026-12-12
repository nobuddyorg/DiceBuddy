import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  clears,
  FIT_STEPS,
  fitContrast,
  minContrast,
  mix,
  type Toward,
} from './colourFit';
import { contrast, luminance, toHex } from './themeCheck';

const hex = fc
  .tuple(
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
    fc.integer({ min: 0, max: 255 }),
  )
  .map(toHex);

describe('mix', () => {
  it('goes from one colour to the other, channel by channel, rounded', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff');
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#FF0000', '#0000ff', 0.25)).toBe('#bf0040');
    expect(mix('#204060', '#204060', 0.7)).toBe('#204060');
  });
});

describe('minContrast', () => {
  it('is the weakest contrast against the colours given', () => {
    expect(minContrast('#000000', ['#ffffff'])).toBe(21);
    expect(minContrast('#000000', ['#ffffff', '#777777', '#eeeeee'])).toBe(
      contrast('#000000', '#777777'),
    );
  });
});

describe('clears', () => {
  it('passes a colour at or over the ratio against every colour given', () => {
    const ratio = contrast('#777777', '#ffffff');
    expect(clears('#777777', ['#ffffff'], ratio)).toBe(true);
    expect(clears('#777777', ['#ffffff'], ratio + 1e-9)).toBe(false);
    expect(clears('#000000', ['#ffffff', '#777777'], 4.5)).toBe(true);
    expect(clears('#000000', ['#ffffff', '#333333'], 4.5)).toBe(false);
  });
});

describe('fitContrast', () => {
  it('keeps a colour that clears the ratio exactly', () => {
    const ratio = contrast('#777777', '#ffffff');
    expect(fitContrast('#777777', ['#ffffff'], ratio, 'darker')).toBe(
      '#777777',
    );
  });

  it('keeps a colour that already clears the ratio, as lowercase #rrggbb', () => {
    expect(fitContrast('#1F1A16', ['#ffffff'], 4.5, 'darker')).toBe('#1f1a16');
    expect(fitContrast('#eeeeee', ['#111111'], 4.5, 'lighter')).toBe('#eeeeee');
  });

  it('moves a failing colour towards black or white just far enough', () => {
    // Grey text on white: darkened to the first hundredth that reaches 4.5:1.
    const darker = fitContrast('#aaaaaa', ['#ffffff'], 4.5, 'darker')!;
    expect(contrast(darker, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(luminance(darker)).toBeLessThan(luminance('#aaaaaa'));
    expect(darker).toBe('#757575');
    const lighter = fitContrast('#555555', ['#000000'], 7, 'lighter')!;
    expect(contrast(lighter, '#000000')).toBeGreaterThanOrEqual(7);
    expect(lighter).toBe('#969696');
  });

  it('clears every colour given, not just one', () => {
    const fitted = fitContrast(
      '#aaaaaa',
      ['#ffffff', '#dddddd'],
      4.5,
      'darker',
    )!;
    expect(minContrast(fitted, ['#ffffff', '#dddddd'])).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(fitted).toBe('#616161');
  });

  it('can reach black or white itself, at the last step', () => {
    // Only pure black clears 20:1 on white.
    expect(fitContrast('#ffffff', ['#ffffff'], 20.9, 'darker')).toBe('#000000');
    expect(fitContrast('#000000', ['#000000'], 20.9, 'lighter')).toBe(
      '#ffffff',
    );
  });

  it('gives up when not even black or white would do', () => {
    expect(fitContrast('#555555', ['#000000'], 4.5, 'darker')).toBeUndefined();
    expect(fitContrast('#aaaaaa', ['#ffffff'], 4.5, 'lighter')).toBeUndefined();
    expect(fitContrast('#000000', ['#ffffff'], 22, 'darker')).toBeUndefined();
  });

  it('with `beyond`, also lands past every colour given, not merely far enough from it', () => {
    // A very dark page clears an orange by 3:1 too, but a light page has to be lighter than what is drawn on it.
    expect(fitContrast('#202020', ['#c75b00'], 3, 'lighter')).toBe('#202020');
    const page = fitContrast('#202020', ['#c75b00'], 3, 'lighter', true)!;
    expect(luminance(page)).toBeGreaterThan(luminance('#c75b00'));
    expect(page).toBe('#d9d9d9');
    const night = fitContrast('#e0e0e0', ['#56b4e9'], 3, 'darker', true)!;
    expect(luminance(night)).toBeLessThan(luminance('#56b4e9'));
    expect(night).toBe('#575757');
    // Past means strictly past: the same lightness is not beyond.
    expect(fitContrast('#808080', ['#808080'], 1, 'lighter', true)).toBe(
      '#818181',
    );
    expect(fitContrast('#808080', ['#808080'], 1, 'darker', true)).toBe(
      '#7f7f7f',
    );
    // Every colour given, not just one.
    expect(
      fitContrast('#808080', ['#000000', '#a0a0a0'], 1, 'lighter', true),
    ).toBe('#a1a1a1');
  });

  it('finds the nearest passing colour: one step less would fail', () => {
    fc.assert(
      fc.property(
        hex,
        fc.array(hex, { minLength: 1, maxLength: 3 }),
        fc.constantFrom<Toward>('darker', 'lighter'),
        fc.constantFrom(3, 4.5),
        (colour, against, toward, ratio) => {
          const fitted = fitContrast(colour, against, ratio, toward);
          if (fitted === undefined) {
            const end = toward === 'darker' ? '#000000' : '#ffffff';
            expect(minContrast(end, against)).toBeLessThan(ratio);
            return;
          }
          expect(minContrast(fitted, against)).toBeGreaterThanOrEqual(ratio);
          const end = toward === 'darker' ? '#000000' : '#ffffff';
          const step = Array.from({ length: FIT_STEPS + 1 }, (_, index) =>
            mix(colour, end, index / FIT_STEPS),
          ).indexOf(fitted);
          if (step > 0)
            expect(
              minContrast(mix(colour, end, (step - 1) / FIT_STEPS), against),
            ).toBeLessThan(ratio);
        },
      ),
    );
  });

  it('moves in hundredths', () => {
    expect(FIT_STEPS).toBe(100);
  });
});

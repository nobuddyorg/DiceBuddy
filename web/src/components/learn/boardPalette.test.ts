import { describe, expect, it } from 'vitest';

import { rgbOf, withAlpha } from './boardPalette';

describe('colours', () => {
  it('reads the forms a browser hands back', () => {
    expect(rgbOf('#4f46e5')).toEqual([79, 70, 229]);
    expect(rgbOf('#fff')).toEqual([255, 255, 255]);
    expect(rgbOf('rgb(129, 140, 248)')).toEqual([129, 140, 248]);
    expect(rgbOf('rgba(9, 9, 11, 0.5)')).toEqual([9, 9, 11]);
    expect(rgbOf('color(srgb 1 0.5 0)')).toEqual([255, 128, 0]);
    expect(rgbOf('oklch(0.5 0.2 270)')).toBeUndefined();
  });

  it('adds an alpha where it can, and leaves other colours alone', () => {
    expect(withAlpha('rgb(79, 70, 229)', 0.25)).toBe('rgb(79 70 229 / 0.25)');
    expect(withAlpha('oklch(0.5 0.2 270)', 0.25)).toBe('oklch(0.5 0.2 270)');
  });
});

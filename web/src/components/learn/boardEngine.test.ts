import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { slotPosition } from '@/engine/board';

import { boardGeometry, boardHeight, rgbOf, withAlpha } from './boardEngine';

describe('board geometry', () => {
  it('fits pegs, bins and labels into the board for any width and number of bins', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 280, max: 1200 }),
        fc.integer({ min: 0, max: 45 }),
        (width, rows) => {
          const g = boardGeometry(width, rows);
          expect(g.height).toBe(boardHeight(width));
          // The slots span the board between its margins.
          expect(g.left + (rows + 1) * g.slot).toBeCloseTo(width - g.left, 9);
          // Pegs above the bins, the bins above the floor, the floor above the labels.
          expect(g.top).toBeGreaterThan(0);
          expect(g.exit).toBeGreaterThanOrEqual(g.top);
          expect(g.binTop).toBeGreaterThan(g.exit);
          expect(g.base - g.binTop).toBeGreaterThan(100);
          expect(g.base).toBeLessThan(g.height);
          // Every peg and every landing spot is on the board.
          for (const position of [
            slotPosition(rows, 0, 0),
            slotPosition(rows, rows, 0),
            slotPosition(rows, rows, rows),
          ]) {
            const x = g.left + position * g.slot;
            expect(x).toBeGreaterThan(0);
            expect(x).toBeLessThan(width);
          }
          expect(g.ballR).toBeGreaterThanOrEqual(2);
          expect(g.pegR).toBeGreaterThanOrEqual(1);
        },
      ),
    );
  });

  it('lays a board out the same way every time', () => {
    expect(boardGeometry(390, 15)).toEqual(boardGeometry(390, 15));
    expect(boardHeight(300)).toBe(340);
    expect(boardHeight(600)).toBe(432);
    expect(boardHeight(2000)).toBe(500);
  });
});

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

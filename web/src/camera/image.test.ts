import { describe, expect, it } from 'vitest';

import {
  colourAt,
  colourDistance,
  fitQuadratic,
  histogram,
  median,
  otsu,
  quadraticTerms,
  solve,
  surfaceAt,
} from './image';

describe('colours', () => {
  it('reads a pixel and measures the distance between colours', () => {
    const image = {
      width: 2,
      height: 1,
      data: Uint8ClampedArray.from([1, 2, 3, 255, 10, 20, 30, 255]),
    };
    expect(colourAt(image, 1)).toEqual([10, 20, 30]);
    expect(colourDistance([0, 0, 0], [3, 4, 12])).toBe(13);
  });
});

describe('otsu', () => {
  it('splits two groups between them', () => {
    const counts = new Array<number>(10).fill(0);
    counts[2] = 50;
    counts[3] = 50;
    counts[7] = 30;
    counts[8] = 30;
    expect(otsu(counts)).toBe(3);
  });

  it('weighs both classes, not only the larger one', () => {
    // 90 at 1, 10 at 9: any split from 1 to 8 parts them; the first that does is taken.
    const counts = new Array<number>(10).fill(0);
    counts[1] = 90;
    counts[9] = 10;
    expect(otsu(counts)).toBe(1);
    counts[1] = 10;
    counts[5] = 40;
    counts[9] = 90;
    expect(otsu(counts)).toBe(5);
  });

  it('takes the split with the most variance between the classes, not the most even one or the widest apart', () => {
    // Splitting 0 and 1 from 10 parts the classes further apart than 0 from 1 and 10, at the same sizes.
    const counts = new Array<number>(11).fill(0);
    counts[0] = 50;
    counts[1] = 50;
    counts[10] = 50;
    expect(otsu(counts)).toBe(1);
    // The lone 10 at 0 stand apart from the 60 at 8 and 9; splitting those two would leave 0 and 8 together.
    const lone = new Array<number>(10).fill(0);
    lone[0] = 10;
    lone[8] = 30;
    lone[9] = 30;
    expect(otsu(lone)).toBe(0);
  });

  it('gives the only level of a histogram with one, and −1 for an empty one', () => {
    expect(otsu([0, 0, 4, 0])).toBe(2);
    expect(otsu([0, 0, 0])).toBe(-1);
  });
});

describe('histogram', () => {
  it('counts rounded values and puts larger ones at the top', () => {
    expect(histogram([0.4, 0.6, 1, 3, 9], 4)).toEqual([1, 2, 0, 2]);
    expect(histogram([255.4, 300])).toHaveLength(256);
    expect(histogram([300])[255]).toBe(1);
  });
});

describe('solve', () => {
  it('solves a system, pivoting past a zero', () => {
    expect(
      solve(
        [
          [0, 2, 1],
          [1, 1, 1],
          [2, 1, 3],
        ],
        [5, 4, 7],
      )?.map((v) => Math.round(v * 1e9) / 1e9),
    ).toEqual([1, 2, 1].map((v) => v + 0));
  });

  it('picks the largest pivot, so a tiny one does not blow up', () => {
    const solution = solve(
      [
        [1e-10, 1],
        [1, 1],
      ],
      [1, 2],
    ) as number[];
    expect(solution[0]).toBeCloseTo(1, 9);
    expect(solution[1]).toBeCloseTo(1, 9);
  });

  it('solves on a pivot as small as 1e-12, and gives up below it', () => {
    expect(solve([[1e-12]], [1])).toEqual([1e12]);
    expect(solve([[9e-13]], [1])).toBeUndefined();
  });

  it('has no answer for a singular system', () => {
    expect(
      solve(
        [
          [1, 2],
          [2, 4],
        ],
        [1, 2],
      ),
    ).toBeUndefined();
  });
});

describe('quadratic surfaces', () => {
  it('has the terms 1, x, y, x², xy, y²', () => {
    expect(quadraticTerms(2, 3)).toEqual([1, 2, 3, 4, 6, 9]);
  });

  it('recovers a surface from samples of it', () => {
    const truth = [10, -2, 3, 0.5, -1, 2];
    const xs: number[] = [];
    const ys: number[] = [];
    const values: number[] = [];
    for (let x = -1; x <= 1; x += 0.5)
      for (let y = -1; y <= 1; y += 0.5) {
        xs.push(x);
        ys.push(y);
        values.push(surfaceAt(truth, x, y));
      }
    const fitted = fitQuadratic(xs, ys, values) as number[];
    fitted.forEach((c, i) => expect(c).toBeCloseTo(truth[i], 9));
    expect(surfaceAt(truth, 1, -1)).toBe(10 - 2 - 3 + 0.5 + 1 + 2);
  });

  it('cannot fit one to samples along a line', () => {
    expect(
      fitQuadratic([0, 1, 2, 3, 4, 5], [0, 0, 0, 0, 0, 0], [1, 2, 3, 4, 5, 6]),
    ).toBeUndefined();
  });
});

describe('median', () => {
  it('takes the middle value, the upper of two', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(3);
    expect(median([])).toBeNaN();
  });
});

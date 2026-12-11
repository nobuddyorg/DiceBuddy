import { describe, expect, it } from 'vitest';

import { HEAVY_TEST_TIMEOUT } from '@/lib/testTimeouts';

import type { Region } from './components';
import {
  atCentre,
  choosePips,
  confidence,
  deeperThan,
  detectDice,
  isDieShape,
  isPip,
  MIN_SIDE,
  rimOf,
  runTogether,
  tableColour,
  touchesFrame,
} from './detect';
import { fitQuadratic, surfaceAt, type Colour, type RgbaImage } from './image';

/** Pip centres of each value, in shares of the side from the face's centre. */
const LAYOUT: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
  9: [-1, 0, 1].flatMap((x) =>
    [-1, 0, 1].map((y) => [x, y] as [number, number]),
  ),
};

interface Die {
  x: number;
  y: number;
  side: number;
  value: number;
  angle?: number;
  /** Width over height, for a domino. */
  stretch?: number;
  pips?: [number, number][];
  pipRadius?: number;
  /** A soft bright spot on the face, at this offset (shares of the side). */
  glint?: [number, number];
}

/** A picture: dice as squares with round pips, at any angle, on a table lit as `light` says; two by two samples a pixel. */
function paint({
  width = 200,
  height = 120,
  table = [30, 90, 50] as Colour,
  face = [235, 235, 230] as Colour,
  pip = [20, 20, 20] as Colour,
  light = (x: number, y: number) => 1 + 0 * x * y,
  dice = [] as Die[],
}): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  const colourAt = (px: number, py: number): Colour => {
    for (const die of dice) {
      const angle = die.angle ?? 0;
      const dx = px - die.x;
      const dy = py - die.y;
      const u = dx * Math.cos(angle) + dy * Math.sin(angle);
      const v = -dx * Math.sin(angle) + dy * Math.cos(angle);
      const halfWidth = (die.side * (die.stretch ?? 1)) / 2;
      if (Math.abs(u) > halfWidth || Math.abs(v) > die.side / 2) continue;
      for (const [ox, oy] of die.pips ?? LAYOUT[die.value]) {
        if (
          Math.hypot(u - ox * 0.27 * die.side, v - oy * 0.27 * die.side) <
          (die.pipRadius ?? 0.1) * die.side
        )
          return pip;
      }
      if (die.glint) {
        const g = Math.hypot(
          u / die.side - die.glint[0],
          v / die.side - die.glint[1],
        );
        const shine = Math.max(0, 1 - g / 0.15) * 0.55;
        return face.map((c) => c + (255 - c) * shine) as unknown as Colour;
      }
      return face;
    }
    return table;
  };
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0];
      for (const [sx, sy] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.25, 0.75],
        [0.75, 0.75],
      ]) {
        const c = colourAt(x + sx, y + sy);
        for (let k = 0; k < 3; k++) sum[k] += c[k] / 4;
      }
      for (let k = 0; k < 3; k++)
        data[(y * width + x) * 4 + k] = sum[k] * light(x / width, y / height);
      data[(y * width + x) * 4 + 3] = 255;
    }
  return { width, height, data };
}

const values = (image: RgbaImage) => detectDice(image).map((d) => d.value);

describe('detectDice', { timeout: HEAVY_TEST_TIMEOUT }, () => {
  const row = (side = 40) =>
    [1, 2, 3, 4, 5, 6].map((value, i) => ({
      x: 40 + i * 64,
      y: 60,
      side,
      value,
    }));

  it('reads dark pips on light dice, left to right, and is sure of them', () => {
    const found = detectDice(paint({ width: 420, dice: row() }));
    expect(found.map((d) => d.value)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(found.map((d) => d.pips)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const die of found) {
      expect(die.confidence).toBeGreaterThan(0.9);
      expect(die.side).toBeGreaterThan(39);
      expect(die.side).toBeLessThan(41);
    }
    // Pixel 20 to 59 across: the centre of those pixels.
    expect(found[0].x).toBeCloseTo(39.5, 5);
    expect(found[0].y).toBeCloseTo(59.5, 5);
    expect(found[0].box).toEqual({ x: 20, y: 40, width: 40, height: 40 });
  });

  it('reads light pips on dark dice on a light table', () => {
    expect(
      values(
        paint({
          width: 420,
          table: [225, 222, 210],
          face: [25, 25, 30],
          pip: [245, 245, 245],
          dice: row(),
        }),
      ),
    ).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('reads coloured dice whose grey would match the table', () => {
    // A red die on green felt: in grey they are alike, in colour they are not.
    expect(
      values(
        paint({
          table: [40, 110, 60],
          face: [200, 30, 30],
          pip: [250, 250, 250],
          dice: [{ x: 100, y: 60, side: 44, value: 5 }],
        }),
      ),
    ).toEqual([5]);
  });

  it('reads dice turned to any angle, under a lamp to one side with dark corners', () => {
    const light = (x: number, y: number) =>
      0.55 + 0.7 * x - 0.6 * ((x - 0.5) ** 2 + (y - 0.5) ** 2);
    const found = detectDice(
      paint({
        width: 300,
        light,
        dice: [
          { x: 60, y: 60, side: 44, value: 4, angle: 0.5 },
          { x: 150, y: 60, side: 44, value: 6, angle: 0.8 },
          { x: 240, y: 60, side: 44, value: 3, angle: 1.2 },
        ],
      }),
    );
    expect(found.map((d) => d.value)).toEqual([4, 6, 3]);
    // The die itself, not the box around it, which takes in the table at its corners.
    for (const die of found) expect(Math.abs(die.side - 44)).toBeLessThan(1.5);
  });

  it('reads big pips that cover most of the face, from the colour of the face between them', () => {
    expect(
      values(
        paint({
          dice: [{ x: 100, y: 60, side: 40, value: 4, pipRadius: 0.19 }],
        }),
      ),
    ).toEqual([4]);
  });

  it('finds nothing on an empty table, or in a picture too small to hold a die', () => {
    expect(detectDice(paint({}))).toEqual([]);
    expect(detectDice(paint({ width: 2, height: 2 }))).toEqual([]);
  });

  it('leaves out what is no die: cut off by the frame, too small, too long, too big, or blank', () => {
    expect(
      values(
        paint({
          width: 400,
          height: 140,
          dice: [
            { x: 10, y: 70, side: 40, value: 5 },
            { x: 60, y: 70, side: MIN_SIDE - 3, value: 1, pipRadius: 0.2 },
            { x: 150, y: 70, side: 40, value: 6, stretch: 2 },
            { x: 240, y: 70, side: 40, value: 2, pips: [] },
            { x: 330, y: 70, side: 40, value: 3 },
          ],
        }),
      ),
    ).toEqual([3]);
    expect(
      values(
        paint({
          width: 100,
          height: 80,
          dice: [{ x: 50, y: 40, side: 60, value: 1 }],
        }),
      ),
    ).toEqual([]);
  });

  it('counts more pips than a d6 has, with no value and no confidence', () => {
    const [die] = detectDice(
      paint({ dice: [{ x: 100, y: 60, side: 60, value: 9, pipRadius: 0.08 }] }),
    );
    expect(die).toMatchObject({ pips: 9, value: undefined, confidence: 0 });
  });

  it('does not count a glint of light as a pip', () => {
    expect(
      values(
        paint({
          table: [220, 220, 215],
          face: [30, 40, 150],
          pip: [250, 250, 250],
          dice: [{ x: 100, y: 60, side: 60, value: 2, glint: [0.25, -0.25] }],
        }),
      ),
    ).toEqual([2]);
  });

  it('counts two pips run together as two', () => {
    expect(
      values(
        paint({
          dice: [
            {
              x: 100,
              y: 60,
              side: 60,
              value: 4,
              pips: [
                [-1, -1],
                [1, -1],
                [-1, 0.55],
                [-1, 1],
                [1, 1],
              ],
            },
          ],
        }),
      ),
    ).toEqual([5]);
  });
});

describe('touchesFrame', () => {
  const at = (minX: number, minY: number, maxX: number, maxY: number) => ({
    ...region(1, 1, 1),
    minX,
    minY,
    maxX,
    maxY,
  });

  it('tells a region that reaches any edge of the picture from one inside it', () => {
    expect(touchesFrame(at(1, 1, 8, 6), 10, 8)).toBe(false);
    expect(touchesFrame(at(0, 1, 8, 6), 10, 8)).toBe(true);
    expect(touchesFrame(at(1, 0, 8, 6), 10, 8)).toBe(true);
    expect(touchesFrame(at(1, 1, 9, 6), 10, 8)).toBe(true);
    expect(touchesFrame(at(1, 1, 8, 7), 10, 8)).toBe(true);
  });
});

describe('isDieShape', () => {
  const square = { cx: 0, cy: 0, elongation: 1, compactness: 1 };

  it('takes a die from 14 pixels a side up to a quarter of the picture', () => {
    expect(isDieShape(MIN_SIDE * MIN_SIDE, 10_000, square)).toBe(true);
    expect(isDieShape(MIN_SIDE * MIN_SIDE - 1, 10_000, square)).toBe(false);
    expect(isDieShape(2500, 10_000, square)).toBe(true);
    expect(isDieShape(2501, 10_000, square)).toBe(false);
  });

  it('takes an outline up to 1.5 times as long as wide, and within a quarter of a square’s compactness', () => {
    expect(isDieShape(400, 10_000, { ...square, elongation: 1.5 })).toBe(true);
    expect(isDieShape(400, 10_000, { ...square, elongation: 1.51 })).toBe(
      false,
    );
    expect(isDieShape(400, 10_000, { ...square, compactness: 1.25 })).toBe(
      true,
    );
    expect(isDieShape(400, 10_000, { ...square, compactness: 0.75 })).toBe(
      true,
    );
    expect(isDieShape(400, 10_000, { ...square, compactness: 1.26 })).toBe(
      false,
    );
    expect(isDieShape(400, 10_000, { ...square, compactness: 0.74 })).toBe(
      false,
    );
  });
});

describe('the rim', () => {
  it('is 7 % of the side, at least a pixel', () => {
    expect(rimOf(40)).toBe(3);
    expect(rimOf(100)).toBe(7);
    expect(rimOf(5)).toBe(1);
  });

  it('leaves out the pixels up to its depth', () => {
    expect(deeperThan(Uint16Array.of(0, 1, 2, 3, 4, 3, 5), 3)).toEqual([4, 6]);
  });
});

describe('choosePips', () => {
  const pip = (label: number, area: number, width: number, height: number) => ({
    ...region(area, width, height),
    label,
  });
  /** Strengths by label, from each region's strength per pixel. */
  const strengths = (regions: Region[], perPixel: number[]) => {
    const strength = new Array<number>(regions.length + 1).fill(0);
    regions.forEach((r, i) => (strength[r.label] = perPixel[i] * r.area));
    return strength;
  };

  it('leaves out glints, weaker than three quarters of the strongest pips, and what is no pip’s shape', () => {
    const regions = [
      pip(1, 25, 5, 5),
      pip(2, 25, 5, 5),
      pip(3, 25, 5, 5),
      pip(4, 25, 5, 5),
      pip(5, 25, 5, 5),
      // A scratch: as strong, but twenty times as long as wide.
      pip(6, 20, 20, 1),
    ];
    const { pips, typical } = choosePips(
      regions,
      strengths(regions, [100, 100, 100, 75, 74, 100]),
      1600,
    );
    expect(pips.map((p) => p.label)).toEqual([1, 2, 3, 4]);
    expect(typical).toBe(25);
  });

  it('keeps pips from 0.4 to 2.5 times the typical one in area', () => {
    const regions = [
      pip(1, 20, 5, 4),
      pip(2, 20, 5, 4),
      pip(3, 20, 5, 4),
      pip(4, 8, 3, 3),
      pip(5, 7, 3, 3),
      pip(6, 50, 8, 7),
      pip(7, 51, 8, 7),
    ];
    const { pips, typical } = choosePips(
      regions,
      strengths(regions, [100, 100, 100, 100, 100, 100, 100]),
      1600,
    );
    expect(typical).toBe(20);
    expect(pips.map((p) => p.label)).toEqual([1, 2, 3, 4, 6]);
  });
});

describe('runTogether and atCentre', () => {
  it('counts a pip as two from 1.6 times the typical area and 1.6 times as long as wide', () => {
    expect(runTogether(160, 1.6, 100)).toBe(true);
    expect(runTogether(159, 1.6, 100)).toBe(false);
    expect(runTogether(160, 1.59, 100)).toBe(false);
  });

  it('puts a pip at the centre when it is less than 12 % of the side from it', () => {
    const outline = { cx: 20, cy: 20, elongation: 1, compactness: 1 };
    const at = (cx: number, cy: number) => ({ ...outline, cx, cy });
    expect(atCentre(at(21, 20), outline, 50)).toBe(true);
    expect(atCentre(at(25.9, 20), outline, 50)).toBe(true);
    expect(atCentre(at(26, 20), outline, 50)).toBe(false);
    expect(atCentre(at(20, 14), outline, 50)).toBe(false);
  });
});

describe('tableColour', () => {
  it('fits a strip only a few pixels high, sampling every pixel of it', () => {
    // Grey rising across a strip 360 by 3: sampled only along the long side, every third pixel, it could not be fitted.
    const width = 360;
    const height = 3;
    const data = new Uint8ClampedArray(width * height * 4);
    for (let i = 0; i < width * height; i++) {
      const grey = 50 + (i % width) / 4;
      data.set([grey, grey, grey, 255], i * 4);
    }
    const table = tableColour({ width, height, data });
    expect(Math.abs(table(0, 1)[0] - 50)).toBeLessThan(1);
    expect(Math.abs(table(359, 1)[0] - 140)).toBeLessThan(1);
  });

  it('is the median colour, flat, for a picture too small to fit a surface to', () => {
    const data = Uint8ClampedArray.from([
      10, 20, 30, 255, 20, 30, 40, 255, 30, 40, 50, 255, 40, 50, 60, 255,
    ]);
    const table = tableColour({ width: 2, height: 2, data });
    expect(table(0, 0)).toEqual([30, 40, 50]);
    expect(table(1, 1)).toEqual([30, 40, 50]);
  });

  it('keeps every sample of a table with no dice, its grain included', () => {
    // A ripple no quadratic follows, 10 levels either way: well within the least contrast of a die.
    const width = 60;
    const height = 40;
    const grey = (x: number, y: number) =>
      Math.round(100 + 10 * Math.sin(x / 4) + 0.02 * y * y);
    const data = new Uint8ClampedArray(width * height * 4);
    const xs: number[] = [];
    const ys: number[] = [];
    const values: number[] = [];
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const g = grey(x, y);
        data.set([g, g, g, 255], (y * width + x) * 4);
        xs.push((2 * x) / width - 1);
        ys.push((2 * y) / height - 1);
        values.push(g);
      }
    const all = fitQuadratic(xs, ys, values) as number[];
    const table = tableColour({ width, height, data });
    for (const [x, y] of [
      [0, 0],
      [30, 20],
      [59, 39],
    ])
      expect(table(x, y)[0]).toBeCloseTo(
        surfaceAt(all, (2 * x) / width - 1, (2 * y) / height - 1),
        6,
      );
  });

  it('follows a lighting gradient across the table, not the dice on it', () => {
    const light = (x: number) => 0.6 + 0.8 * x;
    const image = paint({
      width: 160,
      height: 100,
      table: [100, 100, 100],
      light,
      dice: [{ x: 80, y: 50, side: 40, value: 6 }],
    });
    const table = tableColour(image);
    for (const x of [5, 80, 155]) {
      const expected = 100 * light(x / 160);
      table(x, 50).forEach((c) =>
        expect(Math.abs(c - expected)).toBeLessThan(4),
      );
    }
  });
});

const region = (area: number, width: number, height: number): Region => ({
  label: 1,
  area,
  minX: 0,
  minY: 0,
  maxX: width - 1,
  maxY: height - 1,
  sumX: 0,
  sumY: 0,
  sumXX: 0,
  sumYY: 0,
  sumXY: 0,
});

describe('isPip', () => {
  it('takes round regions of a pip’s share of the face', () => {
    expect(isPip(region(40, 7, 7), 1000)).toBe(true);
    // The bounds: 0.4 % and 12 % of the face.
    expect(isPip(region(4, 2, 2), 1000)).toBe(true);
    expect(isPip(region(3, 2, 2), 1000)).toBe(false);
    expect(isPip(region(120, 12, 12), 1000)).toBe(true);
    expect(isPip(region(121, 12, 12), 1000)).toBe(false);
  });

  it('refuses long or sparse regions', () => {
    expect(isPip(region(40, 10, 5), 1000)).toBe(true);
    expect(isPip(region(40, 11, 5), 1000)).toBe(false);
    expect(isPip(region(40, 5, 11), 1000)).toBe(false);
    expect(isPip(region(40, 10, 10), 1000)).toBe(true);
    expect(isPip(region(39, 10, 10), 1000)).toBe(false);
  });
});

describe('confidence', () => {
  const sure = {
    count: 3,
    elongation: 1,
    compactness: 1,
    areas: [30, 30, 30],
    hasCentre: true,
  };

  it('is full for a square die with alike pips laid out as the count says', () => {
    expect(confidence(sure)).toBe(1);
    expect(confidence({ ...sure, count: 4, hasCentre: false })).toBe(1);
  });

  it('is none for a count no d6 shows', () => {
    expect(confidence({ ...sure, count: 0 })).toBe(0);
    expect(confidence({ ...sure, count: 7 })).toBe(0);
    expect(confidence({ ...sure, count: 6, hasCentre: false })).toBe(1);
    expect(confidence({ ...sure, count: 1 })).toBe(1);
  });

  it('halves for a centre pip where none should be, or none where one should', () => {
    expect(confidence({ ...sure, hasCentre: false })).toBe(0.5);
    expect(confidence({ ...sure, count: 2 })).toBe(0.5);
  });

  it('drops for an outline far from square', () => {
    expect(confidence({ ...sure, elongation: 1.25 })).toBe(0.71);
    expect(confidence({ ...sure, elongation: 2 })).toBe(0);
    expect(confidence({ ...sure, compactness: 1.125 })).toBe(0.71);
    expect(confidence({ ...sure, compactness: 0.875 })).toBe(0.71);
    expect(confidence({ ...sure, compactness: 0.5 })).toBe(0);
  });

  it('drops for pips of unlike sizes', () => {
    // Areas 20 and 40: a deviation of a third of the mean.
    expect(
      confidence({ ...sure, count: 2, areas: [20, 40], hasCentre: false }),
    ).toBe(0.44);
    expect(
      confidence({ ...sure, count: 2, areas: [5, 55], hasCentre: false }),
    ).toBe(0);
  });
});

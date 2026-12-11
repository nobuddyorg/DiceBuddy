import { describe, expect, it } from 'vitest';

import { axisAngle, fromBasis, rotate, type Vec3 } from './vec';

/** Rotations given by their columns, exact in decimals, one for each way `fromBasis` can take, ties included. */
const BASES: Record<string, [Vec3, Vec3, Vec3]> = {
  'trace 0': [
    [0.48, 0.8, -0.36],
    [0.6, 0, 0.8],
    [0.64, -0.6, -0.48],
  ],
  'x and y level': [
    [0, 1, 0],
    [0.96, 0, 0.28],
    [0.28, 0, -0.96],
  ],
  'x and z level': [
    [0, 0.28, 0.96],
    [0, -0.96, 0.28],
    [1, 0, 0],
  ],
  'y and z level': [
    [-0.96, 0.28, 0],
    [0, 0, 1],
    [0.28, 0.96, 0],
  ],
  'y largest': [
    [0, 0.8, -0.6],
    [0.6, 0.48, 0.64],
    [0.8, -0.36, -0.48],
  ],
  'z largest, x over y': [
    [0, 0.8, 0.6],
    [-0.6, -0.48, 0.64],
    [0.8, -0.36, 0.48],
  ],
};

// To the last bit: at a tie each way gives the same rotation, but rounded differently.
const QUATERNIONS = {
  'trace 0': [0.7, 0.5, 0.10000000000000002, 0.5],
  'x and y level': [
    0.7000000000000001, 0.7, 0.10000000000000002, 0.10000000000000002,
  ],
  'x and z level': [
    0.7000000000000001, 0.10000000000000002, 0.7, 0.10000000000000002,
  ],
  'y and z level': [
    0.10000000000000002, 0.7000000000000001, 0.7, 0.10000000000000002,
  ],
  'y largest': [0.5, 0.7, 0.10000000000000002, 0.5],
  'z largest, x over y': [0.5, 0.10000000000000002, 0.7, 0.5],
};

describe('the quaternions', () => {
  it('turn by the angle about the axis', () => {
    const q = axisAngle([0, 0, 1], Math.PI / 2);
    expect(q[2]).toBeCloseTo(Math.SQRT1_2, 15);
    expect(q[3]).toBeCloseTo(Math.SQRT1_2, 15);
    const turned = rotate(q, [1, 0, 0]);
    expect(turned[0]).toBeCloseTo(0, 15);
    expect(turned[1]).toBeCloseTo(1, 15);
  });

  for (const [name, basis] of Object.entries(BASES))
    it(`take a basis to its rotation: ${name}`, () => {
      const q = fromBasis(...basis);
      expect(q).toEqual(QUATERNIONS[name as keyof typeof QUATERNIONS]);
      const axes: Vec3[] = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ];
      axes.forEach((axis, column) => {
        const image = rotate(q, axis);
        for (let i = 0; i < 3; i++)
          expect(image[i]).toBeCloseTo(basis[column][i], 12);
      });
    });
});

import { describe, expect, it } from 'vitest';

import { depthInside, fillHoles, label, shape } from './components';

/** A mask from rows of text: '#' is set. */
function mask(rows: string[]) {
  const width = rows[0].length;
  return {
    width,
    height: rows.length,
    data: Uint8Array.from(rows.join('').split(''), (c) => (c === '#' ? 1 : 0)),
  };
}

const text = (data: ArrayLike<number>, width: number) =>
  Array.from({ length: data.length / width }, (_, y) =>
    Array.from(data)
      .slice(y * width, (y + 1) * width)
      .join(''),
  );

describe('label', () => {
  it('joins pixels that touch, corners included, and counts what each region holds', () => {
    const m = mask(['##...', '..#..', '...#.', '#....']);
    const { labels, regions } = label(m.data, m.width, m.height);
    expect(text(labels, m.width)).toEqual(['11000', '00100', '00010', '20000']);
    expect(regions).toEqual([
      {
        label: 1,
        area: 4,
        minX: 0,
        minY: 0,
        maxX: 3,
        maxY: 2,
        sumX: 0 + 1 + 2 + 3,
        sumY: 0 + 0 + 1 + 2,
        sumXX: 0 + 1 + 4 + 9,
        sumYY: 0 + 0 + 1 + 4,
        sumXY: 0 + 0 + 2 + 6,
      },
      {
        label: 2,
        area: 1,
        minX: 0,
        minY: 3,
        maxX: 0,
        maxY: 3,
        sumX: 0,
        sumY: 3,
        sumXX: 0,
        sumYY: 9,
        sumXY: 0,
      },
    ]);
  });

  it('reaches every neighbour, up, down, left and right of a pixel deep inside', () => {
    const m = mask(['.#.', '###', '.#.']);
    expect(label(m.data, 3, 3).regions[0].area).toBe(5);
    const corners = mask(['#.#', '.#.', '#.#']);
    expect(label(corners.data, 3, 3).regions).toHaveLength(1);
  });

  it('does not wrap from the end of one row to the start of the next', () => {
    const m = mask(['..#', '#..']);
    expect(label(m.data, 3, 2).regions).toHaveLength(2);
    const left = mask(['#..', '..#']);
    expect(label(left.data, 3, 2).regions).toHaveLength(2);
    // Met first, a pixel at the left edge would wrap to the end of its own row.
    const row = mask(['...', '#.#', '...']);
    expect(label(row.data, 3, 3).regions).toHaveLength(2);
  });
});

describe('shape', () => {
  const regionOf = (rows: string[]) => {
    const m = mask(rows);
    return label(m.data, m.width, m.height).regions[0];
  };

  it('finds a square’s centre and calls it a square', () => {
    const square = shape(regionOf(['####', '####', '####', '####']));
    expect(square.cx).toBe(1.5);
    expect(square.cy).toBe(1.5);
    expect(square.elongation).toBeCloseTo(1, 9);
    expect(square.compactness).toBeCloseTo(1, 9);
  });

  it('calls a single pixel a square too', () => {
    const pixel = shape(regionOf(['#']));
    expect(pixel.elongation).toBeCloseTo(1, 9);
    expect(pixel.compactness).toBeCloseTo(1, 9);
  });

  it('measures two squares side by side as twice as long, either way round', () => {
    expect(
      shape(regionOf(['########', '########', '########', '########']))
        .elongation,
    ).toBeCloseTo(2, 9);
    expect(shape(regionOf(['##', '##', '##', '##'])).elongation).toBeCloseTo(
      2,
      9,
    );
  });

  it('sees a diagonal line as long, from its cross moment', () => {
    const line = shape(regionOf(['#...', '.#..', '..#.', '...#']));
    expect(line.elongation).toBeGreaterThan(4);
    expect(line.compactness).toBeLessThan(0.8);
  });
});

describe('depthInside', () => {
  it('counts the steps to the edge, the frame being outside', () => {
    const m = mask(['#####', '#####', '#####', '#####', '#####']);
    expect(text(depthInside(m.data, 5, 5), 5)).toEqual([
      '11111',
      '12221',
      '12321',
      '12221',
      '11111',
    ]);
  });

  it('measures from unset pixels too, in every direction', () => {
    const m = mask(['####.', '#####', '#####', '#####', '.####']);
    expect(text(depthInside(m.data, 5, 5), 5)).toEqual([
      '11110',
      '12211',
      '12221',
      '11221',
      '01111',
    ]);
  });
});

describe('depthInside, diagonally', () => {
  const full = (holes: [number, number][]) =>
    mask(
      Array.from({ length: 9 }, (_, y) =>
        Array.from({ length: 9 }, (_, x) =>
          holes.some(([hx, hy]) => hx === x && hy === y) ? '.' : '#',
        ).join(''),
      ),
    ).data;

  it('measures from a hole up-left or down-right of a pixel', () => {
    expect(
      text(
        depthInside(
          full([
            [2, 2],
            [6, 6],
          ]),
          9,
          9,
        ),
        9,
      ),
    ).toEqual([
      '111111111',
      '111122221',
      '110123321',
      '111123321',
      '122222221',
      '123321111',
      '123321011',
      '122221111',
      '111111111',
    ]);
  });

  it('measures from a hole up-right or down-left of a pixel', () => {
    expect(
      text(
        depthInside(
          full([
            [6, 2],
            [2, 6],
          ]),
          9,
          9,
        ),
        9,
      ),
    ).toEqual([
      '111111111',
      '122221111',
      '123321011',
      '123321111',
      '122222221',
      '111123321',
      '110123321',
      '111122221',
      '111111111',
    ]);
  });
});

describe('fillHoles', () => {
  it('fills what the outside cannot reach, and nothing it can', () => {
    const m = mask(['#####.', '#...#.', '#.#.#.', '#...#.', '###.#.']);
    expect(text(fillHoles(m.data, 6, 5), 6)).toEqual([
      '111110',
      '100010',
      '101010',
      '100010',
      '111010',
    ]);
    const closed = mask(['.....', '.###.', '.#.#.', '.###.', '.....']);
    expect(text(fillHoles(closed.data, 5, 5), 5)).toEqual([
      '00000',
      '01110',
      '01110',
      '01110',
      '00000',
    ]);
  });

  it('lets the outside in through a gap in the top row, and along channels across and down', () => {
    const top = mask(['##.##', '#####', '#####']);
    expect(text(fillHoles(top.data, 5, 3), 5)).toEqual([
      '11011',
      '11111',
      '11111',
    ]);
    const across = mask(['######', '######', '....##', '######', '######']);
    expect(text(fillHoles(across.data, 6, 5), 6)).toEqual([
      '111111',
      '111111',
      '000011',
      '111111',
      '111111',
    ]);
    const down = mask(['##.##', '##.##', '##.##', '#####', '#####']);
    expect(text(fillHoles(down.data, 5, 5), 5)).toEqual([
      '11011',
      '11011',
      '11011',
      '11111',
      '11111',
    ]);
  });

  it('lets the outside in along every edge of the frame', () => {
    const m = mask(['.###', '#..#', '#..#', '###.']);
    expect(text(fillHoles(m.data, 4, 4), 4)).toEqual([
      '0111',
      '1111',
      '1111',
      '1110',
    ]);
    const right = mask(['###.', '#..#', '#...', '####']);
    expect(text(fillHoles(right.data, 4, 4), 4)).toEqual([
      '1110',
      '1001',
      '1000',
      '1111',
    ]);
  });
});

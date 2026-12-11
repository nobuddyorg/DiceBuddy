import { describe, expect, it } from 'vitest';

import {
  RING_COLOURS,
  ringColour,
  TEAM_COLOURS,
  TEAM_LETTERS,
} from './colours';

describe('ring colours', () => {
  it('gives the four teams the first four colours and a letter each', () => {
    expect(TEAM_COLOURS.map((colour) => colour.name)).toEqual([
      'red',
      'blue',
      'yellow',
      'green',
    ]);
    expect(TEAM_LETTERS).toHaveLength(TEAM_COLOURS.length);
  });

  it('wraps round past the last colour, in both directions', () => {
    expect(ringColour(0)).toBe(RING_COLOURS[0]);
    expect(ringColour(RING_COLOURS.length + 2)).toBe(RING_COLOURS[2]);
    expect(ringColour(-1)).toBe(RING_COLOURS[RING_COLOURS.length - 1]);
  });
});

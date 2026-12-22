import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { standardDie, STANDARD_SIDES } from './dice';
import { dieDistribution, summarize } from './distribution';
import {
  compareWithStandard,
  faceFields,
  faceGroups,
  faceStats,
  twistFaces,
  TWISTS,
  withField,
  withOneLess,
  withOneMore,
} from './forge';

describe('twistFaces', () => {
  it('re-makes the d6', () => {
    expect(twistFaces('steady', 6)).toEqual([3, 3, 3, 4, 4, 4]);
    expect(twistFaces('extremes', 6)).toEqual([1, 1, 1, 6, 6, 6]);
    expect(twistFaces('swing', 6)).toEqual([-1, 0, 1, 6, 7, 8]);
    expect(twistFaces('jackpot', 6)).toEqual([0, 0, 0, 0, 0, 21]);
  });

  it('moves a swing die by a third of its sides', () => {
    expect(twistFaces('swing', 4)).toEqual([0, 1, 4, 5]);
    expect(twistFaces('swing', 8)).toEqual([-2, -1, 0, 1, 8, 9, 10, 11]);
  });

  it.each(STANDARD_SIDES)(
    'keeps the size and average of a d%i, with more risk from twist to twist',
    (sides) => {
      const spreads = TWISTS.map((twist) => {
        const faces = twistFaces(twist, sides);
        expect(faces).toHaveLength(sides);
        const stats = faceStats(faces)!;
        const compared = compareWithStandard(stats, sides);
        expect(compared.average).toBe('same');
        expect(compared.risk).toBe(twist === 'steady' ? 'less' : 'more');
        return stats.standardDeviation;
      });
      expect(spreads).toEqual([...spreads].sort((a, b) => a - b));
      expect(new Set(spreads).size).toBe(TWISTS.length);
    },
  );

  it('refuses a die without two equal halves', () => {
    for (const sides of [2, 5, 6.5, 0, NaN])
      expect(() => twistFaces('swing', sides)).toThrow(
        new RangeError('only a die with an even number of sides is re-made'),
      );
  });
});

describe('faceStats', () => {
  it('agrees with the exact distribution', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -50, max: 50 }), {
          minLength: 1,
          maxLength: 20,
        }),
        (faces) => {
          const stats = faceStats(faces)!;
          const exact = summarize(dieDistribution({ id: 'x', faces }));
          expect(stats.mean).toBeCloseTo(exact.mean, 9);
          expect(stats.standardDeviation).toBeCloseTo(
            exact.standardDeviation,
            6,
          );
        },
      ),
    );
  });

  it('has none for symbols or no faces', () => {
    expect(faceStats([1, '★'])).toBeUndefined();
    expect(faceStats([])).toBeUndefined();
  });
});

describe('compareWithStandard', () => {
  it('knows the standard die itself', () => {
    for (const sides of [2, 3, 6, 7, 20]) {
      const stats = faceStats(standardDie(sides).faces)!;
      const compared = compareWithStandard(stats, sides);
      expect(compared).toMatchObject({ average: 'same', risk: 'same' });
      expect(compared.standard.mean).toBeCloseTo(stats.mean, 12);
      expect(compared.standard.standardDeviation).toBeCloseTo(
        stats.standardDeviation,
        12,
      );
    }
  });

  it('says less and more', () => {
    expect(compareWithStandard(faceStats([1, 1, 1])!, 3)).toMatchObject({
      average: 'less',
      risk: 'less',
    });
    expect(compareWithStandard(faceStats([1, 5, 9])!, 3)).toMatchObject({
      average: 'more',
      risk: 'more',
    });
  });
});

describe('faceGroups', () => {
  it('counts each face once, in first-seen order', () => {
    expect(faceGroups([0, 0, '★', 0, 7, '★'])).toEqual([
      { face: 0, count: 3 },
      { face: '★', count: 2 },
      { face: 7, count: 1 },
    ]);
  });
});

describe('the face list as fields', () => {
  it('splits the list and keeps a space typed inside a face', () => {
    expect(faceFields('1, 2,3')).toEqual(['1', '2', '3']);
    expect(faceFields('Try , No')).toEqual(['Try ', 'No']);
    expect(faceFields('Try again, No')).toEqual(['Try again', 'No']);
  });

  it('changes one face and never makes two of it', () => {
    expect(withField('1, 2, 3', 1, '★')).toBe('1, ★, 3');
    expect(withField('1, 2', 0, '4,5,')).toBe('45, 2');
  });

  it('adds the next number, or the last face again', () => {
    expect(withOneMore('1, 2')).toBe('1, 2, 3');
    expect(withOneMore('0, -1 ')).toBe('0, -1 , 0');
    expect(withOneMore('+12')).toBe('+12, 13');
    expect(withOneMore('Yes, No')).toBe('Yes, No, No');
    expect(withOneMore('d6')).toBe('d6, d6');
    expect(withOneMore('6x')).toBe('6x, 6x');
  });

  it('takes the last face away', () => {
    expect(withOneLess('1, 2, 3')).toBe('1, 2');
  });
});

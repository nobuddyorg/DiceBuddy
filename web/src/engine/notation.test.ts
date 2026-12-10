import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Die } from './dice';
import {
  dieNotation,
  formatPool,
  parseFace,
  parsePool,
  type ParseResult,
} from './notation';

function poolOf(result: ParseResult) {
  if (!result.ok) throw new Error(`parse failed: ${result.error.code}`);
  return result.pool;
}

function errorOf(result: ParseResult) {
  if (result.ok) throw new Error('parse succeeded');
  return result.error;
}

describe('parsePool', () => {
  it('reads standard and mixed pools', () => {
    expect(poolOf(parsePool('2d6 + 1d8')).entries).toEqual([
      { die: standardDie(6), count: 2 },
      { die: standardDie(8), count: 1 },
    ]);
    expect(poolOf(parsePool('d20')).entries).toEqual([
      { die: standardDie(20), count: 1 },
    ]);
    expect(poolOf(parsePool('D%')).entries).toEqual([
      { die: standardDie(100), count: 1 },
    ]);
    expect(poolOf(parsePool('1d6+1d6')).entries).toEqual([
      { die: standardDie(6), count: 2 },
    ]);
    expect(poolOf(parsePool('2 d 7')).entries).toEqual([
      { die: standardDie(7), count: 2 },
    ]);
  });

  it('reads custom numeric and symbol faces', () => {
    expect(poolOf(parsePool('3d[1,1,2,2,3,4]')).entries).toEqual([
      { die: customDie([1, 1, 2, 2, 3, 4]), count: 3 },
    ]);
    expect(poolOf(parsePool('d[★, ★, ☐]')).entries).toEqual([
      { die: customDie(['★', '★', '☐']), count: 1 },
    ]);
    expect(poolOf(parsePool('d[-1,0,+1]')).entries[0].die.faces).toEqual([
      -1, 0, 1,
    ]);
  });

  it('says what is wrong and where', () => {
    expect(errorOf(parsePool('   '))).toEqual({
      code: 'empty',
      position: 0,
      text: '',
    });
    expect(errorOf(parsePool('2d6 x'))).toMatchObject({
      code: 'unexpected',
      position: 4,
      text: 'x',
    });
    expect(errorOf(parsePool('2x6'))).toMatchObject({
      code: 'unexpected',
      position: 1,
    });
    expect(errorOf(parsePool('2d'))).toMatchObject({
      code: 'unexpected',
      position: 2,
    });
    expect(errorOf(parsePool('2d6+'))).toMatchObject({ code: 'unexpected' });
    expect(errorOf(parsePool('d0'))).toMatchObject({
      code: 'sides',
      text: '0',
    });
    expect(errorOf(parsePool('d1001'))).toMatchObject({ code: 'sides' });
    // One side is no die: nothing would be random.
    expect(errorOf(parsePool('2d1'))).toMatchObject({ code: 'sides' });
    expect(errorOf(parsePool('0d6'))).toMatchObject({ code: 'count' });
    expect(errorOf(parsePool('101d6'))).toMatchObject({ code: 'count' });
    expect(errorOf(parsePool('60d6+60d6'))).toMatchObject({
      code: 'tooManyDice',
    });
    expect(errorOf(parsePool('d[1,,2]'))).toMatchObject({
      code: 'faces',
      position: 4,
    });
    expect(errorOf(parsePool('d[1.5,2]'))).toMatchObject({
      code: 'fraction',
      text: '1.5',
    });
    expect(errorOf(parsePool('d[1,2'))).toMatchObject({ code: 'unexpected' });
    expect(
      errorOf(
        parsePool(`d[${Array.from({ length: 101 }, () => 1).join(',')}]`),
      ),
    ).toMatchObject({ code: 'tooManyFaces' });
  });

  it('reads named dice through the lookup and refuses jailed ones', () => {
    const red: Die = {
      id: 'named:red',
      name: 'Red d20',
      faces: standardDie(20).faces,
    };
    const lookup = {
      find: (name: string) =>
        name === 'Red d20'
          ? { die: red, jailed: false }
          : name === 'Bad'
            ? { die: red, jailed: true }
            : undefined,
    };
    expect(poolOf(parsePool('2{Red d20}+d6', lookup)).entries[0]).toEqual({
      die: red,
      count: 2,
    });
    expect(errorOf(parsePool('{Nope}', lookup))).toMatchObject({
      code: 'unknownDie',
      text: 'Nope',
    });
    expect(errorOf(parsePool('{Bad}', lookup))).toMatchObject({
      code: 'jailedDie',
    });
    expect(errorOf(parsePool('{Red d20', lookup))).toMatchObject({
      code: 'unexpected',
    });
    expect(errorOf(parsePool('{Red d20}'))).toMatchObject({
      code: 'unknownDie',
    });
  });

  it('rethrows anything that is not a notation error', () => {
    const lookup = {
      find: () => {
        throw new Error('boom');
      },
    };
    expect(() => parsePool('{x}', lookup)).toThrow('boom');
  });
});

describe('formatPool', () => {
  it('writes the short notation', () => {
    expect(formatPool(poolOf(parsePool('2d6+d8')))).toBe('2d6+1d8');
    expect(formatPool(poolOf(parsePool('d[★,1]')))).toBe('1d[★,1]');
    expect(dieNotation({ id: 'named:x', name: 'Lucky', faces: [1, 2] })).toBe(
      '{Lucky}',
    );
  });

  it('round-trips through parsePool', () => {
    const die = fc.oneof(
      fc.integer({ min: 1, max: 1000 }).map((sides) => standardDie(sides)),
      fc
        .array(
          fc.oneof(
            fc.integer({ min: -99, max: 99 }),
            fc.constantFrom('★', '☐', 'hit', 'X'),
          ),
          { minLength: 1, maxLength: 8 },
        )
        .map(customDie),
    );
    fc.assert(
      fc.property(
        fc.array(fc.tuple(die, fc.integer({ min: 1, max: 9 })), {
          minLength: 1,
          maxLength: 4,
        }),
        (entries) => {
          const text = entries
            .map(([d, count]) => `${count}${dieNotation(d)}`)
            .join('+');
          const parsed = poolOf(parsePool(text));
          expect(poolOf(parsePool(formatPool(parsed)))).toEqual(parsed);
        },
      ),
    );
  });

  it('parses single faces', () => {
    expect(parseFace(' 7 ')).toBe(7);
    expect(parseFace('★')).toBe('★');
    expect(() => parseFace(' ')).toThrow();
  });
});

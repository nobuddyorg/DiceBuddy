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
    expect(poolOf(parsePool(' 1d6 + 1d8 ')).entries).toEqual([
      { die: standardDie(6), count: 1 },
      { die: standardDie(8), count: 1 },
    ]);
  });

  it('accepts everything up to the limits', () => {
    expect(poolOf(parsePool('100d6')).entries[0].count).toBe(100);
    expect(poolOf(parsePool('50d6+50d8')).entries).toHaveLength(2);
    expect(poolOf(parsePool('d2')).entries[0].die).toEqual(standardDie(2));
    expect(poolOf(parsePool('d1000')).entries[0].die).toEqual(
      standardDie(1000),
    );
    const hundred = Array.from({ length: 100 }, (_, index) => index).join(',');
    expect(
      poolOf(parsePool(`d[${hundred}]`)).entries[0].die.faces,
    ).toHaveLength(100);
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
    expect(errorOf(parsePool('d[1,2'))).toEqual({
      code: 'unexpected',
      position: 5,
      text: '',
    });
    expect(
      errorOf(
        parsePool(`d[${Array.from({ length: 101 }, () => 1).join(',')}]`),
      ),
    ).toMatchObject({ code: 'tooManyFaces' });
  });

  it('refuses faces and pools whose totals could not be worked out', () => {
    // A face of a million either way is the most; beyond it the totals would leave the exact integers.
    expect(
      poolOf(parsePool('d[-1000000]+d[1000000]')).entries.map(
        (entry) => entry.die.faces,
      ),
    ).toEqual([[-1000000], [1000000]]);
    expect(errorOf(parsePool('d[1,1000001]'))).toEqual({
      code: 'faceValue',
      position: 4,
      text: '1000001',
    });
    expect(errorOf(parsePool('d[-1000001,1]'))).toMatchObject({
      code: 'faceValue',
      position: 2,
    });
    expect(errorOf(parsePool('d[99999999999999999999,1]'))).toMatchObject({
      code: 'faceValue',
    });
    // One die whose faces lie far apart needs an entry for every total in between: refused like 100d1000 and beyond.
    expect(poolOf(parsePool('100d1000')).entries[0].count).toBe(100);
    expect(poolOf(parsePool('d[1,99901]')).entries).toHaveLength(1);
    expect(errorOf(parsePool('d[1,99902]'))).toEqual({
      code: 'span',
      position: 0,
      text: '99900',
    });
    expect(errorOf(parsePool('2d[0,50000]'))).toMatchObject({ code: 'span' });
    expect(errorOf(parsePool('99d1000+1d[0,1000]'))).toMatchObject({
      code: 'span',
    });
    // Far-off faces are fine as long as they lie close together, and symbols have no totals at all.
    expect(poolOf(parsePool('100d[999999,1000000]')).entries).toHaveLength(1);
    expect(poolOf(parsePool('100d[★,☐]')).entries).toHaveLength(1);
  });

  it('reads flat modifiers and adds them up into one', () => {
    const d10 = standardDie(10);
    expect(poolOf(parsePool('2d10+1'))).toEqual({
      entries: [{ die: d10, count: 2 }],
      modifier: 1,
    });
    expect(poolOf(parsePool('1d20-2')).modifier).toBe(-2);
    expect(poolOf(parsePool('3d6+4')).modifier).toBe(4);
    expect(poolOf(parsePool('2d6 + 1d8 + 3'))).toEqual({
      entries: [
        { die: standardDie(6), count: 2 },
        { die: standardDie(8), count: 1 },
      ],
      modifier: 3,
    });
    // Anywhere in the sum, several of them, either sign first.
    expect(poolOf(parsePool('d20+1-2')).modifier).toBe(-1);
    expect(poolOf(parsePool('3+2d6')).modifier).toBe(3);
    expect(poolOf(parsePool('-1+d6')).modifier).toBe(-1);
    expect(poolOf(parsePool('+d6+2')).modifier).toBe(2);
    expect(poolOf(parsePool('1d6+2-3+1d6')).entries).toEqual([
      { die: standardDie(6), count: 2 },
    ]);
    // Adding nothing is no modifier: the pool reads as plain dice.
    expect(poolOf(parsePool('d20+0'))).toEqual({
      entries: [{ die: standardDie(20), count: 1 }],
    });
    expect(poolOf(parsePool('d20+5-5'))).not.toHaveProperty('modifier');
    expect(poolOf(parsePool('d[1,2]+1000')).modifier).toBe(1000);
    expect(poolOf(parsePool('d6-1000')).modifier).toBe(-1000);
  });

  it('reads dice taken away', () => {
    const d20 = standardDie(20);
    const d4 = standardDie(4);
    const d6 = standardDie(6);
    expect(poolOf(parsePool('1d20-1d4'))).toEqual({
      entries: [
        { die: d20, count: 1 },
        { die: d4, count: 1, negative: true },
      ],
    });
    expect(poolOf(parsePool('2d6 - 1d6 + 3'))).toEqual({
      entries: [
        { die: d6, count: 2 },
        { die: d6, count: 1, negative: true },
      ],
      modifier: 3,
    });
    // First, alone, several times: the same die taken away merges, and stays apart from the same die added.
    expect(poolOf(parsePool('-d6'))).toEqual({
      entries: [{ die: d6, count: 1, negative: true }],
    });
    expect(poolOf(parsePool('-1d4+1d20-2d4-1d6+d20')).entries).toEqual([
      { die: d4, count: 3, negative: true },
      { die: d20, count: 2 },
      { die: d6, count: 1, negative: true },
    ]);
    // Custom, d% and named dice too.
    expect(poolOf(parsePool('d20-d[0,1]')).entries[1]).toEqual({
      die: customDie([0, 1]),
      count: 1,
      negative: true,
    });
    expect(poolOf(parsePool('d20-d%')).entries[1]).toEqual({
      die: standardDie(100),
      count: 1,
      negative: true,
    });
    // The limits count dice taken away like any others.
    expect(poolOf(parsePool('50d6-50d6')).entries).toHaveLength(2);
    expect(errorOf(parsePool('50d6-51d6'))).toMatchObject({
      code: 'tooManyDice',
    });
    expect(errorOf(parsePool('99d1000-1d[0,1000]'))).toMatchObject({
      code: 'span',
    });
  });

  it('refuses to take dice away where there is no total', () => {
    // A symbol die taken away, or any die taken away beside one: the message points at the first die taken away.
    expect(errorOf(parsePool('2d6-1d[★,☐]'))).toEqual({
      code: 'subtractSymbols',
      position: 4,
      text: '',
    });
    expect(errorOf(parsePool('d[★,☐] - d6 - d4'))).toEqual({
      code: 'subtractSymbols',
      position: 9,
      text: '',
    });
    expect(errorOf(parsePool('-d[★]'))).toMatchObject({
      code: 'subtractSymbols',
      position: 1,
    });
    // With a number as well, the number is named first.
    expect(errorOf(parsePool('d[★]-d6+1'))).toMatchObject({
      code: 'modifierSymbols',
    });
  });

  it('refuses a modifier it cannot use', () => {
    // A number alone rolls nothing.
    expect(errorOf(parsePool('5'))).toEqual({
      code: 'empty',
      position: 0,
      text: '',
    });
    expect(errorOf(parsePool('+1-2'))).toMatchObject({ code: 'empty' });
    expect(errorOf(parsePool('d6+1001'))).toEqual({
      code: 'modifier',
      position: 0,
      text: '1000',
    });
    expect(errorOf(parsePool('d6-600-401'))).toMatchObject({
      code: 'modifier',
    });
    // Symbols have no total to add to; the message points at the number.
    expect(errorOf(parsePool('2d[★,☐] + 1'))).toEqual({
      code: 'modifierSymbols',
      position: 10,
      text: '',
    });
    expect(errorOf(parsePool('1+d[★,2]+d6'))).toMatchObject({
      code: 'modifierSymbols',
      position: 0,
    });
    expect(errorOf(parsePool('d[★]+0'))).toMatchObject({
      code: 'modifierSymbols',
    });
    expect(errorOf(parsePool('d6+'))).toMatchObject({
      code: 'unexpected',
      position: 3,
    });
    expect(errorOf(parsePool('d6+-1'))).toMatchObject({
      code: 'unexpected',
      position: 3,
      text: '-',
    });
    expect(errorOf(parsePool('d6*2'))).toMatchObject({
      code: 'unexpected',
      position: 2,
      text: '*',
    });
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
    expect(errorOf(parsePool('{Red d20', lookup))).toEqual({
      code: 'unexpected',
      position: 8,
      text: '',
    });
    expect(poolOf(parsePool('{ Red d20 }', lookup)).entries[0].die).toBe(red);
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
    expect(formatPool(poolOf(parsePool('2d10 + 1')))).toBe('2d10+1');
    expect(formatPool(poolOf(parsePool('1-3+d20')))).toBe('1d20-2');
    expect(formatPool(poolOf(parsePool('d20+0')))).toBe('1d20');
    expect(formatPool(poolOf(parsePool('d20 - d4')))).toBe('1d20-1d4');
    expect(formatPool(poolOf(parsePool('2d6-d6+3')))).toBe('2d6-1d6+3');
    expect(formatPool(poolOf(parsePool('-d4+d20-1')))).toBe('-1d4+1d20-1');
    expect(formatPool(poolOf(parsePool('-d4-d6')))).toBe('-1d4-1d6');
    expect(dieNotation({ id: 'named:x', name: 'Lucky', faces: [1, 2] })).toBe(
      '{Lucky}',
    );
  });

  it('round-trips through parsePool', () => {
    const die = fc.oneof(
      // From 2: a one-sided die is no die, and parsePool refuses it.
      fc.integer({ min: 2, max: 1000 }).map((sides) => standardDie(sides)),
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
        fc.array(fc.tuple(die, fc.integer({ min: 1, max: 9 }), fc.boolean()), {
          minLength: 1,
          maxLength: 4,
        }),
        fc.option(fc.integer({ min: -1000, max: 1000 })),
        (entries, modifier) => {
          const dice = entries
            .map(
              ([d, count, minus]) =>
                `${minus ? '-' : '+'}${count}${dieNotation(d)}`,
            )
            .join('');
          const written =
            modifier === null ? '' : `${modifier < 0 ? '' : '+'}${modifier}`;
          const parsed = parsePool(`${dice}${written}`);
          // Symbol dice take no modifier and no dice taken away at all; numeric pools keep theirs.
          if (!parsed.ok) {
            expect(['modifierSymbols', 'subtractSymbols']).toContain(
              parsed.error.code,
            );
            expect(
              modifier !== null || entries.some(([, , minus]) => minus),
            ).toBe(true);
            return;
          }
          expect(parsed.pool.modifier ?? 0).toBe(modifier ?? 0);
          expect(poolOf(parsePool(formatPool(parsed.pool)))).toEqual(
            parsed.pool,
          );
        },
      ),
    );
  });

  it('parses single faces', () => {
    expect(parseFace(' 7 ')).toBe(7);
    expect(parseFace('12')).toBe(12);
    expect(parseFace('-12')).toBe(-12);
    // Only a whole word of digits is a number; digits with anything else are a label.
    for (const label of [
      'x5',
      '5x',
      'a1.5',
      '1.5a',
      '1.x',
      'x.5',
      '.x',
      '12.5.',
    ]) {
      expect(parseFace(label)).toBe(label);
    }
    // Fractions are refused, whichever side of the separator the digits are on.
    for (const fraction of [
      '1.5',
      '+1.5',
      '-1,5',
      '12.',
      '12.5',
      '.5',
      ',25',
      '.25',
    ]) {
      expect(() => parseFace(fraction)).toThrow('fraction');
    }
    expect(parseFace('★')).toBe('★');
    expect(parseFace('1000000')).toBe(1000000);
    expect(parseFace('-1000000')).toBe(-1000000);
    expect(() => parseFace('1000001')).toThrow('faceValue');
    expect(() => parseFace('-1000001')).toThrow('faceValue');
    expect(() => parseFace(' ')).toThrow();
  });
});

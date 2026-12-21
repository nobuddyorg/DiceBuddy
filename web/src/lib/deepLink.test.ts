import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { parsePool } from '@/engine/notation';
import type { Question } from '@/state/calculator';

import {
  appUrl,
  calculatorLinkSearch,
  conditionParam,
  extractNotation,
  MAX_LINK_POOLS,
  MAX_LINK_ROLLS,
  notationFromParam,
  parseCalculatorLink,
  parseCondition,
  parseRollLink,
  rollLinkSearch,
  splitVersus,
} from './deepLink';

const valid = (text: string) => parsePool(text).ok;

// Notation the engine reads back to itself: counts and standard sides, joined by +.
const notationArb = fc
  .array(
    fc.record({
      count: fc.integer({ min: 1, max: 20 }),
      sides: fc.constantFrom(2, 4, 6, 8, 10, 12, 20, 100),
    }),
    { minLength: 1, maxLength: 4 },
  )
  .map((terms) => terms.map((t) => `${t.count}d${t.sides}`).join('+'));

const conditionArb = fc.oneof(
  fc.record({
    kind: fc.constantFrom(
      'equals' as const,
      'atLeast' as const,
      'atMost' as const,
    ),
    value: fc.integer({ min: -1000, max: 1000 }),
  }),
  fc.record({
    kind: fc.constant('symbol' as const),
    label: fc.string({ minLength: 1, maxLength: 8 }),
  }),
);

const questionArb: fc.Arbitrary<Question> = fc.oneof(
  fc.record({
    kind: fc.constant('sum' as const),
    comparison: fc.constantFrom(
      'atLeast' as const,
      'atMost' as const,
      'exactly' as const,
    ),
    value: fc.integer({ min: -100000, max: 100000 }),
  }),
  fc.record({
    kind: fc.constant('count' as const),
    atLeast: fc.integer({ min: 0, max: 100 }),
    condition: conditionArb,
  }),
);

describe('notationFromParam', () => {
  it('keeps notation that reads as it is', () => {
    expect(notationFromParam(' 2d6+1d8 ', valid)).toBe('2d6+1d8');
  });

  it('reads spaces between terms as the plus an unencoded link lost', () => {
    expect(notationFromParam('5d6 22d100 20d20', valid)).toBe(
      '5d6+22d100+20d20',
    );
    expect(notationFromParam('2d6 + 1d8', valid)).toBe('2d6 + 1d8');
    // A minus came through: only the lost pluses come back.
    expect(notationFromParam('1d20 1d8 - 1d4', valid)).toBe('1d20+1d8-1d4');
    expect(notationFromParam('1d20 1d8 -1d4 -2', valid)).toBe('1d20+1d8-1d4-2');
  });

  it('leaves the spaces inside custom faces and named dice alone', () => {
    expect(notationFromParam('2d[1, 2, 3] 1d6', valid)).toBe('2d[1, 2, 3]+1d6');
  });

  it('hands back text that is no pool either way, for the page to explain', () => {
    expect(notationFromParam('fireball', valid)).toBe('fireball');
  });

  it('round-trips any pool notation through an unencoded query', () => {
    fc.assert(
      fc.property(notationArb, (notation) => {
        const unencoded = new URLSearchParams(`dice=${notation}`).get(
          'dice',
        ) as string;
        expect(notationFromParam(unencoded, valid)).toBe(notation);
      }),
    );
  });
});

describe('extractNotation', () => {
  it('finds dice in a sentence', () => {
    expect(extractNotation('Fireball: 8d6 fire damage', valid)).toBe('8d6');
    expect(extractNotation('Roll 3d6 + 1d8 now', valid)).toBe('3d6+1d8');
    expect(extractNotation('d% for loot', valid)).toBe('d%');
  });

  it('takes a flat modifier along, but not the count of the next dice', () => {
    expect(extractNotation('Longsword: 1d8 + 3 slashing', valid)).toBe('1d8+3');
    expect(extractNotation('save 1d20-2 vs DC', valid)).toBe('1d20-2');
    expect(extractNotation('2d6+1d8+3', valid)).toBe('2d6+1d8+3');
    expect(extractNotation('2W10+1', valid)).toBe('2d10+1');
    expect(extractNotation('3d6 +1 -2 then', valid)).toBe('3d6+1-2');
    expect(extractNotation('2d6+12d4', valid)).toBe('2d6+12d4');
    expect(extractNotation('2d6+1%', valid)).toBe('2d6');
    expect(extractNotation('2d6-1[', valid)).toBe('2d6');
    expect(extractNotation('2d6-1w', valid)).toBe('2d6');
    expect(extractNotation('2d6-1W', valid)).toBe('2d6');
    expect(extractNotation('2d6-1D', valid)).toBe('2d6');
  });

  it('takes dice taken away along', () => {
    expect(extractNotation('Sneak: 1d20-1d4 to hit', valid)).toBe('1d20-1d4');
    expect(extractNotation('2d6 - 3 d4 + 1', valid)).toBe('2d6-3d4+1');
    expect(extractNotation('3W6-1W6', valid)).toBe('3d6-1d6');
    // Symbols have no total to take dice away from.
    expect(extractNotation('2d6-1d[★,☐]', valid)).toBe(undefined);
  });

  it('reads the German W as d', () => {
    expect(extractNotation('würfle 3W6+1W20', valid)).toBe('3d6+1d20');
    expect(extractNotation('2W[w1,w2]', valid)).toBe('2d[w1,w2]');
  });

  it('does not take letters inside words for dice', () => {
    expect(extractNotation('I had 20 points and 5 lives', valid)).toBe(
      undefined,
    );
    expect(extractNotation('word6', valid)).toBe(undefined);
  });

  it('skips matches the engine refuses and takes the next', () => {
    expect(extractNotation('1d1 then 2d4', valid)).toBe('2d4');
  });

  it('finds named dice when the lookup knows them', () => {
    const named = (text: string) =>
      parsePool(text, {
        find: (name) =>
          name === 'Red'
            ? {
                die: { id: 'named:1', name: 'Red', faces: [1, 2, 3] },
                jailed: false,
              }
            : undefined,
      }).ok;
    expect(extractNotation('roll 2{Red} please', named)).toBe('2{Red}');
  });
});

describe('roll links', () => {
  it('reads dice and roll', () => {
    expect(parseRollLink('?dice=5d6%2B22d100%2B20d20&roll=1', valid)).toEqual({
      dice: '5d6+22d100+20d20',
      roll: true,
    });
    expect(parseRollLink('?dice=2d6', valid)).toEqual({
      dice: '2d6',
      roll: false,
    });
    expect(parseRollLink('', valid)).toEqual({ roll: false });
    expect(parseRollLink('?dice=%20', valid)).toEqual({ roll: false });
  });

  it('reads shared text, title or url and never rolls it unasked', () => {
    expect(
      parseRollLink('?title=Combat&text=Attack%3A%201d20%2B1d4&roll=1', valid),
    ).toEqual({ dice: '1d20+1d4', roll: false });
    expect(parseRollLink('?text=nothing&url=x%2F2d8', valid)).toEqual({
      dice: '2d8',
      roll: false,
    });
    expect(parseRollLink('?text=nothing', valid)).toEqual({ roll: false });
  });

  it('round-trips', () => {
    fc.assert(
      fc.property(notationArb, fc.boolean(), (dice, roll) => {
        expect(parseRollLink(rollLinkSearch({ dice, roll }), valid)).toEqual({
          dice,
          roll,
        });
      }),
    );
  });

  it('writes nothing for nothing', () => {
    expect(rollLinkSearch({ roll: false })).toBe('');
    expect(rollLinkSearch({ dice: '2d6', roll: true })).toBe(
      '?dice=2d6&roll=1',
    );
  });
});

describe('calculator links', () => {
  it('reads the example link', () => {
    expect(parseCalculatorLink('?dice=3d6&atLeast=15', valid)).toEqual({
      dice: ['3d6'],
      question: { kind: 'sum', comparison: 'atLeast', value: 15 },
    });
  });

  it('reads count questions', () => {
    expect(
      parseCalculatorLink('?dice=4d6&count=2&showing=equals%3A6', valid),
    ).toEqual({
      dice: ['4d6'],
      question: {
        kind: 'count',
        atLeast: 2,
        condition: { kind: 'equals', value: 6 },
      },
    });
  });

  it('ignores what it cannot read and keeps at most three pools', () => {
    expect(
      parseCalculatorLink(
        '?dice=1d4&dice=1d6&dice=1d8&dice=1d10&atLeast=x&count=-1&showing=equals:1',
        valid,
      ),
    ).toEqual({ dice: ['1d4', '1d6', '1d8'] });
    expect(parseCalculatorLink('?count=1&showing=nope', valid)).toEqual({
      dice: [],
    });
    expect(parseCalculatorLink('?atMost=1e3', valid)).toEqual({ dice: [] });
    expect(parseCalculatorLink('?atMost=99999999999999999999', valid)).toEqual({
      dice: [],
    });
  });

  it('round-trips pools and questions', () => {
    fc.assert(
      fc.property(
        fc.array(notationArb, { maxLength: MAX_LINK_POOLS }),
        fc.option(questionArb, { nil: undefined }),
        (dice, question) => {
          const link = question === undefined ? { dice } : { dice, question };
          expect(
            parseCalculatorLink(calculatorLinkSearch(link), valid),
          ).toEqual(link);
        },
      ),
    );
  });

  it('writes nothing for nothing', () => {
    expect(calculatorLinkSearch({ dice: [] })).toBe('');
  });
});

describe('odds lab links', () => {
  it('reads two pools head to head, unencoded plus signs too', () => {
    expect(parseCalculatorLink('?vs=3d6:2d10', valid)).toEqual({
      dice: ['3d6', '2d10'],
    });
    expect(parseCalculatorLink('?vs=2d6 1d8:2d10&atLeast=12', valid)).toEqual({
      dice: ['2d6+1d8', '2d10'],
      question: { kind: 'sum', comparison: 'atLeast', value: 12 },
    });
    // A colon inside custom faces is part of the die.
    expect(parseCalculatorLink('?vs=1d[a:b,c]:1d6', valid)).toEqual({
      dice: ['1d[a:b,c]', '1d6'],
    });
  });

  it('falls back to the dice when vs has no second pool', () => {
    expect(parseCalculatorLink('?vs=3d6&dice=1d4', valid)).toEqual({
      dice: ['1d4'],
    });
    expect(parseCalculatorLink('?vs=3d6:', valid)).toEqual({ dice: [] });
  });

  it('splits at the first colon outside brackets', () => {
    expect(splitVersus('3d6:2d10')).toEqual(['3d6', '2d10']);
    expect(splitVersus('1{a:b}:1d[x:y]')).toEqual(['1{a:b}', '1d[x:y]']);
    expect(splitVersus('3d6')).toBeUndefined();
    expect(splitVersus(':')).toEqual(['', '']);
    // A closing bracket with none open counts for nothing.
    expect(splitVersus('3d6]:2d10')).toEqual(['3d6]', '2d10']);
  });

  it('reads repeated tries for Until it works', () => {
    expect(
      parseCalculatorLink('?tries=1d20&atLeast=20&n=10&k=2', valid),
    ).toEqual({
      tab: 'until',
      dice: ['1d20'],
      question: { kind: 'sum', comparison: 'atLeast', value: 20 },
      rolls: 10,
      hits: 2,
    });
    expect(parseCalculatorLink('?tries=1d6&n=0&k=10001', valid)).toEqual({
      tab: 'until',
      dice: ['1d6'],
    });
    expect(parseCalculatorLink('?tries=1d6&n=10000&k=1', valid)).toMatchObject({
      rolls: MAX_LINK_ROLLS,
      hits: 1,
    });
  });

  it('reads goals for Which dice?', () => {
    expect(parseCalculatorLink('?goal=d6&atLeast=20&chance=90', valid)).toEqual(
      {
        tab: 'reverse',
        dice: [],
        die: 'd6',
        question: { kind: 'sum', comparison: 'atLeast', value: 20 },
        chance: 90,
      },
    );
    expect(parseCalculatorLink('?reach=3d6 2d4&chance=12.5', valid)).toEqual({
      tab: 'reverse',
      dice: ['3d6+2d4'],
      chance: 12.5,
    });
    // A count question means nothing there; a chance alone opens the tab.
    expect(
      parseCalculatorLink('?count=1&showing=equals:6&chance=50', valid),
    ).toEqual({ tab: 'reverse', dice: [], chance: 50 });
    expect(parseCalculatorLink('?goal=d6&chance=101', valid)).toEqual({
      tab: 'reverse',
      dice: [],
      die: 'd6',
    });
    expect(parseCalculatorLink('?chance=-5', valid)).toEqual({ dice: [] });
    // Plain decimals only, with spaces around them allowed.
    const chance = (text: string) =>
      parseCalculatorLink(`?chance=${text}`, valid).chance;
    expect(chance('12.55')).toBe(12.55);
    expect(chance('%2012%20')).toBe(12);
    expect(chance('50e-1')).toBeUndefined();
    expect(chance('0x10')).toBeUndefined();
  });

  it('leaves out what a link does not give, rather than writing it as undefined', () => {
    expect(
      Object.keys(parseCalculatorLink('?tries=1d6', valid)).sort(),
    ).toEqual(['dice', 'tab']);
    expect(Object.keys(parseCalculatorLink('?goal=d6', valid)).sort()).toEqual([
      'dice',
      'die',
      'tab',
    ]);
    expect(calculatorLinkSearch({ tab: 'until', dice: [] })).toBe('');
    expect(calculatorLinkSearch({ tab: 'until', dice: ['1d6'] })).toBe(
      '?tries=1d6',
    );
    expect(calculatorLinkSearch({ tab: 'reverse', dice: [] })).toBe('');
  });

  it('round-trips both tabs', () => {
    fc.assert(
      fc.property(
        notationArb,
        fc.option(questionArb, { nil: undefined }),
        fc.option(fc.integer({ min: 1, max: MAX_LINK_ROLLS }), {
          nil: undefined,
        }),
        fc.option(fc.integer({ min: 1, max: MAX_LINK_ROLLS }), {
          nil: undefined,
        }),
        (dice, question, rolls, hits) => {
          const link = {
            tab: 'until' as const,
            dice: [dice],
            ...(question ? { question } : {}),
            ...(rolls !== undefined ? { rolls } : {}),
            ...(hits !== undefined ? { hits } : {}),
          };
          expect(
            parseCalculatorLink(calculatorLinkSearch(link), valid),
          ).toEqual(link);
        },
      ),
    );
    fc.assert(
      fc.property(
        fc.option(notationArb, { nil: undefined }),
        fc.option(notationArb, { nil: undefined }),
        fc.constantFrom(
          'atLeast' as const,
          'atMost' as const,
          'exactly' as const,
        ),
        fc.integer({ min: -1000, max: 1000 }),
        fc.integer({ min: 0, max: 1000 }),
        (die, reach, comparison, value, permille) => {
          const link = {
            tab: 'reverse' as const,
            dice: reach === undefined ? [] : [reach],
            question: { kind: 'sum' as const, comparison, value },
            chance: permille / 10,
            ...(die !== undefined ? { die } : {}),
          };
          expect(
            parseCalculatorLink(calculatorLinkSearch(link), valid),
          ).toEqual(link);
        },
      ),
    );
  });

  it('writes the short forms', () => {
    expect(
      calculatorLinkSearch({
        tab: 'until',
        dice: ['1d20'],
        question: { kind: 'sum', comparison: 'atLeast', value: 20 },
        rolls: 10,
        hits: 2,
      }),
    ).toBe('?tries=1d20&atLeast=20&n=10&k=2');
    expect(
      calculatorLinkSearch({
        tab: 'reverse',
        dice: ['3d6'],
        die: 'd6',
        question: { kind: 'sum', comparison: 'atLeast', value: 20 },
        chance: 90,
      }),
    ).toBe('?goal=d6&reach=3d6&atLeast=20&chance=90');
  });
});

describe('conditions', () => {
  it('round-trip', () => {
    fc.assert(
      fc.property(conditionArb, (condition) => {
        expect(parseCondition(conditionParam(condition))).toEqual(condition);
      }),
    );
  });

  it('refuse what is not one', () => {
    expect(parseCondition('equals')).toBeUndefined();
    expect(parseCondition('symbol:')).toBeUndefined();
    expect(parseCondition('above:3')).toBeUndefined();
    expect(parseCondition('atLeast:three')).toBeUndefined();
  });
});

describe('appUrl', () => {
  it('joins origin, base path, route and search', () => {
    expect(
      appUrl('https://x.test', '/DiceBuddy', '/calculator/', '?dice=3d6'),
    ).toBe('https://x.test/DiceBuddy/calculator/?dice=3d6');
    expect(appUrl('https://x.test', '', 'session/')).toBe(
      'https://x.test/session/',
    );
    expect(appUrl('https://x.test', '/DiceBuddy/', '/')).toBe(
      'https://x.test/DiceBuddy/',
    );
  });
});

describe('deep links, in detail', () => {
  /** A check that takes exactly these notations, to see which text reaches it. */
  const only =
    (...accepted: string[]) =>
    (text: string) =>
      accepted.includes(text);

  it('repairs a space next to a + that did arrive without doubling it', () => {
    const check = only('2d6+1d8');
    expect(notationFromParam('2d6 1d8', check)).toBe('2d6+1d8');
    expect(notationFromParam('2d6+ 1d8', check)).toBe('2d6+1d8');
    expect(notationFromParam('2d6 +1d8', check)).toBe('2d6+1d8');
  });

  it('keeps the spaces in a named die and counts brackets only once opened', () => {
    expect(notationFromParam('1{Red d20} 2d6', only('1{Red d20}+2d6'))).toBe(
      '1{Red d20}+2d6',
    );
    expect(notationFromParam('2d6] 1d8', only('2d6]+1d8'))).toBe('2d6]+1d8');
  });

  it('finds a named die in text with the spaces of its name', () => {
    expect(extractNotation('cast 1{Red d20} now', only('1{Red d20}'))).toBe(
      '1{Red d20}',
    );
  });

  it('searches a shared title too', () => {
    expect(parseRollLink('?title=Fireball%208d6', valid)).toEqual({
      dice: '8d6',
      roll: false,
    });
  });

  it('reads a condition only with its colon', () => {
    expect(parseCondition('symbolX')).toBeUndefined();
    expect(parseCondition('equals6')).toBeUndefined();
  });

  it('skips empty pools and asks about at least 0 dice, but not without a count', () => {
    expect(parseCalculatorLink('?dice=&dice=%20&dice=2d6', valid).dice).toEqual(
      ['2d6'],
    );
    expect(
      parseCalculatorLink('?dice=2d6&count=0&showing=equals:6', valid).question,
    ).toEqual({
      kind: 'count',
      atLeast: 0,
      condition: { kind: 'equals', value: 6 },
    });
    expect(
      parseCalculatorLink('?dice=2d6&showing=equals:6', valid).question,
    ).toBeUndefined();
  });

  it('writes at most three pools into a link', () => {
    expect(calculatorLinkSearch({ dice: ['1d4', '1d6', '1d8', '1d10'] })).toBe(
      '?dice=1d4&dice=1d6&dice=1d8',
    );
  });

  it('drops every trailing slash of the base path', () => {
    expect(appUrl('https://example.org', '/DiceBuddy//', '/')).toBe(
      'https://example.org/DiceBuddy/',
    );
  });
});

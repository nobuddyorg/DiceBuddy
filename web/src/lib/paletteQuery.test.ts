import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from '@/engine/dice';
import { parsePool } from '@/engine/notation';

import {
  cheapToPreview,
  fuzzyScore,
  itemScore,
  normalize,
  parseIntent,
  parseVersus,
  rank,
} from './paletteQuery';

const valid = (text: string) => parsePool(text).ok;

describe('normalize', () => {
  it('drops case, accents and ß', () => {
    expect(normalize('Würfeln GROSS Straße')).toBe('wurfeln gross strasse');
  });
});

describe('fuzzyScore', () => {
  it('matches everything for an empty query', () => {
    expect(fuzzyScore('  ', 'anything')).toBe(0);
  });

  it('finds words in any order, letters with gaps, accents ignored', () => {
    expect(fuzzyScore('session new', 'New session')).toBeGreaterThan(0);
    expect(fuzzyScore('nses', 'New session')).toBeGreaterThan(0);
    expect(fuzzyScore('wurfeln', 'Würfeln')).toBeGreaterThan(0);
  });

  it('refuses when a word is missing', () => {
    expect(fuzzyScore('calc zebra', 'Calculator')).toBeUndefined();
    expect(fuzzyScore('xyz', 'Calculator')).toBeUndefined();
  });

  it('prefers a substring to scattered letters and a word start to the middle', () => {
    const substring = fuzzyScore('calc', 'Calculator') as number;
    const scattered = fuzzyScore('cltr', 'Calculator') as number;
    expect(substring).toBeGreaterThan(scattered);
    const start = fuzzyScore('roll', 'Roll page') as number;
    const middle = fuzzyScore('roll', 'Unrolled page') as number;
    expect(start).toBeGreaterThan(middle);
    // A later word start still beats an earlier match inside a word.
    expect(fuzzyScore('ses', 'Uses sessions') as number).toBeGreaterThan(
      fuzzyScore('ses', 'Usesxsessions') as number,
    );
  });

  it('is found in its own text, whatever the text', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 20 }), (text) => {
        expect(fuzzyScore(text, text)).not.toBeUndefined();
      }),
    );
  });
});

describe('rank', () => {
  const items = [
    { label: 'Settings' },
    { label: 'New session', keywords: ['Neue Sitzung'] },
    { label: 'Session' },
    { label: 'Calculator', keywords: ['Rechner'] },
  ];

  it('keeps everything in order for an empty query', () => {
    expect(rank(items, '')).toEqual(items);
  });

  it('puts the best match first and drops non-matches', () => {
    expect(rank(items, 'session').map((i) => i.label)).toEqual([
      'Session',
      'New session',
    ]);
  });

  it('finds items by keyword, a little below the label', () => {
    expect(rank(items, 'rechner').map((i) => i.label)).toEqual(['Calculator']);
    expect(rank(items, 'sitzung').map((i) => i.label)).toEqual(['New session']);
    expect(itemScore({ label: 'x', keywords: ['Rechner'] }, 'rechner')).toBe(
      (fuzzyScore('rechner', 'Rechner') as number) * 0.9,
    );
    expect(itemScore({ label: 'x' }, 'zzz')).toBeUndefined();
  });
});

describe('parseIntent', () => {
  it('reads plain notation as dice to roll', () => {
    expect(parseIntent('3d6+1d8', valid)).toEqual({
      kind: 'roll',
      notation: '3d6+1d8',
    });
    expect(parseIntent('roll 2d20', valid)).toEqual({
      kind: 'roll',
      notation: '2d20',
    });
    expect(parseIntent('würfle 3W6', valid)).toEqual({
      kind: 'roll',
      notation: '3d6',
    });
  });

  it('is nothing without dice', () => {
    expect(parseIntent('settings', valid)).toBeUndefined();
    expect(parseIntent('chance of 15', valid)).toBeUndefined();
  });

  it.each([
    ['Chance of ≥ 15 with 3d6', 'atLeast', 15],
    ['3d6 >= 15', 'atLeast', 15],
    ['3d6 => 15', 'atLeast', 15],
    ['3d6 > 14', 'atLeast', 15],
    ['3d6 at least 15', 'atLeast', 15],
    ['3d6 15+', 'atLeast', 15],
    ['3d6 15 or more', 'atLeast', 15],
    ['3d6 more than 14', 'atLeast', 15],
    ['Wahrscheinlichkeit für mindestens 15 mit 3W6', 'atLeast', 15],
    ['3d6 ≤ 5', 'atMost', 5],
    ['3d6 <= 5', 'atMost', 5],
    ['3d6 < 6', 'atMost', 5],
    ['3d6 at most 5', 'atMost', 5],
    ['höchstens 5 mit 3d6', 'atMost', 5],
    ['3d6 5 or less', 'atMost', 5],
    ['3d6 unter 6', 'atMost', 5],
    ['3d6 = 10', 'exactly', 10],
    ['P(3d6 == 10)', 'exactly', 10],
    ['3d6 exactly 10', 'exactly', 10],
    ['genau 10 mit 3d6', 'exactly', 10],
    ['chance of 10 with 3d6', 'exactly', 10],
    ['odds 2d6 7', 'exactly', 7],
  ])('reads "%s" as a sum question', (query, comparison, value) => {
    expect(parseIntent(query, valid)).toEqual({
      kind: 'chance',
      notation: query.includes('2d6') ? '2d6' : '3d6',
      comparison,
      value,
    });
  });

  it('does not take the notation’s own digits for the number', () => {
    expect(parseIntent('chance with 3d6', valid)).toEqual({
      kind: 'roll',
      notation: '3d6',
    });
    expect(parseIntent('3 d6 > 12', valid)).toEqual({
      kind: 'chance',
      notation: '3d6',
      comparison: 'atLeast',
      value: 13,
    });
  });
});

describe('cheapToPreview', () => {
  it('lets ordinary pools through and stops huge ranges', () => {
    const pool = (text: string) => {
      const parsed = parsePool(text);
      if (!parsed.ok) throw new Error(text);
      return parsed.pool;
    };
    expect(cheapToPreview(pool('5d6+22d100+20d20'))).toBe(true);
    expect(cheapToPreview(pool('100d1000'))).toBe(false);
    expect(cheapToPreview(pool('2d[★,☐]'))).toBe(true);
    expect(
      cheapToPreview({
        entries: [
          { die: standardDie(20), count: 3 },
          { die: customDie([0, 100]), count: 2 },
        ],
      }),
    ).toBe(true);
  });
});

describe('parseVersus', () => {
  it('reads two pools head to head in English and German', () => {
    expect(parseVersus('3d6 vs 2d10', valid)).toEqual(['3d6', '2d10']);
    expect(parseVersus('3d6 vs. 2d10', valid)).toEqual(['3d6', '2d10']);
    expect(parseVersus('2d6 + 1d8 VERSUS 1d20', valid)).toEqual([
      '2d6+1d8',
      '1d20',
    ]);
    expect(parseVersus('3W6 gegen 2W10', valid)).toEqual(['3d6', '2d10']);
    expect(parseVersus('2d[1, 2] vs 1d4', valid)).toEqual(['2d[1, 2]', '1d4']);
  });

  it('wants dice and nothing else on each side', () => {
    expect(parseVersus('3d6 vs 2d10 >= 15', valid)).toBeUndefined();
    expect(parseVersus('roll 3d6 vs 2d10', valid)).toBeUndefined();
    expect(parseVersus('3d6 vs', valid)).toBeUndefined();
    expect(parseVersus('3d6 2d10', valid)).toBeUndefined();
    expect(parseVersus('3d6vs2d10', valid)).toBeUndefined();
    expect(parseVersus('0d6 vs 1d6', valid)).toBeUndefined();
  });
});

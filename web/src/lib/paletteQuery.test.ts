import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from '@/engine/dice';
import { parsePool } from '@/engine/notation';
import { LANGUAGE_REGISTRY, loadDictionary } from '@/i18n/languages';

import {
  cheapToPreview,
  fuzzyScore,
  itemScore,
  normalize,
  parseIntent,
  parseVersus,
  rank,
} from './paletteQuery';

/** Every registered language with its dictionary, as the app loads it. */
const DICTIONARIES = await Promise.all(
  LANGUAGE_REGISTRY.map(
    async ({ code }) => [code, await loadDictionary(code)] as const,
  ),
);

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
    ['probabilité d’au moins 15 avec 3d6', 'atLeast', 15],
    ['al menos 15 con 3d6', 'atLeast', 15],
    ['almeno 15 con 3d6', 'atLeast', 15],
    ['kans op minstens 15 met 3d6', 'atLeast', 15],
    ['3d6 ten minste 15', 'atLeast', 15],
    ['co najmniej 15 z 3d6', 'atLeast', 15],
    ['3d6 przynajmniej 15', 'atLeast', 15],
    ['3d6 15 ou plus', 'atLeast', 15],
    ['3d6 15 o más', 'atLeast', 15],
    ['3d6 15 o più', 'atLeast', 15],
    ['3d6 15 of meer', 'atLeast', 15],
    ['3d6 15 of hoger', 'atLeast', 15],
    ['3d6 15 lub więcej', 'atLeast', 15],
    ['3d6 plus de 14', 'atLeast', 15],
    ['3d6 más de 14', 'atLeast', 15],
    ['3d6 più di 14', 'atLeast', 15],
    ['3d6 meer dan 14', 'atLeast', 15],
    ['3d6 więcej niż 14', 'atLeast', 15],
    ['3d6 powyżej 14', 'atLeast', 15],
    ['3d6 au plus 5', 'atMost', 5],
    ['como máximo 5 con 3d6', 'atMost', 5],
    ['3d6 a lo sumo 5', 'atMost', 5],
    ['al massimo 5 con 3d6', 'atMost', 5],
    ['3d6 hoogstens 5', 'atMost', 5],
    ['3d6 ten hoogste 5', 'atMost', 5],
    ['co najwyżej 5 z 3d6', 'atMost', 5],
    ['3d6 najwyżej 5', 'atMost', 5],
    ['3d6 maksymalnie 5', 'atMost', 5],
    ['3d6 5 ou moins', 'atMost', 5],
    ['3d6 5 o menos', 'atMost', 5],
    ['3d6 5 o meno', 'atMost', 5],
    ['3d6 5 of minder', 'atMost', 5],
    ['3d6 5 of lager', 'atMost', 5],
    ['3d6 5 lub mniej', 'atMost', 5],
    ['3d6 moins de 6', 'atMost', 5],
    ['3d6 menos de 6', 'atMost', 5],
    ['3d6 meno di 6', 'atMost', 5],
    ['3d6 minder dan 6', 'atMost', 5],
    ['3d6 mniej niż 6', 'atMost', 5],
    ['3d6 poniżej 6', 'atMost', 5],
    ['exactement 10 avec 3d6', 'exactly', 10],
    ['3d6 exactamente 10', 'exactly', 10],
    ['esattamente 10 con 3d6', 'exactly', 10],
    ['3d6 precies 10', 'exactly', 10],
    ['dokładnie 10 z 3d6', 'exactly', 10],
    ['probabilité de 10 avec 3d6', 'exactly', 10],
    ['probabilidad de 10 con 3d6', 'exactly', 10],
    ['probabilità di 10 con 3d6', 'exactly', 10],
    ['kans op 10 met 3d6', 'exactly', 10],
    ['kansen 3d6 10', 'exactly', 10],
    ['szansa na 10 z 3d6', 'exactly', 10],
    ['szanse 3d6 10', 'exactly', 10],
    ['prawdopodobieństwo 10 z 3d6', 'exactly', 10],
  ])('reads "%s" as a sum question', (query, comparison, value) => {
    expect(parseIntent(query, valid)).toEqual({
      kind: 'chance',
      notation: query.includes('2d6') ? '2d6' : '3d6',
      comparison,
      value,
    });
  });

  it.each(DICTIONARIES)(
    'answers the question the %s help gives as an example',
    (code, dictionary) => {
      const help = dictionary.help as { power: { text: string } };
      // The example in quotes, whichever quotes the language uses: “at least 15 with 3d6”, „mindestens 15 mit 3W6“.
      const example = /[“«„‘]\s?([^”»“’]*15[^”»“’]*?)\s?[”»“’]/u.exec(
        help.power.text,
      )?.[1];
      expect({ code, intent: example && parseIntent(example, valid) }).toEqual({
        code,
        intent: {
          kind: 'chance',
          notation: '3d6',
          comparison: 'atLeast',
          value: 15,
        },
      });
    },
  );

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

describe('scores, exactly', () => {
  it('scores a whole match by its length, a word start and how early it is', () => {
    // 100 + 4 per letter + 40 at a word start + 20 at the very start − ½ per character before it.
    expect(fuzzyScore('roll', 'Roll')).toBe(176);
    expect(fuzzyScore('dice', 'Roll dice')).toBe(153.5);
    expect(fuzzyScore('ice', 'Roll dice')).toBe(109);
    // From the 30th character on, a later match costs no more.
    expect(fuzzyScore('x', `${'a'.repeat(40)} x`)).toBe(129);
  });

  it('scores scattered letters by consecutive runs, word starts and gaps', () => {
    // n (word start 8) s (word start 8, gap 3) e (next 5) s (next 5), +1 each, −0.2 per skipped character.
    expect(fuzzyScore('nses', 'New session')).toBeCloseTo(29.4, 10);
    // d after a gap of 3, z after a gap of 1: no runs, no word starts.
    expect(fuzzyScore('dz', 'abcdxz')).toBeCloseTo(1.2, 10);
  });

  it('takes the best of label and keywords, a keyword at 90 %', () => {
    expect(itemScore({ label: 'Roll' }, 'here')).toBeUndefined();
    // The label scores 166, the keyword 188 · 0.9.
    expect(
      itemScore({ label: 'New session', keywords: ['session'] }, 'session'),
    ).toBeCloseTo(169.2, 10);
  });

  it('keeps the given order among equally good matches', () => {
    const items = ['a x', 'b x', 'c x', 'd x'].map((label) => ({ label }));
    expect(rank(items, 'x').map((item) => item.label)).toEqual([
      'a x',
      'b x',
      'c x',
      'd x',
    ]);
  });
});

describe('parseIntent, as people type', () => {
  const chance = (comparison: string, value: number) => ({
    kind: 'chance',
    notation: '3d6',
    comparison,
    value,
  });

  it('reads comparisons written without spaces and with numbers of two digits', () => {
    expect(parseIntent('3d6 >=15', valid)).toEqual(chance('atLeast', 15));
    expect(parseIntent('3d6 <=12', valid)).toEqual(chance('atMost', 12));
    expect(parseIntent('3d6>15', valid)).toEqual(chance('atLeast', 16));
    expect(parseIntent('3d6<12', valid)).toEqual(chance('atMost', 11));
    expect(parseIntent('3d6 min12', valid)).toEqual(chance('atLeast', 12));
    expect(parseIntent('3d6 max12', valid)).toEqual(chance('atMost', 12));
    expect(parseIntent('3d6 12or less', valid)).toEqual(chance('atMost', 12));
    expect(parseIntent('3d6 over12', valid)).toEqual(chance('atLeast', 13));
    expect(parseIntent('3d6 under12', valid)).toEqual(chance('atMost', 11));
    expect(parseIntent('3d6 =12', valid)).toEqual(chance('exactly', 12));
    expect(parseIntent('15 chance 3d6', valid)).toEqual(chance('exactly', 15));
  });

  it('rolls when the number is too big or nothing asks for a chance', () => {
    const roll = { kind: 'roll', notation: '3d6' };
    expect(parseIntent('3d6 >= 99999999999999999999', valid)).toEqual(roll);
    expect(parseIntent('3d6 for 12 goblins', valid)).toEqual(roll);
  });

  it('takes the notation out as typed, so its digits are not the number asked about', () => {
    const roll = { kind: 'roll', notation: '3d6' };
    expect(parseIntent('odds 3W6', valid)).toEqual(roll);
    expect(parseIntent('odds 3 W6', valid)).toEqual(roll);
    // A w is a d only where the notation has its d; other numbers before it stay.
    expect(parseIntent('chance wd6 3d6', valid)).toEqual(chance('exactly', 6));
    expect(parseIntent('chance 3, 3d6', valid)).toEqual(chance('exactly', 3));
    // The text around it keeps its spaces: "chance of 5", not "chanceof 5"; 5, not −5.
    expect(parseIntent('chance 3d6of 5', valid)).toEqual(chance('exactly', 5));
    expect(parseIntent('chance -3d6 5', valid)).toEqual(chance('exactly', 5));
  });
});

describe('cheapToPreview, at its edges', () => {
  it('counts the range of each die, up to and including the limit', () => {
    const big = { entries: [{ die: standardDie(1000), count: 6 }] };
    expect(cheapToPreview(big)).toBe(true);
    expect(cheapToPreview(big, 5994)).toBe(true);
    expect(cheapToPreview(big, 5993)).toBe(false);
  });

  it('lets a die with symbols through, as its sum is never worked out', () => {
    const mixed = { entries: [{ die: customDie([1, 10000, '★']), count: 1 }] };
    expect(cheapToPreview(mixed)).toBe(true);
  });
});

describe('parseVersus', () => {
  it('reads two pools head to head in every language the app speaks', () => {
    expect(parseVersus('3d6 vs 2d10', valid)).toEqual(['3d6', '2d10']);
    expect(parseVersus('3d6 vs. 2d10', valid)).toEqual(['3d6', '2d10']);
    expect(parseVersus('2d6 + 1d8 VERSUS 1d20', valid)).toEqual([
      '2d6+1d8',
      '1d20',
    ]);
    expect(parseVersus('3W6 gegen 2W10', valid)).toEqual(['3d6', '2d10']);
    for (const word of [
      'contre',
      'contra',
      'contro',
      'tegen',
      'przeciw',
      'kontra',
    ])
      expect(parseVersus(`3d6 ${word} 2d10`, valid)).toEqual(['3d6', '2d10']);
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

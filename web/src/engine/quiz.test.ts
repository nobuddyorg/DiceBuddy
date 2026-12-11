import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  dailyQuestions,
  dayKey,
  eventChance,
  hashText,
  isEstimate,
  questionFromSeed,
  totalPool,
  DAILY_KINDS,
  EQUAL_WITHIN,
  HIT_SIDES,
  QUESTION_KINDS,
  TOTAL_POOLS,
  type Question,
  type TotalEvent,
} from './quiz';
import { numericSumDistribution, summarize } from './distribution';

/** Every way the dice can fall, counted: the definition the engine's answer has to match. */
function enumerate(event: TotalEvent): number {
  let hits = 0;
  const outcomes = event.sides ** event.count;
  for (let outcome = 0; outcome < outcomes; outcome++) {
    let rest = outcome;
    let total = 0;
    for (let die = 0; die < event.count; die++) {
      total += (rest % event.sides) + 1;
      rest = Math.floor(rest / event.sides);
    }
    if (event.atLeast ? total >= event.value : total === event.value) hits++;
  }
  return hits / outcomes;
}

function binomial(n: number, k: number): number {
  let result = 1;
  for (let i = 1; i <= k; i++) result = (result * (n - i + 1)) / i;
  return result;
}

/** P(at least `hits` of `rolls` independent tries succeed), by the binomial formula. */
function atLeastHits(rolls: number, hits: number, p: number): number {
  let total = 0;
  for (let k = hits; k <= rolls; k++)
    total += binomial(rolls, k) * p ** k * (1 - p) ** (rolls - k);
  return total;
}

/** A question's answer worked out again, independently of the engine. */
function checkAnswer(question: Question) {
  switch (question.kind) {
    case 'compare': {
      const a = enumerate(question.a);
      const b = enumerate(question.b);
      expect(question.chanceA).toBeCloseTo(a, 12);
      expect(question.chanceB).toBeCloseTo(b, 12);
      expect(question.answer).toBe(
        Math.abs(a - b) < 1e-12 ? 'equal' : a > b ? 'a' : 'b',
      );
      expect(question.a.atLeast).toBe(question.b.atLeast);
      expect([question.a.count, question.a.sides]).not.toEqual([
        question.b.count,
        question.b.sides,
      ]);
      break;
    }
    case 'total':
      expect(question.chance).toBeCloseTo(enumerate(question.event), 12);
      break;
    case 'hits':
      expect(question.chance).toBeCloseTo(
        atLeastHits(question.rolls, question.hits, 1 / question.sides),
        12,
      );
      expect(question.face).toBeGreaterThanOrEqual(1);
      expect(question.face).toBeLessThanOrEqual(question.sides);
      break;
    case 'fallacy':
      expect(question.chance).toBeCloseTo(1 / question.sides, 15);
      expect(question.answer).toBe('same');
      expect(question.missing).toBeGreaterThanOrEqual(2 * question.sides);
      expect(question.missing).toBeLessThanOrEqual(4 * question.sides);
      break;
  }
}

/** The totals asked about stay within 1.5 standard deviations of the average, and "or more" never asks a certainty. */
function checkEvent(event: TotalEvent) {
  expect(TOTAL_POOLS).toContainEqual([event.count, event.sides]);
  const { mean, standardDeviation } = summarize(
    numericSumDistribution(totalPool(event)),
  );
  expect(Math.abs(event.value - mean)).toBeLessThanOrEqual(
    1.5 * standardDeviation,
  );
  expect(event.value).toBeGreaterThanOrEqual(event.count);
  expect(event.value).toBeLessThanOrEqual(event.count * event.sides);
  if (event.atLeast) expect(event.value).toBeGreaterThan(event.count);
}

describe('quiz questions', () => {
  it('answers every question with the exact figure, for any seed', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.option(fc.constantFrom(...QUESTION_KINDS), { nil: undefined }),
        (seed, kind) => {
          const question = questionFromSeed(seed, kind);
          if (kind) expect(question.kind).toBe(kind);
          expect(question.seed).toBe(seed);
          checkAnswer(question);
          if (question.kind === 'compare') {
            checkEvent(question.a);
            checkEvent(question.b);
          }
          if (question.kind === 'total') checkEvent(question.event);
          if (question.kind === 'hits') {
            expect(HIT_SIDES).toContain(question.sides);
            expect(question.rolls).toBeGreaterThanOrEqual(2);
            expect(question.rolls).toBeLessThanOrEqual(12);
            expect(question.hits).toBe(question.rolls < 4 ? 1 : question.hits);
            expect([1, 2]).toContain(question.hits);
          }
        },
      ),
      { numRuns: 300 },
    );
  });

  it('gives back the same question for the same seed, and its kind with or without being told', () => {
    for (let seed = 0; seed < 200; seed++) {
      const question = questionFromSeed(seed);
      expect(questionFromSeed(seed)).toEqual(question);
      expect(questionFromSeed(seed, question.kind)).toEqual(question);
    }
  });

  it('asks every kind, the gambler’s fallacy less often than the others', () => {
    const counts = Object.fromEntries(QUESTION_KINDS.map((k) => [k, 0]));
    for (let seed = 0; seed < 2000; seed++)
      counts[questionFromSeed(seed).kind]++;
    // Weights 3 : 3 : 3 : 1 out of 10.
    expect(counts.compare).toBeGreaterThan(500);
    expect(counts.total).toBeGreaterThan(500);
    expect(counts.hits).toBeGreaterThan(500);
    expect(counts.fallacy).toBeGreaterThan(120);
    expect(counts.fallacy).toBeLessThan(280);
  });

  it('asks about every pool and die, both ways, and with one and two hits', () => {
    const pools = new Set<string>();
    const sides = new Set<number>();
    const ways = new Set<boolean>();
    const hits = new Set<number>();
    for (let seed = 0; seed < 3000; seed++) {
      const question = questionFromSeed(seed);
      if (question.kind === 'total') {
        pools.add(`${question.event.count}d${question.event.sides}`);
        ways.add(question.event.atLeast);
      }
      if (question.kind === 'hits') {
        sides.add(question.sides);
        hits.add(question.hits);
      }
      if (question.kind === 'fallacy') sides.add(question.sides);
    }
    expect(pools.size).toBe(TOTAL_POOLS.length);
    expect(sides.size).toBe(HIT_SIDES.length);
    expect([...ways].sort()).toEqual([false, true]);
    expect([...hits].sort()).toEqual([1, 2]);
  });

  it('asks about totals within 1.5 standard deviations of the average, all of them', () => {
    const seen = new Map<string, Set<number>>();
    for (let seed = 0; seed < 20_000; seed++) {
      const question = questionFromSeed(seed, 'total');
      if (question.kind !== 'total' || question.event.atLeast) continue;
      const key = `${question.event.count}d${question.event.sides}`;
      seen.set(key, (seen.get(key) ?? new Set()).add(question.event.value));
    }
    for (const [count, sides] of TOTAL_POOLS) {
      const { mean, standardDeviation, min, max } = summarize(
        numericSumDistribution(totalPool({ count, sides })),
      );
      const low = Math.max(min, Math.ceil(mean - 1.5 * standardDeviation));
      const high = Math.min(max, Math.floor(mean + 1.5 * standardDeviation));
      const values = [...(seen.get(`${count}d${sides}`) ?? [])].sort(
        (x, y) => x - y,
      );
      expect(values, `${count}d${sides}`).toEqual(
        Array.from({ length: high - low + 1 }, (_, i) => low + i),
      );
    }
  });

  it('compares two different pools, asked the same way, with the same die or the same number of dice too', () => {
    const ways = new Set<boolean>();
    let sameSides = false;
    let sameCount = false;
    for (let seed = 0; seed < 500; seed++) {
      const question = questionFromSeed(seed, 'compare');
      if (question.kind !== 'compare') continue;
      const { a, b } = question;
      expect(a.atLeast).toBe(b.atLeast);
      expect(a.count === b.count && a.sides === b.sides).toBe(false);
      ways.add(a.atLeast);
      sameSides ||= a.sides === b.sides;
      sameCount ||= a.count === b.count;
    }
    expect([...ways].sort()).toEqual([false, true]);
    expect(sameSides).toBe(true);
    expect(sameCount).toBe(true);
  });

  it('asks for two hits from four rolls on', () => {
    const rolls = new Set<number>();
    for (let seed = 0; seed < 2000; seed++) {
      const question = questionFromSeed(seed, 'hits');
      if (question.kind === 'hits' && question.hits === 2)
        rolls.add(question.rolls);
    }
    expect(Math.min(...rolls)).toBe(4);
  });

  it('keeps asking the same questions from the same seeds, release after release', () => {
    // The daily set is worked out on each device: a change here would give people different questions on the same day.
    expect(
      [0, 1, 2, 3, 4, 5, 6, 7].map((seed) => {
        const question = questionFromSeed(seed);
        const { kind } = question;
        if (kind === 'compare')
          return [kind, question.a, question.b, question.answer];
        if (kind === 'total') return [kind, question.event];
        if (kind === 'hits')
          return [
            kind,
            question.sides,
            question.face,
            question.rolls,
            question.hits,
          ];
        return [kind, question.sides, question.face, question.missing];
      }),
    ).toMatchInlineSnapshot(`
      [
        [
          "hits",
          12,
          8,
          11,
          1,
        ],
        [
          "hits",
          20,
          12,
          4,
          1,
        ],
        [
          "compare",
          {
            "atLeast": false,
            "count": 1,
            "sides": 12,
            "value": 2,
          },
          {
            "atLeast": false,
            "count": 1,
            "sides": 10,
            "value": 2,
          },
          "b",
        ],
        [
          "total",
          {
            "atLeast": true,
            "count": 3,
            "sides": 4,
            "value": 8,
          },
        ],
        [
          "compare",
          {
            "atLeast": true,
            "count": 2,
            "sides": 20,
            "value": 14,
          },
          {
            "atLeast": true,
            "count": 1,
            "sides": 20,
            "value": 7,
          },
          "a",
        ],
        [
          "hits",
          10,
          7,
          9,
          2,
        ],
        [
          "hits",
          20,
          16,
          12,
          1,
        ],
        [
          "compare",
          {
            "atLeast": true,
            "count": 2,
            "sides": 20,
            "value": 12,
          },
          {
            "atLeast": true,
            "count": 2,
            "sides": 8,
            "value": 11,
          },
          "a",
        ],
      ]
    `);
    expect(dailyQuestions('2026-12-11').map((question) => question.seed))
      .toMatchInlineSnapshot(`
      [
        1710957811,
        1868452440,
        881684568,
        1437675209,
        963280764,
      ]
    `);
  });

  it('calls two chances equal when they differ only by rounding', () => {
    // 7 on 2d6 and 1 on 1d6: both ⅙, one from a convolution.
    const seven = eventChance({ count: 2, sides: 6, value: 7, atLeast: false });
    const one = eventChance({ count: 1, sides: 6, value: 1, atLeast: false });
    expect(Math.abs(seven - one)).toBeLessThanOrEqual(EQUAL_WITHIN);
    let equal: Question | undefined;
    for (let seed = 0; !equal; seed++) {
      const question = questionFromSeed(seed, 'compare');
      if (question.kind === 'compare' && question.answer === 'equal')
        equal = question;
    }
    checkAnswer(equal);
  });

  it('works out the chance of an event exactly or at least', () => {
    expect(
      eventChance({ count: 3, sides: 6, value: 10, atLeast: false }),
    ).toBeCloseTo(27 / 216, 15);
    expect(
      eventChance({ count: 3, sides: 6, value: 10, atLeast: true }),
    ).toBeCloseTo(0.625, 15);
    expect(totalPool({ count: 2, sides: 8 })).toEqual({
      entries: [
        { die: { id: 'd8', faces: [1, 2, 3, 4, 5, 6, 7, 8] }, count: 2 },
      ],
    });
  });

  it('tells estimates from choices', () => {
    const kinds = new Map<string, boolean>();
    for (let seed = 0; seed < 100; seed++) {
      const question = questionFromSeed(seed);
      kinds.set(question.kind, isEstimate(question));
    }
    expect(Object.fromEntries(kinds)).toEqual({
      compare: false,
      total: true,
      hits: true,
      fallacy: false,
    });
  });
});

describe('the day’s set', () => {
  it('is the same five questions for the same day, and others on another day', () => {
    const today = dailyQuestions('2026-12-11');
    expect(dailyQuestions('2026-12-11')).toEqual(today);
    expect(today).toHaveLength(5);
    expect(today.map((q) => q.kind).slice(0, 3)).toEqual([
      'compare',
      'total',
      'hits',
    ]);
    expect(today[4].kind).toBe('compare');
    expect(dailyQuestions('2026-12-12')).not.toEqual(today);
    expect(DAILY_KINDS).toHaveLength(5);
    for (const question of today) checkAnswer(question);
  });

  it('lets the seed choose the fourth kind', () => {
    const fourth = new Set<string>();
    for (let day = 1; day <= 28; day++)
      fourth.add(
        dailyQuestions(`2026-02-${String(day).padStart(2, '0')}`)[3].kind,
      );
    expect(fourth.size).toBeGreaterThan(2);
  });

  it('names the day in the device’s time zone, padded', () => {
    expect(dayKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(dayKey(new Date(2026, 11, 31, 0, 0))).toBe('2026-12-31');
  });

  it('hashes text with FNV-1a', () => {
    // Reference values of 32-bit FNV-1a.
    expect(hashText('')).toBe(0x811c9dc5);
    expect(hashText('a')).toBe(0xe40c292c);
    expect(hashText('foobar')).toBe(0xbf9cf968);
  });
});

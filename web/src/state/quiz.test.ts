import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  dailyQuestions,
  questionFromSeed,
  type CompareQuestion,
  type FallacyQuestion,
  type HitsQuestion,
  type Question,
  type TotalQuestion,
} from '@/engine/quiz';

import {
  calibration,
  dayProgress,
  normalizeQuiz,
  questionOf,
  recordAnswer,
  score,
  CALIBRATION_WINDOW,
  DEFAULT_QUIZ,
  MAX_ANSWERS,
  type QuizAnswer,
} from './quiz';

/** The first seed whose question is of this kind. */
function first<K extends Question['kind']>(kind: K) {
  for (let seed = 0; ; seed++) {
    const question = questionFromSeed(seed);
    if (question.kind === kind)
      return question as Extract<Question, { kind: K }>;
  }
}

const total: TotalQuestion = first('total');
const hits: HitsQuestion = first('hits');
const compare: CompareQuestion = first('compare');
const fallacy: FallacyQuestion = first('fallacy');

const answerTo = (
  question: Question,
  answer: number | string,
  extra: Partial<QuizAnswer> = {},
): QuizAnswer => ({
  seed: question.seed,
  kind: question.kind,
  answer,
  time: 1,
  ...extra,
});

describe('scoring an answer', () => {
  it('scores an estimate by its distance from the exact chance, the penalty its square', () => {
    const s = score(total, total.chance + 0.1);
    expect(s.off).toBeCloseTo(0.1, 12);
    expect(s.penalty).toBeCloseTo(0.01, 12);
    expect(s.correct).toBeUndefined();
    expect(score(hits, hits.chance - 0.3).off).toBeCloseTo(0.3, 12);
    expect(score(hits, hits.chance)).toEqual({ penalty: 0, off: 0 });
  });

  it('scores a choice as 100 % sure: no penalty when right, the whole when wrong', () => {
    expect(score(compare, compare.answer)).toEqual({
      penalty: 0,
      correct: true,
    });
    const wrong = compare.answer === 'a' ? 'b' : 'a';
    expect(score(compare, wrong)).toEqual({ penalty: 1, correct: false });
    expect(score(fallacy, 'same')).toEqual({ penalty: 0, correct: true });
    expect(score(fallacy, 'higher')).toEqual({ penalty: 1, correct: false });
  });

  it('never leaves 0 to 1 for any estimate', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (seed, estimate) => {
          const { penalty } = score(questionFromSeed(seed, 'total'), estimate);
          expect(penalty).toBeGreaterThanOrEqual(0);
          expect(penalty).toBeLessThanOrEqual(1);
        },
      ),
    );
  });
});

describe('the calibration', () => {
  it('has no score before any answer', () => {
    expect(calibration([])).toEqual({
      answers: 0,
      estimates: 0,
      choices: 0,
      right: 0,
    });
  });

  it('is 100 × (1 − mean penalty), with the estimates’ mean distance and the right picks', () => {
    const answers = [
      answerTo(total, total.chance + 0.2),
      answerTo(hits, hits.chance),
      answerTo(compare, compare.answer),
      answerTo(fallacy, 'lower'),
    ];
    const result = calibration(answers);
    expect(result.answers).toBe(4);
    // Penalties 0.04, 0, 0, 1.
    expect(result.score).toBeCloseTo(100 * (1 - 1.04 / 4), 9);
    expect(result.estimates).toBe(2);
    expect(result.meanOff).toBeCloseTo(0.1, 12);
    expect(result.choices).toBe(2);
    expect(result.right).toBe(1);
  });

  it('leaves the mean distance out without estimates', () => {
    const result = calibration([answerTo(compare, compare.answer)]);
    expect(result.score).toBe(100);
    expect('meanOff' in result).toBe(false);
  });

  it('looks at the latest answers only', () => {
    const old = Array.from({ length: 10 }, () => answerTo(fallacy, 'higher'));
    const recent = Array.from({ length: CALIBRATION_WINDOW }, () =>
      answerTo(fallacy, 'same'),
    );
    const result = calibration([...old, ...recent]);
    expect(result.answers).toBe(CALIBRATION_WINDOW);
    expect(result.score).toBe(100);
    expect(calibration([...old, ...recent], 60).right).toBe(50);
  });
});

describe('recording answers', () => {
  it('adds answers and keeps the latest MAX_ANSWERS', () => {
    let progress = DEFAULT_QUIZ;
    for (let i = 0; i < MAX_ANSWERS + 5; i++)
      progress = recordAnswer(progress, { ...answerTo(total, 0.5), time: i });
    expect(progress.answers).toHaveLength(MAX_ANSWERS);
    expect(progress.answers[0].time).toBe(5);
    expect(DEFAULT_QUIZ.answers).toEqual([]);
  });

  it('takes one answer per question of the day, practice answers any number of times', () => {
    const [question] = dailyQuestions('2026-12-11');
    const once = recordAnswer(
      DEFAULT_QUIZ,
      answerTo(question, 'a', { day: '2026-12-11' }),
    );
    expect(
      recordAnswer(once, answerTo(question, 'b', { day: '2026-12-11' })),
    ).toBe(once);
    // The same question another day, or in practice, is another answer.
    expect(
      recordAnswer(once, answerTo(question, 'b', { day: '2026-12-12' }))
        .answers,
    ).toHaveLength(2);
    expect(recordAnswer(once, answerTo(question, 'b')).answers).toHaveLength(2);
    const other = recordAnswer(
      once,
      answerTo(dailyQuestions('2026-12-11')[1], 0.5, { day: '2026-12-11' }),
    );
    expect(other.answers).toHaveLength(2);
  });

  it('gives back the question an answer was given to', () => {
    expect(questionOf(answerTo(hits, 0.2))).toEqual(hits);
    const daily = dailyQuestions('2026-01-01')[3];
    expect(questionOf(answerTo(daily, 'a'))).toEqual(daily);
  });
});

describe('stored progress', () => {
  const good = answerTo(total, 0.25, { day: '2026-12-11' });

  it('keeps every answer it can read', () => {
    const answers = [
      good,
      answerTo(compare, 'equal'),
      answerTo(fallacy, 'lower'),
      answerTo(hits, 0),
      answerTo(hits, 1),
      { ...answerTo(total, 0.5), seed: 2 ** 32 - 1 },
      { ...answerTo(total, 0.5), seed: 0 },
    ];
    expect(normalizeQuiz({ answers })).toEqual({ answers });
  });

  it('drops answers it cannot read', () => {
    for (const bad of [
      null,
      'answer',
      { ...good, seed: -1 },
      { ...good, seed: 2 ** 32 },
      { ...good, seed: 1.5 },
      { ...good, seed: '7' },
      { ...good, kind: 'riddle' },
      { ...good, answer: -0.01 },
      { ...good, answer: 1.01 },
      { ...good, answer: Number.NaN },
      { ...good, answer: Infinity },
      { ...good, answer: '0.5' },
      { ...answerTo(compare, 'a'), answer: 'same' },
      { ...answerTo(fallacy, 'same'), answer: 'a' },
      { ...answerTo(compare, 'a'), answer: 1 },
      { ...good, time: '1' },
      { ...good, time: Infinity },
      { ...good, day: '11.12.2026' },
      { ...good, day: 20261211 },
      { ...good, day: '2026-12-11x' },
      { ...good, day: 'x2026-12-11' },
      // An array would pass the pattern once turned into text.
      { ...good, day: ['2026-12-11'] },
    ])
      expect(normalizeQuiz({ answers: [good, bad] })).toEqual({
        answers: [good],
      });
  });

  it('starts empty from anything that is no progress, and keeps the latest MAX_ANSWERS', () => {
    for (const stored of [undefined, null, 'x', 3, {}, { answers: 'x' }])
      expect(normalizeQuiz(stored)).toEqual({ answers: [] });
    const many = Array.from({ length: MAX_ANSWERS + 3 }, (_, time) => ({
      ...good,
      time,
    }));
    const kept = normalizeQuiz({ answers: many }).answers;
    expect(kept).toHaveLength(MAX_ANSWERS);
    expect(kept[0].time).toBe(3);
  });
});

describe('the day’s progress', () => {
  const day = '2026-12-11';
  const questions = dailyQuestions(day);
  const right = (question: Question): QuizAnswer =>
    answerTo(
      question,
      'chance' in question && question.kind !== 'fallacy'
        ? question.chance
        : question.answer,
      { day },
    );

  it('starts at the first question with no score', () => {
    const progress = dayProgress([], day);
    expect(progress.questions).toEqual(questions);
    expect(progress.given).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(progress.next).toBe(0);
    expect('score' in progress).toBe(false);
  });

  it('follows the answers of that day only', () => {
    const answers = [
      right(questions[0]),
      { ...right(questions[1]), day: '2026-12-10' },
      answerTo(questions[1], questions[1].kind === 'total' ? 1 : 'a'),
    ];
    const progress = dayProgress(answers, day);
    expect(progress.given[0]).toBe(answers[0]);
    expect(progress.given[1]).toBeUndefined();
    expect(progress.next).toBe(1);
    expect(progress.score).toBe(100);
  });

  it('is done once all five are answered, with their mean score', () => {
    const answers = questions.map(right);
    // The last one answered wrong on purpose: the fifth question is a comparison.
    const last = questions[4] as CompareQuestion;
    answers[4] = answerTo(last, last.answer === 'a' ? 'b' : 'a', { day });
    const progress = dayProgress(answers, day);
    expect(progress.next).toBe(5);
    expect(progress.score).toBeCloseTo(80, 9);
  });

  it('picks the first unanswered question, even after a later one', () => {
    const progress = dayProgress([right(questions[2])], day);
    expect(progress.next).toBe(0);
  });
});

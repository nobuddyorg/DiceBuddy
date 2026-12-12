'use client';

import Link from 'next/link';

import { BarChart, type Bar } from '@/components/charts/BarChart';
import { standardDie } from '@/engine/dice';
import {
  countDistribution,
  numericSumDistribution,
} from '@/engine/distribution';
import { oneIn } from '@/engine/odds';
import { totalPool, type Question, type TotalEvent } from '@/engine/quiz';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';

import { Figure, Formula, Inputs } from '../ui/Info';

export type Translate = ReturnType<typeof useI18n>['t'];

/** "7 or more on 2d6". */
export function eventText(event: TotalEvent, t: Translate): string {
  return t(event.atLeast ? 'quiz.event.atLeast' : 'quiz.event.exactly', {
    value: event.value,
    pool: `${event.count}d${event.sides}`,
  });
}

/** What the solution of a question shows: the answer, why, the sum behind it, a chart, and where Learn says more. */
interface SolutionParts {
  readonly answer: string;
  readonly explanation: string;
  readonly formula: string;
  readonly inputs: [string, string][];
  readonly chart: {
    readonly title: string;
    readonly description: string;
    readonly bars: Bar[];
  };
  readonly learn: 'bell' | 'lln';
}

/** The words and numbers a solution is written in. */
interface Writing {
  readonly t: Translate;
  readonly percent: (p: number) => string;
  /** "1 in 36". */
  readonly oneIn: (p: number) => string;
}

/** How many of `outcomes` equally likely ways make the chance: exact counts for the formula. */
function ways(chance: number, event: TotalEvent) {
  const outcomes = event.sides ** event.count;
  return { ways: Math.round(chance * outcomes), outcomes };
}

function compareSolution(
  question: Extract<Question, { kind: 'compare' }>,
  { t, percent }: Writing,
): SolutionParts {
  const a = ways(question.chanceA, question.a);
  const b = ways(question.chanceB, question.b);
  const labelled = (side: 'a' | 'b') =>
    t('common.labelled', {
      label: side.toUpperCase(),
      value: eventText(question[side], t),
    });
  const chance = (side: 'a' | 'b') =>
    side === 'a' ? question.chanceA : question.chanceB;
  return {
    answer: t(`quiz.answer.${question.answer}`, {
      event: eventText(question.answer === 'b' ? question.b : question.a, t),
      chanceA: percent(question.chanceA),
      chanceB: percent(question.chanceB),
    }),
    explanation: t('quiz.explain.compare'),
    formula: `P(A) = ${a.ways} / ${a.outcomes},  P(B) = ${b.ways} / ${b.outcomes}`,
    inputs: [
      [labelled('a'), percent(question.chanceA)],
      [labelled('b'), percent(question.chanceB)],
    ],
    chart: {
      title: t('quiz.chart.compare'),
      description: t('quiz.chart.compareDescription'),
      bars: (['a', 'b'] as const).map((side) => ({
        label: labelled(side),
        tick: side.toUpperCase(),
        value: chance(side),
        highlighted: question.answer === side,
      })),
    },
    learn: 'bell',
  };
}

function totalSolution(
  question: Extract<Question, { kind: 'total' }>,
  { t, percent, oneIn }: Writing,
): SolutionParts {
  const { event } = question;
  const { ways: count, outcomes } = ways(question.chance, event);
  const distribution = numericSumDistribution(totalPool(event));
  return {
    answer: `${percent(question.chance)} · ${oneIn(question.chance)}`,
    explanation: t('quiz.explain.total'),
    formula: `P(${event.count}d${event.sides} ${event.atLeast ? '≥' : '='} ${event.value}) = ${count} / ${outcomes}`,
    inputs: [[eventText(event, t), percent(question.chance)]],
    chart: {
      title: t('quiz.chart.total', { pool: `${event.count}d${event.sides}` }),
      description: t('quiz.chart.totalDescription'),
      bars: distribution.probabilities.map((value, index) => {
        const total = distribution.min + index;
        return {
          label: String(total),
          value,
          highlighted: event.atLeast
            ? total >= event.value
            : total === event.value,
        };
      }),
    },
    learn: 'bell',
  };
}

function hitsSolution(
  question: Extract<Question, { kind: 'hits' }>,
  { t, percent, oneIn }: Writing,
): SolutionParts {
  const counts = countDistribution(
    {
      entries: [{ die: standardDie(question.sides), count: question.rolls }],
    },
    { kind: 'equals', value: question.face },
  );
  const n = question.rolls;
  const p = `1/${question.sides}`;
  return {
    answer: `${percent(question.chance)} · ${oneIn(question.chance)}`,
    explanation: t('quiz.explain.hits', {
      face: question.face,
      sides: question.sides,
      rolls: question.rolls,
    }),
    formula:
      question.hits === 1
        ? `1 − (1 − ${p})^${n}`
        : `1 − (1 − ${p})^${n} − ${n} · ${p} · (1 − ${p})^${n - 1}`,
    inputs: [
      ['p', `${p} = ${percent(1 / question.sides)}`],
      ['n', String(n)],
      ['k ≥', String(question.hits)],
    ],
    chart: {
      title: t('quiz.chart.hits', { face: question.face, rolls: n }),
      description: t('quiz.chart.hitsDescription'),
      bars: counts.probabilities.map((value, count) => ({
        label: t('quiz.chart.count', { count }),
        tick: String(count),
        value,
        highlighted: count >= question.hits,
      })),
    },
    learn: 'lln',
  };
}

function fallacySolution(
  question: Extract<Question, { kind: 'fallacy' }>,
  { t, percent }: Writing,
): SolutionParts {
  return {
    answer: t('quiz.answer.same', { chance: percent(question.chance) }),
    explanation: t('quiz.explain.fallacy', {
      face: question.face,
      sides: question.sides,
    }),
    formula: `P(${question.face} | ${question.missing} × not ${question.face}) = P(${question.face}) = 1/${question.sides}`,
    inputs: [['p', percent(question.chance)]],
    chart: {
      title: t('quiz.chart.fallacy'),
      description: t('quiz.chart.fallacyDescription'),
      bars: Array.from({ length: question.sides }, (_, index) => ({
        label: String(index + 1),
        value: question.chance,
        highlighted: index + 1 === question.face,
      })),
    },
    learn: 'lln',
  };
}

function solutionParts(question: Question, writing: Writing): SolutionParts {
  switch (question.kind) {
    case 'compare':
      return compareSolution(question, writing);
    case 'total':
      return totalSolution(question, writing);
    case 'hits':
      return hitsSolution(question, writing);
    case 'fallacy':
      return fallacySolution(question, writing);
  }
}

/** The exact answer, why, a chart of where it comes from, and where Learn goes further. */
export function Solution({ question }: { question: Question }) {
  const { t, locale } = useI18n();
  const percent = (p: number) => formatPercent(p, locale);
  const { answer, explanation, formula, inputs, chart, learn } = solutionParts(
    question,
    {
      t,
      percent,
      oneIn: (p) => t('quiz.oneIn', { n: formatNumber(oneIn(p), locale) }),
    },
  );

  return (
    <div className="space-y-3" data-testid="quiz-solution">
      <Figure
        label={t('quiz.exact')}
        value={answer}
        infoTitle={t('quiz.exact')}
        info={
          <>
            <p>{explanation}</p>
            <Formula>{formula}</Formula>
            <Inputs rows={inputs} />
          </>
        }
        testId="quiz-exact"
      />
      <p className="text-sm text-muted-foreground">{explanation}</p>
      <BarChart
        title={chart.title}
        description={chart.description}
        bars={chart.bars}
        valueName={t('quiz.chart.chance')}
        formatValue={percent}
        testId="quiz-chart"
      />
      <div className="flex flex-col gap-1 text-sm font-semibold">
        {/* A plain fragment link: the Learn tabs follow the address's hash. */}
        <a
          href={`#${learn}`}
          className="inline-flex min-h-11 items-center text-accent underline"
          data-testid="quiz-learn-link"
        >
          {t(learn === 'bell' ? 'quiz.learnBell' : 'quiz.learnLln')}
        </a>
        {question.kind === 'fallacy' && (
          <Link
            href="/settings/#hints"
            className="inline-flex min-h-11 items-center text-accent underline"
            data-testid="quiz-fallacy-link"
          >
            {t('quiz.fallacyHint')}
          </Link>
        )}
      </div>
    </div>
  );
}

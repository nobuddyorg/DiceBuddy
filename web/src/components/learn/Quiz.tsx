'use client';

import Link from 'next/link';
import { useId, useMemo, useState } from 'react';

import { BarChart, type Bar } from '@/components/charts/BarChart';
import { standardDie } from '@/engine/dice';
import {
  countDistribution,
  numericSumDistribution,
} from '@/engine/distribution';
import { oneIn } from '@/engine/odds';
import {
  COMPARE_CHOICES,
  dayKey,
  FALLACY_CHOICES,
  isEstimate,
  questionFromSeed,
  totalPool,
  type Question,
  type TotalEvent,
} from '@/engine/quiz';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import {
  calibration,
  dayProgress,
  recordAnswer,
  score,
  CALIBRATION_WINDOW,
  type DayProgress,
  type QuizAnswer,
} from '@/state/quiz';

import { Card } from '../ui/Card';
import { chipButton, primaryButton, secondaryButton } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Segmented } from '../ui/Segmented';

const MODES = ['daily', 'practice'] as const;
type Mode = (typeof MODES)[number];
type Answer = number | string;
type Translate = ReturnType<typeof useI18n>['t'];

/** "7 or more on 2d6". */
function eventText(event: TotalEvent, t: Translate): string {
  return t(event.atLeast ? 'quiz.event.atLeast' : 'quiz.event.exactly', {
    value: event.value,
    pool: `${event.count}d${event.sides}`,
  });
}

function prompt(question: Question, t: Translate): string {
  switch (question.kind) {
    case 'compare':
      return t('quiz.question.compare', {
        a: eventText(question.a, t),
        b: eventText(question.b, t),
      });
    case 'total':
      return t('quiz.question.total', { event: eventText(question.event, t) });
    case 'hits':
      return t(
        question.hits === 1 ? 'quiz.question.hits1' : 'quiz.question.hits2',
        {
          face: question.face,
          rolls: question.rolls,
          sides: question.sides,
        },
      );
    case 'fallacy':
      return t('quiz.question.fallacy', {
        sides: question.sides,
        face: question.face,
        missing: question.missing,
      });
  }
}

/** The options of a choice question, each with its label. */
function choices(question: Question, t: Translate) {
  if (question.kind === 'compare')
    return COMPARE_CHOICES.map((value) => ({
      value,
      label:
        value === 'equal'
          ? t('quiz.choice.equal')
          : t(`quiz.choice.${value}`, {
              event: eventText(value === 'a' ? question.a : question.b, t),
            }),
    }));
  return FALLACY_CHOICES.map((value) => ({
    value,
    label: t(`quiz.choice.${value}`),
  }));
}

/** A whole percentage, as the slider moves in: "35 %". */
function wholePercent(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(value);
}

/** Learn → Odds quiz: guess, then the exact answer with how it comes about. Part of Learn, so no switch of its own. */
export function Quiz() {
  const { t } = useI18n();
  const app = useAppState();
  const [mode, setMode] = useState<Mode>('daily');
  const answers = app.settings.quiz.answers;
  const record = (question: Question, answer: Answer, day?: string) =>
    app.updateSettings({
      quiz: recordAnswer(app.settings.quiz, {
        seed: question.seed,
        kind: question.kind,
        answer,
        time: Date.now(),
        ...(day === undefined ? {} : { day }),
      }),
    });

  return (
    <div className="space-y-4" data-testid="quiz">
      <Card title={t('quiz.title')}>
        <p className="text-sm text-muted-foreground">{t('quiz.intro')}</p>
        <div className="mt-3">
          <Segmented
            label={t('quiz.mode')}
            options={MODES.map((value) => ({
              value,
              label: t(`quiz.${value}`),
            }))}
            value={mode}
            onChange={setMode}
            testId="quiz-mode"
          />
        </div>
      </Card>
      {mode === 'daily' ? (
        <Daily answers={answers} onAnswer={record} />
      ) : (
        <Practice onAnswer={(question, answer) => record(question, answer)} />
      )}
      <CalibrationCard answers={answers} />
    </div>
  );
}

/** The day's five, one at a time; picks up where it was left, and sums up once all are answered. */
function Daily({
  answers,
  onAnswer,
}: {
  answers: readonly QuizAnswer[];
  onAnswer: (question: Question, answer: Answer, day: string) => void;
}) {
  const { t } = useI18n();
  // The day the page was opened on: a set started before midnight is finished as that day's.
  const [day] = useState(() => dayKey(new Date()));
  const progress = useMemo(() => dayProgress(answers, day), [answers, day]);
  // The question just answered stays with its result until "Next question".
  const [shown, setShown] = useState<number>();
  const index = shown ?? progress.next;
  if (index >= progress.questions.length)
    return <DayDone progress={progress} />;
  const question = progress.questions[index];
  return (
    <Card
      title={t('quiz.progress', {
        number: index + 1,
        count: progress.questions.length,
      })}
      testId="quiz-daily"
    >
      <QuestionView
        key={question.seed}
        question={question}
        given={progress.given[index]?.answer}
        onAnswer={(answer) => {
          setShown(index);
          onAnswer(question, answer, day);
        }}
        onNext={() => setShown(undefined)}
      />
    </Card>
  );
}

/** Endless questions, each from a fresh random seed. */
function Practice({
  onAnswer,
}: {
  onAnswer: (question: Question, answer: Answer) => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const [seed, setSeed] = useState(() => app.random.nextUint32());
  const [given, setGiven] = useState<Answer>();
  const question = useMemo(() => questionFromSeed(seed), [seed]);
  return (
    <Card title={t('quiz.practice')} testId="quiz-practice">
      <QuestionView
        key={seed}
        question={question}
        given={given}
        onAnswer={(answer) => {
          setGiven(answer);
          onAnswer(question, answer);
        }}
        onNext={() => {
          setGiven(undefined);
          setSeed(app.random.nextUint32());
        }}
      />
    </Card>
  );
}

/** A question: a slider for an estimate or a button per choice, then the exact answer and how it comes about. */
function QuestionView({
  question,
  given,
  onAnswer,
  onNext,
}: {
  question: Question;
  given: Answer | undefined;
  onAnswer: (answer: Answer) => void;
  onNext: () => void;
}) {
  const { t, locale } = useI18n();
  const sliderId = useId();
  const [estimate, setEstimate] = useState(50);
  const result = given === undefined ? undefined : score(question, given);
  const verdict =
    result === undefined
      ? ''
      : result.off !== undefined
        ? result.off < 0.005
          ? t('quiz.spotOn', {
              estimate: wholePercent(given as number, locale),
            })
          : t('quiz.off', {
              estimate: wholePercent(given as number, locale),
              points: formatNumber(result.off * 100, locale, 1),
            })
        : t(result.correct ? 'quiz.right' : 'quiz.wrong');

  return (
    <div className="space-y-4">
      <p className="text-lg font-semibold" data-testid="quiz-question">
        {prompt(question, t)}
      </p>
      {given === undefined &&
        (isEstimate(question) ? (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={sliderId} className="text-sm font-semibold">
                {t('quiz.estimate')}
              </label>
              <output
                htmlFor={sliderId}
                className="text-2xl font-semibold tabular"
                data-testid="quiz-estimate"
              >
                {wholePercent(estimate / 100, locale)}
              </output>
            </div>
            <input
              id={sliderId}
              type="range"
              min={0}
              max={100}
              step={1}
              value={estimate}
              onChange={(event) => setEstimate(Number(event.target.value))}
              aria-valuetext={wholePercent(estimate / 100, locale)}
              className="h-11 w-full accent-[var(--accent)]"
              data-testid="quiz-slider"
            />
            <button
              type="button"
              className={`${primaryButton} w-full`}
              onClick={() => onAnswer(estimate / 100)}
              data-testid="quiz-check"
            >
              {t('quiz.check')}
            </button>
          </div>
        ) : (
          <div
            role="group"
            aria-label={t('quiz.choices')}
            className="grid gap-2"
          >
            {choices(question, t).map((choice) => (
              <button
                key={choice.value}
                type="button"
                className={`${chipButton} justify-start text-left`}
                onClick={() => onAnswer(choice.value)}
                data-testid={`quiz-choice-${choice.value}`}
              >
                {choice.label}
              </button>
            ))}
          </div>
        ))}
      <p
        aria-live="polite"
        className={`font-semibold ${result?.correct === false ? 'text-danger' : ''}`}
        data-testid="quiz-verdict"
      >
        {verdict}
      </p>
      {given !== undefined && (
        <>
          <Solution question={question} />
          <button
            type="button"
            className={`${secondaryButton} w-full`}
            onClick={onNext}
            data-testid="quiz-next"
          >
            {t('quiz.next')}
          </button>
        </>
      )}
    </div>
  );
}

/** How many of `outcomes` equally likely ways make the chance: exact counts for the formula. */
function ways(chance: number, event: TotalEvent) {
  const outcomes = event.sides ** event.count;
  return { ways: Math.round(chance * outcomes), outcomes };
}

/** The exact answer, why, a chart of where it comes from, and where Learn goes further. */
function Solution({ question }: { question: Question }) {
  const { t, locale } = useI18n();
  const percent = (p: number) => formatPercent(p, locale);
  const oneInText = (p: number) =>
    t('quiz.oneIn', { n: formatNumber(oneIn(p), locale) });

  let answerText: string;
  let explanation: string;
  let formula: string;
  let inputs: [string, string][];
  let chart: { title: string; description: string; bars: Bar[] };
  let learn: 'bell' | 'lln';
  switch (question.kind) {
    case 'compare': {
      const a = ways(question.chanceA, question.a);
      const b = ways(question.chanceB, question.b);
      answerText = t(`quiz.answer.${question.answer}`, {
        event: eventText(question.answer === 'b' ? question.b : question.a, t),
        chanceA: percent(question.chanceA),
        chanceB: percent(question.chanceB),
      });
      explanation = t('quiz.explain.compare');
      formula = `P(A) = ${a.ways} / ${a.outcomes},  P(B) = ${b.ways} / ${b.outcomes}`;
      inputs = [
        [
          t('common.labelled', { label: 'A', value: eventText(question.a, t) }),
          percent(question.chanceA),
        ],
        [
          t('common.labelled', { label: 'B', value: eventText(question.b, t) }),
          percent(question.chanceB),
        ],
      ];
      chart = {
        title: t('quiz.chart.compare'),
        description: t('quiz.chart.compareDescription'),
        bars: (['a', 'b'] as const).map((side) => ({
          label: t('common.labelled', {
            label: side.toUpperCase(),
            value: eventText(question[side], t),
          }),
          tick: side.toUpperCase(),
          value: side === 'a' ? question.chanceA : question.chanceB,
          highlighted: question.answer === side,
        })),
      };
      learn = 'bell';
      break;
    }
    case 'total': {
      const { event } = question;
      const { ways: count, outcomes } = ways(question.chance, event);
      const distribution = numericSumDistribution(totalPool(event));
      answerText = `${percent(question.chance)} · ${oneInText(question.chance)}`;
      explanation = t('quiz.explain.total');
      formula = `P(${event.count}d${event.sides} ${event.atLeast ? '≥' : '='} ${event.value}) = ${count} / ${outcomes}`;
      inputs = [[eventText(event, t), percent(question.chance)]];
      chart = {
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
      };
      learn = 'bell';
      break;
    }
    case 'hits': {
      const counts = countDistribution(
        {
          entries: [
            { die: standardDie(question.sides), count: question.rolls },
          ],
        },
        { kind: 'equals', value: question.face },
      );
      answerText = `${percent(question.chance)} · ${oneInText(question.chance)}`;
      explanation = t('quiz.explain.hits', {
        face: question.face,
        sides: question.sides,
        rolls: question.rolls,
      });
      const n = question.rolls;
      const p = `1/${question.sides}`;
      formula =
        question.hits === 1
          ? `1 − (1 − ${p})^${n}`
          : `1 − (1 − ${p})^${n} − ${n} · ${p} · (1 − ${p})^${n - 1}`;
      inputs = [
        ['p', `${p} = ${percent(1 / question.sides)}`],
        ['n', String(n)],
        ['k ≥', String(question.hits)],
      ];
      chart = {
        title: t('quiz.chart.hits', { face: question.face, rolls: n }),
        description: t('quiz.chart.hitsDescription'),
        bars: counts.probabilities.map((value, count) => ({
          label: t('quiz.chart.count', { count }),
          tick: String(count),
          value,
          highlighted: count >= question.hits,
        })),
      };
      learn = 'lln';
      break;
    }
    case 'fallacy': {
      answerText = t('quiz.answer.same', { chance: percent(question.chance) });
      explanation = t('quiz.explain.fallacy', {
        face: question.face,
        sides: question.sides,
      });
      formula = `P(${question.face} | ${question.missing} × not ${question.face}) = P(${question.face}) = 1/${question.sides}`;
      inputs = [['p', percent(question.chance)]];
      chart = {
        title: t('quiz.chart.fallacy'),
        description: t('quiz.chart.fallacyDescription'),
        bars: Array.from({ length: question.sides }, (_, index) => ({
          label: String(index + 1),
          value: question.chance,
          highlighted: index + 1 === question.face,
        })),
      };
      learn = 'lln';
      break;
    }
  }

  return (
    <div className="space-y-3" data-testid="quiz-solution">
      <Figure
        label={t('quiz.exact')}
        value={answerText}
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

/** The day's set answered: its score and each answer's result, and a new set tomorrow. */
function DayDone({ progress }: { progress: DayProgress }) {
  const { t, locale } = useI18n();
  return (
    <Card title={t('quiz.daily')} testId="quiz-day-done">
      <p>{t('quiz.dayDone')}</p>
      <div className="mt-3">
        <Figure
          label={t('quiz.dayScore')}
          value={t('quiz.scoreValue', {
            score: formatNumber(progress.score ?? 0, locale, 0),
          })}
          infoTitle={t('quiz.dayScore')}
          info={<p>{t('quiz.explainScore')}</p>}
          testId="quiz-day-score"
        />
      </div>
      <h3 className="mt-4 text-sm font-semibold">{t('quiz.dayAnswers')}</h3>
      <ol className="mt-2 space-y-2 text-sm">
        {progress.questions.map((question, index) => {
          const given = progress.given[index];
          const result = given && score(question, given.answer);
          return (
            <li key={question.seed} data-testid="quiz-day-answer">
              <span>{prompt(question, t)}</span>{' '}
              <span className="font-semibold">
                {result?.off !== undefined
                  ? t('quiz.resultOff', {
                      points: formatNumber(result.off * 100, locale, 1),
                    })
                  : t(
                      result?.correct ? 'quiz.resultRight' : 'quiz.resultWrong',
                    )}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

/** One score for how well estimates and picks match the exact odds, with what goes into it. */
function CalibrationCard({ answers }: { answers: readonly QuizAnswer[] }) {
  const { t, locale, tCount } = useI18n();
  const result = calibration(answers);
  return (
    <Card title={t('quiz.calibration')} testId="quiz-calibration">
      {result.score === undefined ? (
        <p className="text-sm text-muted-foreground">
          {t('quiz.calibrationEmpty')}
        </p>
      ) : (
        <div className="space-y-3">
          <Figure
            label={t('quiz.score')}
            value={t('quiz.scoreValue', {
              score: formatNumber(result.score, locale, 0),
            })}
            infoTitle={t('quiz.score')}
            info={
              <>
                <p>{t('quiz.explainScore')}</p>
                <Formula>{'100 × (1 − mean penalty)'}</Formula>
                <Inputs
                  rows={[
                    [t('quiz.answers'), String(result.answers)],
                    [
                      t('quiz.penalty'),
                      formatNumber(1 - result.score / 100, locale, 3),
                    ],
                  ]}
                />
              </>
            }
            testId="quiz-score"
            large
          />
          <div className="grid gap-3 sm:grid-cols-2">
            {result.meanOff !== undefined && (
              <Figure
                label={t('quiz.estimatesOff')}
                value={t('quiz.points', {
                  points: formatNumber(result.meanOff * 100, locale, 1),
                })}
                infoTitle={t('quiz.estimatesOff')}
                info={
                  <>
                    <p>{t('quiz.explainOff')}</p>
                    <Formula>{'mean |estimate − exact|'}</Formula>
                    <Inputs
                      rows={[[t('quiz.answers'), String(result.estimates)]]}
                    />
                  </>
                }
                testId="quiz-off"
              />
            )}
            {result.choices > 0 && (
              <Figure
                label={t('quiz.choicesRight')}
                value={t('quiz.ofCount', {
                  right: result.right,
                  count: result.choices,
                })}
                infoTitle={t('quiz.choicesRight')}
                info={<p>{t('quiz.explainRight')}</p>}
                testId="quiz-right"
              />
            )}
          </div>
          <p className="text-sm text-muted-foreground">
            {tCount(
              'quiz.basedOn',
              Math.min(result.answers, CALIBRATION_WINDOW),
            )}
          </p>
        </div>
      )}
    </Card>
  );
}

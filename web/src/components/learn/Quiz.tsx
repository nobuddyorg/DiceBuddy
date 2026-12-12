'use client';

import { useId, useMemo, useState } from 'react';

import {
  COMPARE_CHOICES,
  dayKey,
  FALLACY_CHOICES,
  isEstimate,
  questionFromSeed,
  type Question,
} from '@/engine/quiz';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatWholePercent } from '@/lib/format';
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

import { eventText, Solution, type Translate } from './QuizSolution';

const MODES = ['daily', 'practice'] as const;
type Mode = (typeof MODES)[number];
type Answer = number | string;

/** Less than half a point off: as close as a slider in whole percents can come to an exact chance. */
const SPOT_ON = 0.005;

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

/** What an answer earned, as said right after it: how far off an estimate was, or whether a pick was right. */
function verdictText(
  question: Question,
  given: Answer,
  t: Translate,
  locale: string,
): string {
  const result = score(question, given);
  if (result.off === undefined)
    return t(result.correct ? 'quiz.right' : 'quiz.wrong');
  const estimate = formatWholePercent(Number(given), locale);
  return result.off < SPOT_ON
    ? t('quiz.spotOn', { estimate })
    : t('quiz.off', {
        estimate,
        points: formatNumber(result.off * 100, locale, 1),
      });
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
    given === undefined ? '' : verdictText(question, given, t, locale);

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
                {formatWholePercent(estimate / 100, locale)}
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
              aria-valuetext={formatWholePercent(estimate / 100, locale)}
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

import {
  COMPARE_CHOICES,
  dailyQuestions,
  FALLACY_CHOICES,
  isEstimate,
  questionFromSeed,
  QUESTION_KINDS,
  type Question,
  type QuestionKind,
} from '@/engine/quiz';

/*
 * The quiz's progress: each answer as the seed and kind of its question and what was answered. Questions come back
 * from their seeds, so the progress is a few numbers per answer, travels in Settings (and so in an export), and every
 * score is worked out from it rather than stored.
 */

export interface QuizAnswer {
  readonly seed: number;
  readonly kind: QuestionKind;
  /** An estimate from 0 to 1, or the choice picked. */
  readonly answer: number | string;
  readonly time: number;
  /** For a question of the day's set: the day, YYYY-MM-DD. */
  readonly day?: string;
}

export interface QuizProgress {
  readonly answers: readonly QuizAnswer[];
}

export const DEFAULT_QUIZ: QuizProgress = { answers: [] };

/** The answers kept: enough for the calibration and today's set, small enough for the settings. */
export const MAX_ANSWERS = 200;
/** The calibration looks at the latest answers only, so it follows how your intuition is now. */
export const CALIBRATION_WINDOW = 50;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Whether `answer` is something the question of `kind` can be answered with. */
function validAnswer(kind: QuestionKind, answer: unknown): boolean {
  if (kind === 'total' || kind === 'hits')
    // Number.isFinite is false for anything but a number, so it checks the type as well.
    return (
      Number.isFinite(answer) &&
      (answer as number) >= 0 &&
      (answer as number) <= 1
    );
  const choices: readonly unknown[] =
    kind === 'compare' ? COMPARE_CHOICES : FALLACY_CHOICES;
  return choices.includes(answer);
}

function isAnswer(value: unknown): value is QuizAnswer {
  // Object() turns null and other non-objects into something without these fields, which then fails every check.
  const entry = Object(value) as Partial<Record<keyof QuizAnswer, unknown>>;
  return (
    Number.isInteger(entry.seed) &&
    (entry.seed as number) >= 0 &&
    (entry.seed as number) < 2 ** 32 &&
    QUESTION_KINDS.includes(entry.kind as QuestionKind) &&
    validAnswer(entry.kind as QuestionKind, entry.answer) &&
    Number.isFinite(entry.time) &&
    (entry.day === undefined ||
      (typeof entry.day === 'string' && DAY.test(entry.day)))
  );
}

/** Stored progress made safe: answers this version cannot read are dropped, and at most the latest MAX_ANSWERS kept. */
export function normalizeQuiz(stored: unknown): QuizProgress {
  const answers =
    typeof stored === 'object' &&
    stored !== null &&
    Array.isArray((stored as { answers?: unknown }).answers)
      ? (stored as { answers: unknown[] }).answers.filter(isAnswer)
      : [];
  return { answers: answers.slice(-MAX_ANSWERS) };
}

/** The question an answer was given to. */
export function questionOf(
  answer: Pick<QuizAnswer, 'seed' | 'kind'>,
): Question {
  return questionFromSeed(answer.seed, answer.kind);
}

/** Adds an answer; a question of the day's set is answered once, so a second answer to it is ignored. */
export function recordAnswer(
  progress: QuizProgress,
  answer: QuizAnswer,
): QuizProgress {
  const repeated =
    answer.day !== undefined &&
    progress.answers.some(
      (given) => given.day === answer.day && given.seed === answer.seed,
    );
  if (repeated) return progress;
  return { answers: [...progress.answers, answer].slice(-MAX_ANSWERS) };
}

/** How an answer did. */
export interface Score {
  /**
   * The Brier penalty, 0 (perfect) to 1. For an estimate e of a chance p it is (e − p)²: the part of the Brier score
   * that comes from the estimate, as an event with chance p costs p(1 − p) on average even when forecast perfectly.
   * For a choice, the pick counts as 100 % sure: 0 when right, 1 when wrong.
   */
  readonly penalty: number;
  /** For an estimate: how far off it was, |e − p|. */
  readonly off?: number;
  /** For a choice: whether it was right. */
  readonly correct?: boolean;
}

export function score(question: Question, answer: number | string): Score {
  if (isEstimate(question)) {
    const off = Math.abs((answer as number) - question.chance);
    return { penalty: off ** 2, off };
  }
  const correct = answer === question.answer;
  return { penalty: correct ? 0 : 1, correct };
}

export interface Calibration {
  /** The answers it looks at: the latest CALIBRATION_WINDOW. */
  readonly answers: number;
  /** 100 × (1 − the mean penalty); undefined before any answer. */
  readonly score?: number;
  readonly estimates: number;
  /** The mean distance of the estimates from the exact chance; undefined without estimates. */
  readonly meanOff?: number;
  readonly choices: number;
  readonly right: number;
}

/** The calibration over the latest answers: one score, with how far off the estimates were and how many picks were right. */
export function calibration(
  answers: readonly QuizAnswer[],
  window = CALIBRATION_WINDOW,
): Calibration {
  const scored = answers
    .slice(-window)
    .map((given) => score(questionOf(given), given.answer));
  const offs = scored.flatMap((s) => (s.off === undefined ? [] : [s.off]));
  const picks = scored.filter((s) => s.correct !== undefined);
  const mean = (list: readonly number[]) =>
    list.reduce((sum, value) => sum + value, 0) / list.length;
  return {
    answers: scored.length,
    ...(scored.length > 0
      ? { score: 100 * (1 - mean(scored.map((s) => s.penalty))) }
      : {}),
    estimates: offs.length,
    ...(offs.length > 0 ? { meanOff: mean(offs) } : {}),
    choices: picks.length,
    right: picks.filter((s) => s.correct).length,
  };
}

export interface DayProgress {
  readonly questions: readonly Question[];
  /** The answer given to each question of the set, if any. */
  readonly given: readonly (QuizAnswer | undefined)[];
  /** The first question not answered yet; the set's length once all are. */
  readonly next: number;
  /** The day's score so far, as the calibration counts it: 100 × (1 − mean penalty) of the answered ones. */
  readonly score?: number;
}

/** Where the day's set stands: its questions, what was answered, what comes next. */
export function dayProgress(
  answers: readonly QuizAnswer[],
  day: string,
): DayProgress {
  const questions = dailyQuestions(day);
  const given = questions.map((question) =>
    answers.find(
      (answer) => answer.day === day && answer.seed === question.seed,
    ),
  );
  const next = given.findIndex((answer) => answer === undefined);
  const answered = given.flatMap((answer, index) =>
    answer ? [score(questions[index], answer.answer).penalty] : [],
  );
  return {
    questions,
    given,
    next: next === -1 ? questions.length : next,
    ...(answered.length > 0
      ? {
          score:
            100 *
            (1 - answered.reduce((sum, p) => sum + p, 0) / answered.length),
        }
      : {}),
  };
}

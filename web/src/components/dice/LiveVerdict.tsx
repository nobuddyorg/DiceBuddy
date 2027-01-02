'use client';

import type { Face } from '@/engine/dice';
import {
  PRIOR_ROLLS_PER_FACE,
  TOLERANCES,
  type SequentialReport,
} from '@/engine/sequential';
import { useI18n } from '@/i18n/useI18n';
import {
  formatNumber,
  formatPValue,
  formatPercent,
  formatWholePercent,
} from '@/lib/format';

import { Card } from '../ui/Card';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Segmented } from '../ui/Segmented';
import { biasText, formatEvidence, formatRelative } from './LabFrame';

/** The evidence gauge runs on a log scale from 1 : 30 to 300 : 1. */
const GAUGE_MIN = -1.5;
const GAUGE_MAX = 2.5;

const BADGE: Record<
  SequentialReport['verdict'],
  { glyph: string; tone: string }
> = {
  keepRolling: {
    glyph: '…',
    tone: 'border-control-border bg-muted text-foreground',
  },
  looksFair: {
    glyph: '✓',
    tone: 'border-accent bg-accent-fill text-accent-fill-foreground',
  },
  biased: {
    glyph: '!',
    tone: 'border-[var(--series-2)] bg-[var(--series-2)] text-[var(--card)]',
  },
  slightlyBiased: {
    glyph: '≈',
    tone: 'border-[var(--series-2)] bg-card text-foreground',
  },
};

/** The flagged faces as a list in words: "6 and 1". */
function faceList(
  faces: readonly Face[],
  report: SequentialReport,
  flag: 'often' | 'rarely',
  and: string,
): string {
  const labels = report.faceReports.flatMap((face, index) =>
    face.flag === flag ? [String(faces[index])] : [],
  );
  if (labels.length <= 1) return labels.join('');
  return `${labels.slice(0, -1).join(', ')} ${and} ${labels.at(-1)}`;
}

type Translate = ReturnType<typeof useI18n>['t'];

/** The verdict in a sentence or two: the evidence, the tolerance, and which faces are off. */
export function verdictSentence(
  report: SequentialReport,
  faces: readonly Face[],
  t: Translate,
  locale: string,
): string {
  const tol = formatWholePercent(report.tolerance, locale);
  const often = faceList(faces, report, 'often', t('lab.and'));
  const rarely = faceList(faces, report, 'rarely', t('lab.and'));
  const evidence = formatEvidence(report.logEvidence, locale);
  const needed = formatNumber(1 / report.alpha, locale);
  const sentence =
    report.rolls === 0
      ? t('lab.sentence.start')
      : report.verdict === 'keepRolling'
        ? t('lab.sentence.keepRolling', { evidence, needed })
        : report.verdict === 'looksFair'
          ? t('lab.sentence.looksFair', {
              tolerance: tol,
              bound: formatWholePercent(report.deviation.upper, locale),
            })
          : t(
              report.verdict === 'biased'
                ? 'lab.sentence.biased'
                : 'lab.sentence.slightlyBiased',
              {
                evidence: formatEvidence(report.peakLogEvidence, locale),
                roll: report.crossedAt ?? 0,
                tolerance: tol,
              },
            );
  return [
    sentence,
    often && t('lab.sentence.often', { faces: often }),
    rarely && t('lab.sentence.rarely', { faces: rarely }),
  ]
    .filter(Boolean)
    .join(' ');
}

/** The live verdict: keep rolling, looks fair, (slightly) biased – with the evidence, its gauge and what comes next. */
export function LiveVerdict({
  faces,
  report,
  tolerance,
  onTolerance,
  compact,
}: {
  faces: readonly Face[];
  report: SequentialReport;
  tolerance: number;
  onTolerance: (tolerance: number) => void;
  compact?: boolean;
}) {
  const { t, locale, tCount } = useI18n();
  const tol = formatWholePercent(report.tolerance, locale);
  const evidence = formatEvidence(report.logEvidence, locale);
  const needed = formatNumber(1 / report.alpha, locale);
  const sentence = verdictSentence(report, faces, t, locale);
  const badge = BADGE[report.verdict];

  const headline = (
    <div className="flex items-start gap-3">
      <span
        className={`mt-0.5 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 text-lg font-bold transition-colors duration-500 ${badge.tone}`}
        aria-hidden="true"
      >
        {badge.glyph}
      </span>
      <div className="min-w-0">
        <p
          className="text-xl font-semibold tracking-tight"
          data-testid="lab-verdict-text"
        >
          {t(`lab.verdict.${report.verdict}`)}
        </p>
        <p
          className="text-sm text-muted-foreground"
          data-testid="lab-verdict-sentence"
        >
          {sentence}
        </p>
      </div>
    </div>
  );

  if (compact)
    return (
      <div
        className="flex items-center gap-3"
        data-testid="lab-verdict-compact"
        data-verdict={report.verdict}
      >
        <span
          className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 text-base font-bold ${badge.tone}`}
          aria-hidden="true"
        >
          {badge.glyph}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">
            {t(`lab.verdict.${report.verdict}`)}
          </p>
          <p className="text-xs text-muted-foreground tabular">
            {tCount('lab.compact', report.rolls, {
              evidence,
              needed,
            })}
          </p>
        </div>
        <Gauge report={report} small />
      </div>
    );

  return (
    <Card testId="lab-verdict">
      <div
        className="space-y-4"
        data-verdict={report.verdict}
        role="status"
        aria-live="polite"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="eyebrow">{t('lab.title')}</span>
          <span className="eyebrow tabular">
            {tCount('lab.rollsSoFar', report.rolls)}
          </span>
        </div>
        {headline}
        <Gauge report={report} />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-border pt-4">
        <Figure
          label={t('lab.evidence')}
          value={evidence}
          infoTitle={t('lab.method.title')}
          testId="lab-evidence"
          info={<MethodExplanation report={report} />}
        />
        <Figure
          label={t('lab.pValue')}
          value={formatPValue(report.pValue, locale, 3)}
          infoTitle={t('lab.pValue')}
          testId="lab-p"
          info={
            <>
              <p>{t('lab.pValueInfo')}</p>
              <Formula>{'pₙ = min(1, 1 / maxₘ≤ₙ Eₘ)'}</Formula>
              <Inputs
                rows={[
                  [
                    t('lab.peak'),
                    formatEvidence(report.peakLogEvidence, locale),
                  ],
                  [t('lab.peakAt'), String(report.peakAt)],
                  ['p', formatPValue(report.pValue, locale, 4)],
                ]}
              />
            </>
          }
        />
        <Figure
          label={t('lab.bias')}
          value={report.rolls === 0 ? '–' : biasText(report, locale, t)}
          infoTitle={t('lab.bias')}
          testId="lab-bias"
          info={
            <>
              <p>{t('lab.biasInfo')}</p>
              <Formula>{'dev = maxᵢ |pᵢ − 1/k| / (1/k)'}</Formula>
              <Inputs
                rows={[
                  [
                    t('lab.observed'),
                    formatRelative(report.deviation.estimate, locale),
                  ],
                  [
                    t('lab.lowerBound'),
                    formatPercent(report.deviation.lower, locale),
                  ],
                  [
                    t('lab.upperBound'),
                    formatPercent(report.deviation.upper, locale),
                  ],
                  [t('lab.toleranceLabel'), tol],
                ]}
              />
            </>
          }
        />
        <Figure
          label={t('lab.outlook')}
          value={<Outlook report={report} />}
          infoTitle={t('lab.outlook')}
          testId="lab-outlook"
          info={
            <>
              <p>{t('lab.outlookInfo')}</p>
              <Inputs
                rows={[
                  [
                    t('lab.outlookFair'),
                    report.outlook.toFair === undefined
                      ? '–'
                      : formatNumber(report.outlook.toFair, locale),
                  ],
                  [
                    t('lab.outlookBiased'),
                    report.outlook.toBiased === undefined
                      ? '–'
                      : formatNumber(report.outlook.toBiased, locale),
                  ],
                ]}
              />
            </>
          }
        />
      </div>
      <div className="mt-4 space-y-1 border-t border-border pt-4">
        <p className="text-sm font-semibold">{t('lab.toleranceLabel')}</p>
        <Segmented
          label={t('lab.toleranceLabel')}
          options={TOLERANCES.map((value) => ({
            value: String(value),
            label: `±${formatWholePercent(value, locale)}`,
          }))}
          value={String(tolerance)}
          onChange={(value) => onTolerance(Number(value))}
          testId="lab-tolerance"
        />
        <p className="text-xs text-muted-foreground">
          {t('lab.toleranceNote')}
        </p>
      </div>
    </Card>
  );
}

function Outlook({ report }: { report: SequentialReport }) {
  const { t, locale } = useI18n();
  const { toFair, toBiased } = report.outlook;
  if (
    report.verdict === 'biased' ||
    (report.verdict !== 'keepRolling' && toFair === undefined)
  )
    return <span>{t('lab.outlookDone')}</span>;
  // The nearer conclusion the data point to; the other is in the info dialog.
  const next =
    toBiased !== undefined && (toFair === undefined || toBiased < toFair)
      ? { rolls: toBiased, key: 'lab.outlookToBiased' as const }
      : toFair !== undefined
        ? { rolls: toFair, key: 'lab.outlookToFair' as const }
        : undefined;
  if (!next) return <span>{t('lab.outlookLong')}</span>;
  return (
    <span className="block">
      <span>≈ {formatNumber(next.rolls, locale)}</span>
      <span className="block text-xs font-normal text-muted-foreground">
        {t(next.key)}
      </span>
    </span>
  );
}

function Gauge({
  report,
  small,
}: {
  report: SequentialReport;
  small?: boolean;
}) {
  const { t, locale } = useI18n();
  const position = (logEvidence: number) => {
    const log10 = logEvidence / Math.LN10;
    return Math.min(
      1,
      Math.max(0, (log10 - GAUGE_MIN) / (GAUGE_MAX - GAUGE_MIN)),
    );
  };
  const threshold = position(Math.log(1 / report.alpha));
  const one = position(0);
  const now = position(report.logEvidence);
  const peak = position(report.peakLogEvidence);
  if (small)
    return (
      <div
        className="relative h-2 w-20 shrink-0 rounded-full bg-muted"
        aria-hidden="true"
      >
        <div
          className="absolute inset-y-0 right-0 rounded-r-full"
          style={{
            left: `${threshold * 100}%`,
            background: 'color-mix(in oklab, var(--series-2) 45%, transparent)',
          }}
        />
        <div
          className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-card bg-foreground"
          style={{ left: `${now * 100}%` }}
        />
      </div>
    );
  const ticks = [0.1, 1, 10, 100];
  return (
    <div aria-hidden="true" className="select-none">
      <div className="relative h-3 rounded-full bg-muted">
        <div
          className="absolute inset-y-0 rounded-l-full"
          style={{
            left: 0,
            width: `${one * 100}%`,
            background: 'color-mix(in oklab, var(--accent) 22%, transparent)',
          }}
        />
        <div
          className="absolute inset-y-0 right-0 rounded-r-full"
          style={{
            left: `${threshold * 100}%`,
            background: 'color-mix(in oklab, var(--series-2) 40%, transparent)',
          }}
        />
        <div
          className="absolute -top-1 bottom-[-4px] w-0.5 bg-foreground"
          style={{ left: `${threshold * 100}%` }}
        />
        {report.peakAt > 0 && (
          <div
            className="absolute -top-2.5 h-0 w-0 -translate-x-1/2 border-x-[5px] border-t-[7px] border-x-transparent border-t-muted-foreground"
            style={{ left: `${peak * 100}%` }}
          />
        )}
        <div
          className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-card bg-foreground shadow transition-[left] duration-300 ease-out"
          style={{ left: `${now * 100}%` }}
        />
      </div>
      <div className="relative mt-1.5 h-4 text-[11px] text-muted-foreground tabular">
        {ticks.map((tick) => (
          <span
            key={tick}
            className="absolute -translate-x-1/2"
            style={{ left: `${position(Math.log(tick)) * 100}%` }}
          >
            {formatNumber(tick, locale, 1)}
          </span>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground">
        <span>{t('lab.gauge.fair')}</span>
        <span>
          {t('lab.gauge.biased', {
            odds: formatNumber(1 / report.alpha, locale),
          })}
        </span>
      </div>
    </div>
  );
}

/** The Info dialog of the evidence: what the test does, why it may be watched live, and where it comes from. */
function MethodExplanation({ report }: { report: SequentialReport }) {
  const { t, locale } = useI18n();
  return (
    <>
      <p>{t('lab.method.why')}</p>
      <p>{t('lab.method.how')}</p>
      <Formula>
        {
          'Mᵢ(p) = B(a + xᵢ, b + n − xᵢ) / B(a, b) / (pˣⁱ (1 − p)ⁿ⁻ˣⁱ);  E = (1/k) Σᵢ Mᵢ(1/k)'
        }
      </Formula>
      <p>
        {t('lab.method.stop', { odds: formatNumber(1 / report.alpha, locale) })}
      </p>
      <p>{t('lab.method.fair')}</p>
      <Inputs
        rows={[
          ['n', formatNumber(report.rolls, locale)],
          ['k', String(report.faces)],
          [
            'a, b',
            `${PRIOR_ROLLS_PER_FACE}, ${PRIOR_ROLLS_PER_FACE * (report.faces - 1)}`,
          ],
          ['α', formatPercent(report.alpha, locale)],
          ['E', formatEvidence(report.logEvidence, locale)],
          [t('lab.peak'), formatEvidence(report.peakLogEvidence, locale)],
        ]}
      />
      <p className="text-xs text-muted-foreground">
        {t('lab.method.references')}
      </p>
      <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
        <li>
          Ramdas, Grünwald, Vovk &amp; Shafer (2023). Game-theoretic statistics
          and safe anytime-valid inference. Statistical Science 38(4).
        </li>
        <li>
          Lindon &amp; Malek (2022). Anytime-valid inference for multinomial
          count data. NeurIPS 35.
        </li>
        <li>
          Howard, Ramdas, McAuliffe &amp; Sekhon (2021). Time-uniform,
          nonparametric, nonasymptotic confidence sequences. Annals of
          Statistics 49(2).
        </li>
        <li>Ville (1939). Étude critique de la notion de collectif.</li>
      </ul>
    </>
  );
}

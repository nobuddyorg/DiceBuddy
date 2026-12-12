'use client';

import { useId, useMemo, useRef, useState } from 'react';

import { readsAsD6 } from '@/camera/roll';
import { CameraReader } from '@/components/camera/CameraReader';
import { BarChart } from '@/components/charts/BarChart';
import {
  goodnessOfFit,
  minimumRolls,
  power,
  requiredRolls,
  verdict,
  DETECTABLE_FACTOR,
  SIGNIFICANCE,
  TARGET_POWER,
  type GoodnessOfFit,
} from '@/engine/chiSquare';
import { standardDie, type Die } from '@/engine/dice';
import { DEFAULT_TOLERANCE, sequentialTest } from '@/engine/sequential';
import { useI18n } from '@/i18n/useI18n';
import { newId } from '@/lib/id';
import { formatNumber, formatPercent } from '@/lib/format';
import { namedDie, useAppState } from '@/state/AppState';
import {
  BENCH_SIDES,
  entryCounts,
  labEntries,
  type LabEntry,
} from '@/state/fairness';
import { useAllRolls } from '@/state/useAllRolls';
import type { RollRecord, SessionRecord } from '@/storage/schema';

import { Card } from '../ui/Card';
import { dangerButton, input, label } from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { Segmented } from '../ui/Segmented';
import { DieNet } from './DieNet';
import { EntryPad } from './EntryPad';
import { FaceIntervals } from './FaceIntervals';
import { LiveVerdict, verdictSentence } from './LiveVerdict';
import { OverTime } from './OverTime';
import { ReportCard } from './ReportCard';

const VIEWS = ['intervals', 'net', 'time'] as const;
type View = (typeof VIEWS)[number];

/** The face counts a fairness test runs on: for a named die every manual result anywhere, for a standard die its bench run. */
export function benchCounts(
  die: Die,
  rolls: readonly RollRecord[],
  sessions: readonly SessionRecord[],
): number[] {
  return entryCounts(labEntries(die, rolls, sessions), die.faces.length);
}

/**
 * The fairness lab: pick a die, enter what it rolls, and watch a sequential test that may be read after every roll –
 * keep rolling, looks fair or likely biased – with the faces' intervals, the die unfolded, its behaviour over time, a
 * report card, and the classic fixed-size chi-square test alongside.
 */
export function TestBench({ initialDie }: { initialDie?: string }) {
  const { t } = useI18n();
  const app = useAppState();
  const selectId = useId();
  const [choice, setChoice] = useState(initialDie ?? 'd6');
  const named = app.namedDice.find((die) => die.id === choice);
  const die: Die = named
    ? namedDie(named)
    : standardDie(Number(choice.slice(1)) || 6);

  return (
    <div className="space-y-4" data-testid="test-bench">
      <div>
        <h2 className="text-lg font-semibold tracking-tight">
          {t('lab.heading')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('lab.intro')}</p>
      </div>
      <Card title={t('bench.pick')} headingLevel={3}>
        <label htmlFor={selectId} className={label}>
          {t('bench.die')}
        </label>
        <select
          id={selectId}
          className={`${input} mt-1`}
          value={choice}
          onChange={(event) => setChoice(event.target.value)}
          data-testid="bench-die"
        >
          {BENCH_SIDES.map((sides) => (
            <option key={sides} value={`d${sides}`}>
              d{sides}
            </option>
          ))}
          {app.namedDice.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        {app.namedDice.length > 0 && (
          <div
            className="mt-3 flex flex-wrap gap-2"
            role="group"
            aria-label={t('lab.myDice')}
          >
            {app.namedDice.map((d) => (
              <button
                key={d.id}
                type="button"
                className="inline-flex min-h-11 items-center gap-2 rounded-full border border-control-border bg-card px-3 text-sm font-semibold [overflow-wrap:anywhere] transition-colors hover:bg-muted aria-pressed:border-foreground aria-pressed:bg-foreground aria-pressed:text-background"
                aria-pressed={choice === d.id}
                onClick={() => setChoice(d.id)}
              >
                <span
                  className="inline-block h-3.5 w-3.5 rounded-full border border-control-border"
                  style={{ background: d.colour }}
                  aria-hidden="true"
                />
                {d.name}
              </button>
            ))}
          </div>
        )}
        <p className="mt-2 text-sm text-muted-foreground">
          {named ? t('bench.namedKeeps') : t('bench.standardRun')}
        </p>
      </Card>
      <Lab
        key={die.id}
        die={die}
        colour={named?.colour}
        named={named !== undefined}
      />
    </div>
  );
}

function Lab({
  die,
  colour,
  named,
}: {
  die: Die;
  colour: string | undefined;
  named: boolean;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const { rolls } = useAllRolls();
  const [tolerance, setTolerance] = useState<number>(DEFAULT_TOLERANCE);
  const [rapid, setRapid] = useState(false);
  const [view, setView] = useState<View>('intervals');
  // Entries show at once; the stored list catches up a moment later. Undone ones vanish at once too.
  const [pending, setPending] = useState<readonly LabEntry[]>([]);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(new Set());
  const inflight = useRef(new Map<string, Promise<unknown>>());
  const stored = useMemo(
    () => labEntries(die, rolls, app.sessions),
    // die is fixed for this component (keyed by its id).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rolls, app.sessions],
  );
  const entries = useMemo(() => {
    const ids = new Set(stored.map((entry) => entry.rollId));
    return [
      ...stored,
      ...pending.filter((entry) => !ids.has(entry.rollId)),
    ].filter((entry) => !removed.has(entry.rollId));
  }, [stored, pending, removed]);
  const sequence = useMemo(
    () => entries.map((entry) => entry.faceIndex),
    [entries],
  );
  const report = useMemo(
    () => sequentialTest(sequence, die.faces.length, { tolerance }),
    [sequence, die.faces.length, tolerance],
  );
  const last = entries.at(-1);

  const enter = (faceIndex: number) => {
    const id = newId();
    const storedIds = new Set(stored.map((entry) => entry.rollId));
    setPending((list) => [
      ...list.filter((entry) => !storedIds.has(entry.rollId)),
      { rollId: id, sessionId: '', time: Date.now(), faceIndex, bench: true },
    ]);
    const write = app.addBenchRoll(die, faceIndex, { id });
    inflight.current.set(id, write);
    void write
      .finally(() => inflight.current.delete(id))
      .catch(() => undefined);
  };
  const undo = () => {
    if (!last?.bench) return;
    const id = last.rollId;
    setRemoved((set) => new Set([...set, id]));
    const write = inflight.current.get(id) ?? Promise.resolve();
    void write.then(() => app.deleteRoll(id)).catch(() => undefined);
  };

  const counts = report.counts;
  const fit = goodnessOfFit(counts);
  const needed = requiredRolls(die.faces.length);
  const result = verdict(fit);

  return (
    <>
      <Card title={t('bench.tap')} headingLevel={3} testId="lab-entry">
        <EntryPad
          faces={die.faces}
          counts={counts}
          recent={sequence.slice(-8)}
          canUndo={last?.bench === true}
          onEnter={enter}
          onUndo={undo}
          rapid={rapid}
          onRapid={setRapid}
          status={
            <LiveVerdict
              faces={die.faces}
              report={report}
              tolerance={tolerance}
              onTolerance={setTolerance}
              compact
            />
          }
        />
        {!named && fit.rolls > 0 && (
          <button
            type="button"
            className={`${dangerButton} mt-3`}
            onClick={() => {
              setPending([]);
              void app.resetBench(die.id);
            }}
            data-testid="bench-reset"
          >
            {t('bench.reset')}
          </button>
        )}
      </Card>

      {app.settings.features.cameraReader && readsAsD6(die) && (
        <Card
          title={t('camera.benchTitle')}
          headingLevel={3}
          testId="bench-camera"
        >
          <CameraReader
            saveLabel={t('camera.saveBench')}
            onSave={(values) =>
              values.forEach((value) => enter(die.faces.indexOf(value)))
            }
          />
        </Card>
      )}

      <LiveVerdict
        faces={die.faces}
        report={report}
        tolerance={tolerance}
        onTolerance={setTolerance}
      />

      <Card title={t('lab.views.title')} headingLevel={3} testId="lab-views">
        <div className="space-y-4">
          <Segmented
            label={t('lab.views.title')}
            options={VIEWS.map((value) => ({
              value,
              label: t(`lab.views.${value}`),
            }))}
            value={view}
            onChange={setView}
            testId="lab-view"
          />
          <div key={view} className="fade-up">
            {view === 'intervals' ? (
              <FaceIntervals faces={die.faces} report={report} />
            ) : view === 'net' ? (
              <DieNet faces={die.faces} report={report} />
            ) : (
              <OverTime faces={die.faces} sequence={sequence} report={report} />
            )}
          </div>
        </div>
      </Card>

      <ReportCard
        die={die}
        colour={colour}
        report={report}
        entries={entries}
        sentence={verdictSentence(report, die.faces, t, locale)}
      />

      <div className="pt-2">
        <h3 className="text-base font-semibold">{t('lab.classic.title')}</h3>
        <p className="text-sm text-muted-foreground">{t('lab.classic.help')}</p>
      </div>

      <Card title={t('bench.plan')} headingLevel={3}>
        <Figure
          label={t('bench.required')}
          value={formatNumber(needed, locale)}
          infoTitle={t('bench.required')}
          testId="bench-required"
          info={
            <>
              <p>
                {t('explain.power', {
                  factor: formatNumber(DETECTABLE_FACTOR, locale),
                })}
              </p>
              <Formula>
                {
                  'w² = Σ (p₁ᵢ − p₀ᵢ)² / p₀ᵢ;  λ = n · w²;  power = P(χ²ₖ₋₁(λ) > χ²crit)'
                }
              </Formula>
              <Inputs
                rows={[
                  [t('bench.faces'), String(die.faces.length)],
                  ['α', formatPercent(SIGNIFICANCE, locale)],
                  [t('bench.power'), formatPercent(TARGET_POWER, locale)],
                  ['n', String(needed)],
                ]}
              />
            </>
          }
        />
        <div className="mt-3">
          <div className="flex justify-between text-sm">
            <span>{t('bench.progress', { rolls: fit.rolls, needed })}</span>
            <span className="tabular">
              {formatPercent(Math.min(1, fit.rolls / needed), locale)}
            </span>
          </div>
          <progress
            className="mt-1 h-3 w-full accent-[var(--accent)]"
            max={needed}
            value={Math.min(needed, fit.rolls)}
            aria-label={t('bench.progressLabel')}
          />
          <p className="mt-1 text-sm text-muted-foreground">
            {t('bench.currentPower', {
              power: formatPercent(power(fit.rolls, die.faces.length), locale),
            })}
          </p>
        </div>
      </Card>

      <Card title={t('bench.result')} headingLevel={3} testId="bench-result">
        <Verdict die={die} fit={fit} result={result} />
        {fit.rolls > 0 && (
          <div className="mt-4">
            <BarChart
              title={t('bench.chart', { die: die.name ?? die.id })}
              description={t('dice.frequenciesDescription')}
              bars={die.faces.map((face, index) => ({
                label: String(face),
                value: counts[index],
                expected: fit.expected[index],
                highlighted:
                  result.kind === 'suspicious' && index === result.face,
              }))}
              valueName={t('session.rolled')}
              expectedName={t('session.expected')}
              formatValue={(value) => formatNumber(value, locale, 1)}
            />
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">
          {t('lab.classic.peeking')}
        </p>
      </Card>
      {rapid && <div className="h-[26rem]" aria-hidden="true" />}
    </>
  );
}

function Verdict({
  die,
  fit,
  result,
}: {
  die: Die;
  fit: GoodnessOfFit;
  result: ReturnType<typeof verdict>;
}) {
  const { t, locale } = useI18n();
  const face = String(die.faces[fit.mostDeviating]);
  const sentence =
    result.kind === 'notEnough'
      ? t('bench.notEnough', { needed: result.needed })
      : result.kind === 'fair'
        ? t('bench.fair', { p: formatNumber(fit.pValue, locale, 3) })
        : t(result.direction === 'often' ? 'bench.often' : 'bench.rarely', {
            face: String(die.faces[result.face]),
            p: formatNumber(fit.pValue, locale, 3),
          });
  return (
    <div className="space-y-3">
      <p className="text-lg font-bold" data-testid="bench-verdict">
        {sentence}
      </p>
      {fit.rolls > 0 && (
        <div className="grid grid-cols-2 gap-3">
          <Figure
            label={t('bench.pValue')}
            value={formatNumber(fit.pValue, locale, 4)}
            infoTitle={t('bench.pValue')}
            testId="bench-p"
            info={
              <>
                <p>{t('explain.chiSquare')}</p>
                <Formula>
                  {'χ² = Σ (Oᵢ − Eᵢ)² / Eᵢ;  p = P(χ²ₖ₋₁ ≥ χ²)'}
                </Formula>
                <Inputs
                  rows={[
                    ['n', String(fit.rolls)],
                    ['χ²', formatNumber(fit.statistic, locale, 3)],
                    [t('bench.df'), String(fit.degreesOfFreedom)],
                    ['p', formatNumber(fit.pValue, locale, 4)],
                    [
                      t('bench.minimum'),
                      String(minimumRolls(die.faces.length)),
                    ],
                  ]}
                />
              </>
            }
          />
          <Figure
            label={t('bench.deviating', { face })}
            value={`${fit.residuals[fit.mostDeviating] >= 0 ? '+' : '−'}${formatNumber(Math.abs(fit.residuals[fit.mostDeviating]), locale, 2)} σ`}
            infoTitle={t('bench.deviatingTitle')}
            info={
              <>
                <p>{t('explain.residual')}</p>
                <Formula>{'rᵢ = (Oᵢ − Eᵢ) / √(Eᵢ · (1 − pᵢ))'}</Formula>
                <Inputs
                  rows={die.faces.map(
                    (f, i) =>
                      [
                        String(f),
                        `${formatNumber(fit.residuals[i], locale, 2)} σ`,
                      ] as const,
                  )}
                />
              </>
            }
          />
        </div>
      )}
    </div>
  );
}

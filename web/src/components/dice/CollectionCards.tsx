'use client';

import { BarChart } from '@/components/charts/BarChart';
import {
  faceList,
  isNumericFace,
  standardDie,
  STANDARD_SIDES,
} from '@/engine/dice';
import { dieDistribution, summarize } from '@/engine/distribution';
import { faceProbabilities, weightedDieDistribution } from '@/engine/steer';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent, formatSigned } from '@/lib/format';
import { newId } from '@/lib/id';
import { useAppState, type AppState } from '@/state/AppState';
import { uniqueName, type TrackRecord } from '@/state/collection';
import { dieLuck, dieOutcomes } from '@/state/evaluation';
import { loadedDice } from '@/state/gameMaster';
import type {
  DiceSetRecord,
  NamedDieRecord,
  RollRecord,
} from '@/storage/schema';

import { LuckExplanation } from '../session/LuckMeter';
import { Card } from '../ui/Card';
import {
  chipButton,
  dangerButton,
  quietButton,
  secondaryButton,
} from '../ui/classes';
import { Figure, Inputs } from '../ui/Info';

import { Photo } from './Photo';
import { useRollDie } from './useRollDie';

/** What a die or a set is made of and where it came from, as one quiet line. */
function Provenance({
  material,
  origin,
}: {
  material?: string;
  origin?: string;
}) {
  const { t } = useI18n();
  const parts = [
    material && t('collection.madeOf', { material }),
    origin && t('collection.from', { origin }),
  ].filter(Boolean);
  if (parts.length === 0) return null;
  return (
    <p className="text-sm text-muted-foreground" data-testid="provenance">
      {parts.join(' · ')}
    </p>
  );
}

/** One tap adds a standard die to a set, named after it ("Ruby d20") and described like it. */
function addStandard(app: AppState, set: DiceSetRecord, sides: number) {
  void app.saveDie({
    id: `named:${newId()}`,
    name: uniqueName(
      `${set.name} d${sides}`,
      app.namedDice.map((die) => die.name),
    ),
    colour: set.colour,
    faces: standardDie(sides).faces,
    createdAt: Date.now(),
    jailed: false,
    ...(set.material ? { material: set.material } : {}),
    ...(set.origin ? { origin: set.origin } : {}),
    setId: set.id,
  });
}

/** A set: its photo, what it is and how much its dice were rolled and tested, its dice, and a quick way to add more. */
export function SetCard({
  set,
  dice,
  records,
  onEdit,
  onAddDie,
  children,
}: {
  set: DiceSetRecord;
  dice: readonly NamedDieRecord[];
  records: ReadonlyMap<string, TrackRecord>;
  onEdit: () => void;
  onAddDie: () => void;
  children: React.ReactNode;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const rolled = dice.reduce(
    (sum, die) => sum + (records.get(die.id)?.rolls ?? 0),
    0,
  );
  const tested = dice.reduce(
    (sum, die) => sum + (records.get(die.id)?.tested ?? 0),
    0,
  );
  return (
    <section
      className="space-y-3 rounded-[var(--radius-card)] border border-border p-3 sm:p-4"
      aria-label={t('collection.setLabel', { name: set.name })}
      data-testid="dice-set"
    >
      <div className="flex items-start gap-3">
        <Photo id={set.id} name={set.name} size="large" />
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <span
              className="inline-block h-4 w-4 shrink-0 rounded-full border border-control-border"
              style={{ background: set.colour }}
              aria-hidden="true"
            />
            {set.name}
          </h2>
          <Provenance material={set.material} origin={set.origin} />
          <p
            className="text-sm text-muted-foreground tabular"
            data-testid="set-summary"
          >
            {t('collection.setSummary', {
              dice: formatNumber(dice.length, locale),
              rolls: formatNumber(rolled, locale),
              tested: formatNumber(tested, locale),
            })}
          </p>
        </div>
      </div>
      {children}
      <div className="space-y-2">
        <p className="text-sm font-semibold" id={`${set.id}-add`}>
          {t('collection.addToSet')}
        </p>
        <div
          className="flex flex-wrap gap-2"
          role="group"
          aria-labelledby={`${set.id}-add`}
        >
          {STANDARD_SIDES.map((sides) => (
            <button
              key={sides}
              type="button"
              className={chipButton}
              onClick={() => addStandard(app, set, sides)}
              aria-label={t('collection.addStandard', { sides })}
              data-testid={`set-add-d${sides}`}
            >
              d{sides}
            </button>
          ))}
          <button
            type="button"
            className={quietButton}
            onClick={onAddDie}
            data-testid="set-add-die"
          >
            {t('collection.addOther')}
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={secondaryButton}
          onClick={onEdit}
          data-testid="set-edit"
        >
          {t('collection.editSet')}
        </button>
        <button
          type="button"
          className={dangerButton}
          onClick={() => void app.deleteSet(set.id)}
          data-testid="set-delete"
        >
          {t('collection.deleteSet')}
        </button>
      </div>
    </section>
  );
}

/** A die of the collection with its record: rolls, luck, faces rolled, fairness tests, and the jail. */
export function NamedDieCard({
  die,
  rolls,
  record,
  headingLevel,
  onEdit,
  onTest,
}: {
  die: NamedDieRecord;
  rolls: readonly RollRecord[];
  record: TrackRecord | undefined;
  /** 3 under a set's or the single dice's heading, 2 when no heading stands above the card. */
  headingLevel: 2 | 3;
  onEdit: () => void;
  onTest?: () => void;
}) {
  const { t, locale, tCount } = useI18n();
  const app = useAppState();
  const rollDie = useRollDie();
  const outcomes = dieOutcomes(rolls, die.id);
  const luck = dieLuck(rolls, die.id);
  const counts = die.faces.map(
    (_, index) => outcomes.filter((o) => o.outcome.faceIndex === index).length,
  );
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <span
            className="inline-block h-5 w-5 rounded-full border border-control-border"
            style={{ background: die.colour }}
            aria-hidden="true"
          />
          {die.name}
          {die.jailed && (
            <span className="rounded bg-danger px-2 py-0.5 text-xs font-semibold text-background">
              {t('jail.jailed')}
            </span>
          )}
        </span>
      }
      headingLevel={headingLevel}
      testId="named-die"
    >
      <div className={`relative space-y-3 ${die.jailed ? 'opacity-80' : ''}`}>
        {die.jailed && (
          <div
            className="pointer-events-none absolute inset-0 z-10 rounded-lg"
            style={{
              background:
                'repeating-linear-gradient(90deg, transparent 0 22px, var(--foreground) 22px 28px)',
              opacity: 0.35,
            }}
            aria-hidden="true"
            data-testid="jail-bars"
          />
        )}
        <div className="flex items-start gap-3">
          <Photo id={die.id} name={die.name} />
          <div className="min-w-0 space-y-1">
            {/* A space after each comma: the line breaks between two faces, not inside one. */}
            <p className="font-mono text-sm wrap-anywhere text-muted-foreground">
              {faceList(die.faces).replaceAll(',', ', ')}
            </p>
            <Provenance material={die.material} origin={die.origin} />
          </div>
        </div>
        {/* Side by side where there is room, one figure a row in a narrow card (a set's die on a phone). */}
        <div className="@container/figures">
          <div className="grid grid-cols-2 gap-3 @max-md/figures:grid-cols-1">
            <Figure
              label={t('dice.rolls')}
              value={formatNumber(outcomes.length, locale)}
              infoTitle={t('dice.rolls')}
              info={
                <>
                  <p>{t('explain.dieRolls')}</p>
                  <Inputs rows={[[t('dice.rolls'), String(outcomes.length)]]} />
                </>
              }
            />
            {luck && (
              <Figure
                label={t('dice.luck')}
                value={`${formatPercent(luck.percentile, locale)} · ${formatSigned(luck.averageDeviation, locale)}`}
                infoTitle={t('dice.luckTitle', { name: die.name })}
                info={<LuckExplanation luck={luck} />}
              />
            )}
          </div>
        </div>
        {outcomes.length > 0 && (
          <BarChart
            title={t('dice.frequencies', { name: die.name })}
            description={t('dice.frequenciesDescription')}
            bars={die.faces.map((face, index) => ({
              label: String(face),
              value: counts[index],
              expected: outcomes.length / die.faces.length,
            }))}
            valueName={t('session.rolled')}
            expectedName={t('session.expected')}
            formatValue={(value) => formatNumber(value, locale, 1)}
          />
        )}
        {/* The fairness history: what the test bench makes of every real-dice result of this die so far. */}
        <p className="text-sm" data-testid="die-track">
          {record?.verdict
            ? tCount('collection.tested', record.tested, {
                verdict: t(`lab.verdict.${record.verdict}`),
              })
            : t('collection.untested')}
        </p>
        <div className="relative z-20 flex flex-wrap gap-2">
          {!die.jailed && (
            <button
              type="button"
              className={secondaryButton}
              onClick={() => rollDie(die)}
              data-testid="die-roll"
            >
              {t('forge.roll')}
            </button>
          )}
          {onTest && (
            <button
              type="button"
              className={secondaryButton}
              onClick={onTest}
              data-testid="die-test"
            >
              {t('collection.test')}
            </button>
          )}
          <button
            type="button"
            className={secondaryButton}
            onClick={onEdit}
            data-testid="die-edit"
          >
            {t('dice.edit')}
          </button>
          <button
            type="button"
            className={secondaryButton}
            onClick={() => void app.saveDie({ ...die, jailed: !die.jailed })}
            data-testid="jail-toggle"
          >
            {die.jailed ? t('jail.release') : t('jail.lockUp')}
          </button>
          <button
            type="button"
            className={dangerButton}
            onClick={() => void app.deleteDie(die.id)}
            data-testid="die-delete"
          >
            {t('dice.delete')}
          </button>
        </div>
        {die.jailed && (
          <p className="text-sm text-muted-foreground">{t('jail.note')}</p>
        )}
        {app.settings.features.gameMaster && <LoadedOdds die={die} />}
      </div>
    </Card>
  );
}

/** A loaded die's true odds, for the game master only: each face's chance by its weight, and the average roll. */
function LoadedOdds({ die }: { die: NamedDieRecord }) {
  const { t, locale } = useI18n();
  const weights = loadedDice([die]).get(die.id);
  if (!weights) return null;
  const chances = faceProbabilities(weights);
  const numeric = die.faces.every(isNumericFace);
  return (
    <div className="space-y-3" data-testid="loaded-odds">
      {numeric && (
        <Figure
          label={t('dice.trueMean')}
          value={t('dice.trueMeanValue', {
            value: formatNumber(
              summarize(weightedDieDistribution(die.faces, weights)).mean,
              locale,
              2,
            ),
            fair: formatNumber(
              summarize(dieDistribution({ id: die.id, faces: die.faces })).mean,
              locale,
              2,
            ),
          })}
          infoTitle={t('dice.trueMeanTitle', { name: die.name })}
          info={<p>{t('dice.trueMeanExplain')}</p>}
          testId="loaded-mean"
        />
      )}
      <BarChart
        title={t('dice.trueOdds', { name: die.name })}
        description={t('dice.trueOddsDescription')}
        bars={die.faces.map((face, index) => ({
          label: String(face),
          value: chances[index],
          expected: 1 / die.faces.length,
        }))}
        valueName={t('dice.chance')}
        expectedName={t('dice.fairChance')}
        formatValue={(value) => formatPercent(value, locale)}
        testId="loaded-chart"
      />
    </div>
  );
}

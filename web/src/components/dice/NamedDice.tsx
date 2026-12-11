'use client';

import { useId, useMemo, useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import { faceList, isNumericFace, standardDie, type Face } from '@/engine/dice';
import { dieDistribution, summarize } from '@/engine/distribution';
import { parseFace } from '@/engine/notation';
import {
  faceProbabilities,
  isUniform,
  validWeights,
  weightedDieDistribution,
} from '@/engine/steer';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent, formatSigned } from '@/lib/format';
import { useAppState, type AppState } from '@/state/AppState';
import {
  collectionGroups,
  luckiestDie,
  mostTestedSet,
  trackRecord,
  uniqueName,
  type TrackRecord,
} from '@/state/collection';
import { dieLuck, dieOutcomes } from '@/state/evaluation';
import { loadedDice } from '@/state/gameMaster';
import { useAllRolls } from '@/state/useAllRolls';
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
  input,
  label,
  primaryButton,
  quietButton,
  secondaryButton,
} from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { newId } from '@/lib/id';

import { applyPhotoChange, Photo, PhotoField, type PhotoChange } from './Photo';

const COLOURS = [
  '#c0392b',
  '#2563eb',
  '#16a34a',
  '#9333ea',
  '#f59e0b',
  '#111827',
  '#f5f5f4',
];

/** The standard dice a set gets with one tap each. */
const SET_SIDES = [4, 6, 8, 10, 12, 20];

/** What is being edited: a die (perhaps new, perhaps in a set) or a set. */
type Editing =
  | {
      readonly kind: 'die';
      readonly die?: NamedDieRecord;
      readonly setId?: string;
    }
  | { readonly kind: 'set'; readonly set?: DiceSetRecord };

/**
 * Your dice collection: sets of real dice and single ones, with photos, what they are made of and where they came
 * from, and each die's record – its rolls, its luck and its fairness tests – from every roll that used it. The named
 * dice are the collection's dice; a set groups them.
 */
export function NamedDice({ onTest }: { onTest?: (dieId: string) => void }) {
  const { t } = useI18n();
  const app = useAppState();
  const { rolls } = useAllRolls();
  const [editing, setEditing] = useState<Editing>();
  const records = useMemo(
    () =>
      new Map(
        app.namedDice.map((die) => [
          die.id,
          trackRecord(die, rolls, app.sessions),
        ]),
      ),
    [app.namedDice, rolls, app.sessions],
  );
  const groups = collectionGroups(app.diceSets, app.namedDice);
  const card = (die: NamedDieRecord) => (
    <NamedDieCard
      key={die.id}
      die={die}
      rolls={rolls}
      record={records.get(die.id)}
      onEdit={() => setEditing({ kind: 'die', die })}
      onTest={onTest && (() => onTest(die.id))}
    />
  );
  const editor =
    editing?.kind === 'die' ? (
      <DieEditor
        die={editing.die}
        setId={editing.setId}
        onDone={() => setEditing(undefined)}
      />
    ) : editing?.kind === 'set' ? (
      <SetEditor set={editing.set} onDone={() => setEditing(undefined)} />
    ) : null;

  return (
    <div className="space-y-4" data-testid="named-dice">
      <Highlights groups={groups.sets} records={records} />
      {app.namedDice.length === 0 && app.diceSets.length === 0 && (
        <p className="text-muted-foreground">{t('dice.none')}</p>
      )}
      {groups.sets.map(({ set, dice }) => (
        <SetCard
          key={set.id}
          set={set}
          dice={dice}
          records={records}
          onEdit={() => setEditing({ kind: 'set', set })}
          onAddDie={() => setEditing({ kind: 'die', setId: set.id })}
        >
          {dice.map(card)}
        </SetCard>
      ))}
      {groups.sets.length > 0 && groups.singles.length > 0 && (
        <h3 className="pt-2 text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          {t('collection.singles')}
        </h3>
      )}
      {groups.singles.map(card)}
      {editor ?? (
        <div className="grid gap-2 sm:grid-cols-2">
          <button
            type="button"
            className={`${primaryButton} w-full`}
            onClick={() => setEditing({ kind: 'die' })}
            data-testid="die-new"
          >
            {t('dice.add')}
          </button>
          <button
            type="button"
            className={`${secondaryButton} w-full`}
            onClick={() => setEditing({ kind: 'set' })}
            data-testid="set-new"
          >
            {t('collection.addSet')}
          </button>
        </div>
      )}
    </div>
  );
}

/** "Your luckiest die" and "most tested set", once there is something to tell. */
function Highlights({
  groups,
  records,
}: {
  groups: Parameters<typeof mostTestedSet>[0];
  records: ReadonlyMap<string, TrackRecord>;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
  const luckiest = luckiestDie(app.namedDice, records);
  const tested = mostTestedSet(groups, records);
  if (!luckiest && !tested) return null;
  return (
    <Card title={t('collection.highlights')} testId="collection-highlights">
      <div className="grid gap-3 sm:grid-cols-2">
        {luckiest && (
          <div
            className="flex items-center gap-3"
            data-testid="collection-luckiest"
          >
            <Photo id={luckiest.die.id} name={luckiest.die.name} />
            <p>
              <span className="eyebrow block">{t('collection.luckiest')}</span>
              <span className="font-semibold">{luckiest.die.name}</span>{' '}
              <span className="text-sm text-muted-foreground tabular">
                {t('collection.luckiestFigure', {
                  luck: formatPercent(luckiest.record.luck!, locale),
                  rolls: formatNumber(luckiest.record.rolls, locale),
                })}
              </span>
            </p>
          </div>
        )}
        {tested && (
          <div
            className="flex items-center gap-3"
            data-testid="collection-most-tested"
          >
            <Photo id={tested.set.id} name={tested.set.name} />
            <p>
              <span className="eyebrow block">
                {t('collection.mostTested')}
              </span>
              <span className="font-semibold">{tested.set.name}</span>{' '}
              <span className="text-sm text-muted-foreground tabular">
                {t('collection.testedFigure', {
                  count: formatNumber(tested.tested, locale),
                })}
              </span>
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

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

function SetCard({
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
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <span
              className="inline-block h-4 w-4 shrink-0 rounded-full border border-control-border"
              style={{ background: set.colour }}
              aria-hidden="true"
            />
            {set.name}
          </h3>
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
          {SET_SIDES.map((sides) => (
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

function NamedDieCard({
  die,
  rolls,
  record,
  onEdit,
  onTest,
}: {
  die: NamedDieRecord;
  rolls: readonly RollRecord[];
  record: TrackRecord | undefined;
  onEdit: () => void;
  onTest?: () => void;
}) {
  const { t, locale } = useI18n();
  const app = useAppState();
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
            <span className="rounded bg-danger px-2 py-0.5 text-xs text-white">
              {t('jail.jailed')}
            </span>
          )}
        </span>
      }
      headingLevel={3}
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
            <p className="font-mono text-sm break-all text-muted-foreground">
              {faceList(die.faces)}
            </p>
            <Provenance material={die.material} origin={die.origin} />
          </div>
        </div>
        {/* Side by side where there is room, one figure a row in a narrow card (a set's die on a phone). */}
        <div className="@container/figures">
          <div className="grid grid-cols-2 gap-3 @max-xs/figures:grid-cols-1">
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
            ? t('collection.tested', {
                count: formatNumber(record.tested, locale),
                verdict: t(`lab.verdict.${record.verdict}`),
              })
            : t('collection.untested')}
        </p>
        <div className="relative z-20 flex flex-wrap gap-2">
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

/** The materials offered as you type; anything else can be typed. */
const MATERIALS = [
  'resin',
  'acrylic',
  'metal',
  'wood',
  'glass',
  'stone',
  'bone',
] as const;

/** Material and origin: free text, with materials suggested. */
function DescriptionFields({
  material,
  origin,
  onMaterial,
  onOrigin,
  testIdPrefix,
}: {
  material: string;
  origin: string;
  onMaterial: (value: string) => void;
  onOrigin: (value: string) => void;
  testIdPrefix: string;
}) {
  const { t } = useI18n();
  const materialId = useId();
  const originId = useId();
  const listId = useId();
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label htmlFor={materialId} className={label}>
          {t('collection.material')}
        </label>
        <input
          id={materialId}
          className={`${input} mt-1`}
          value={material}
          onChange={(event) => onMaterial(event.target.value)}
          list={listId}
          maxLength={40}
          data-testid={`${testIdPrefix}-material`}
        />
        <datalist id={listId}>
          {MATERIALS.map((option) => (
            <option key={option} value={t(`collection.materials.${option}`)} />
          ))}
        </datalist>
      </div>
      <div>
        <label htmlFor={originId} className={label}>
          {t('collection.origin')}
        </label>
        <input
          id={originId}
          className={`${input} mt-1`}
          value={origin}
          onChange={(event) => onOrigin(event.target.value)}
          placeholder={t('collection.originPlaceholder')}
          maxLength={80}
          data-testid={`${testIdPrefix}-origin`}
        />
      </div>
    </div>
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

/** The record's optional descriptions: set when filled in, left out when empty. */
function described(material: string, origin: string) {
  return {
    ...(material.trim() ? { material: material.trim() } : {}),
    ...(origin.trim() ? { origin: origin.trim() } : {}),
  };
}

function ColourField({
  colour,
  onChange,
  name,
}: {
  colour: string;
  onChange: (colour: string) => void;
  name: string;
}) {
  const { t } = useI18n();
  return (
    <fieldset>
      <legend className={label}>{t('dice.colour')}</legend>
      <div className="mt-1 flex flex-wrap gap-2">
        {COLOURS.map((option) => (
          <label
            key={option}
            className="cursor-pointer rounded-full p-0.5 has-[:checked]:ring-2 has-[:checked]:ring-accent has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent"
          >
            <input
              type="radio"
              name={name}
              className="sr-only"
              checked={colour === option}
              onChange={() => onChange(option)}
              aria-label={option}
            />
            <span
              className="block h-9 w-9 rounded-full border border-control-border"
              style={{ background: option }}
            />
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function SetEditor({
  set,
  onDone,
}: {
  set: DiceSetRecord | undefined;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const nameId = useId();
  const [name, setName] = useState(set?.name ?? '');
  const [colour, setColour] = useState(
    set?.colour ?? COLOURS[app.diceSets.length % COLOURS.length],
  );
  const [material, setMaterial] = useState(set?.material ?? '');
  const [origin, setOrigin] = useState(set?.origin ?? '');
  const [photo, setPhoto] = useState<PhotoChange>({ kind: 'keep' });
  // A set's name starts its dice's names ("Ruby d20"), which cannot hold braces.
  const nameProblem = /[{}]/.test(name) ? t('dice.nameBraces') : '';
  const valid = name.trim() !== '' && !nameProblem;

  return (
    <Card
      title={
        set
          ? t('collection.editSetTitle', { name: set.name })
          : t('collection.addSetTitle')
      }
      headingLevel={3}
      testId="set-editor"
    >
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          const id = set?.id ?? `set:${newId()}`;
          void app
            .saveSet({
              id,
              name: name.trim(),
              colour,
              createdAt: set?.createdAt ?? Date.now(),
              ...described(material, origin),
            })
            .then(() => applyPhotoChange(app, id, photo));
          onDone();
        }}
      >
        <div>
          <label htmlFor={nameId} className={label}>
            {t('dice.name')}
          </label>
          <input
            id={nameId}
            className={`${input} mt-1`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={24}
            placeholder={t('collection.setPlaceholder')}
            data-testid="set-name"
          />
          {nameProblem && <p className="text-sm text-danger">{nameProblem}</p>}
        </div>
        <ColourField colour={colour} onChange={setColour} name="set-colour" />
        <DescriptionFields
          material={material}
          origin={origin}
          onMaterial={setMaterial}
          onOrigin={setOrigin}
          testIdPrefix="set"
        />
        <PhotoField
          ownerId={set?.id}
          name={name.trim()}
          change={photo}
          onChange={setPhoto}
        />
        <div className="flex gap-2">
          <button
            type="submit"
            className={primaryButton}
            disabled={!valid}
            data-testid="set-save"
          >
            {t('dice.save')}
          </button>
          <button type="button" className={secondaryButton} onClick={onDone}>
            {t('common.cancel')}
          </button>
        </div>
      </form>
    </Card>
  );
}

function DieEditor({
  die,
  setId: initialSet,
  onDone,
}: {
  die: NamedDieRecord | undefined;
  setId?: string;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const nameId = useId();
  const facesId = useId();
  const setFieldId = useId();
  const inSet = app.diceSets.find(
    (candidate) => candidate.id === (die?.setId ?? initialSet),
  );
  const [name, setName] = useState(die?.name ?? '');
  const [colour, setColour] = useState(
    die?.colour ??
      inSet?.colour ??
      COLOURS[app.namedDice.length % COLOURS.length],
  );
  const [faces, setFaces] = useState(
    die ? die.faces.join(', ') : standardDie(20).faces.join(', '),
  );
  const [material, setMaterial] = useState(
    die?.material ?? inSet?.material ?? '',
  );
  const [origin, setOrigin] = useState(die?.origin ?? inSet?.origin ?? '');
  const [setId, setSetId] = useState(inSet?.id ?? '');
  const [photo, setPhoto] = useState<PhotoChange>({ kind: 'keep' });
  const loading = app.settings.features.gameMaster;
  const weightsId = useId();
  const [weightsText, setWeightsText] = useState(
    die?.weights?.join(', ') ?? '',
  );
  let parsedFaces: Face[] | undefined;
  try {
    parsedFaces = faces.split(',').map((face) => parseFace(face));
  } catch {
    parsedFaces = undefined;
  }
  const duplicate = app.namedDice.some(
    (other) =>
      other.id !== die?.id &&
      other.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const nameProblem = /[{}]/.test(name)
    ? t('dice.nameBraces')
    : duplicate
      ? t('dice.nameTaken')
      : '';
  const weights = parseWeights(weightsText, parsedFaces?.length ?? 0);
  // The weights field shows with the game master extra only; without it a die keeps the weights it has, if they still fit.
  const weightsProblem = loading && weights === null;
  const valid =
    name.trim() !== '' &&
    !nameProblem &&
    parsedFaces !== undefined &&
    parsedFaces.length >= 2 &&
    !weightsProblem;

  return (
    <Card
      title={die ? t('dice.editTitle', { name: die.name }) : t('dice.addTitle')}
      headingLevel={3}
      testId="die-editor"
    >
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid || !parsedFaces) return;
          const id = die?.id ?? `named:${newId()}`;
          void app
            .saveDie({
              id,
              name: name.trim(),
              colour,
              faces: parsedFaces,
              createdAt: die?.createdAt ?? Date.now(),
              jailed: die?.jailed ?? false,
              ...described(material, origin),
              ...(setId ? { setId } : {}),
              ...(weights ? { weights } : {}),
            })
            .then(() => applyPhotoChange(app, id, photo));
          onDone();
        }}
      >
        <div>
          <label htmlFor={nameId} className={label}>
            {t('dice.name')}
          </label>
          <input
            id={nameId}
            className={`${input} mt-1`}
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={30}
            data-testid="die-name"
          />
          {nameProblem && <p className="text-sm text-danger">{nameProblem}</p>}
        </div>
        <ColourField colour={colour} onChange={setColour} name="die-colour" />
        <div>
          <label htmlFor={facesId} className={label}>
            {t('dice.faces')}
          </label>
          <div className="mt-1 flex flex-wrap gap-2">
            {[4, 6, 8, 10, 12, 20].map((sides) => (
              <button
                key={sides}
                type="button"
                className={quietButton}
                onClick={() => setFaces(standardDie(sides).faces.join(', '))}
              >
                d{sides}
              </button>
            ))}
          </div>
          <input
            id={facesId}
            className={`${input} mt-1 font-mono`}
            value={faces}
            onChange={(event) => setFaces(event.target.value)}
            data-testid="die-faces"
          />
          {!parsedFaces && (
            <p className="text-sm text-danger">{t('builder.customProblem')}</p>
          )}
        </div>
        {app.diceSets.length > 0 && (
          <div>
            <label htmlFor={setFieldId} className={label}>
              {t('collection.set')}
            </label>
            <select
              id={setFieldId}
              className={`${input} mt-1`}
              value={setId}
              onChange={(event) => setSetId(event.target.value)}
              data-testid="die-set"
            >
              <option value="">{t('collection.noSet')}</option>
              {app.diceSets.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <DescriptionFields
          material={material}
          origin={origin}
          onMaterial={setMaterial}
          onOrigin={setOrigin}
          testIdPrefix="die"
        />
        <PhotoField
          ownerId={die?.id}
          name={name.trim()}
          change={photo}
          onChange={setPhoto}
        />
        {loading && (
          <div>
            <label htmlFor={weightsId} className={label}>
              {t('dice.weights')}
            </label>
            <input
              id={weightsId}
              className={`${input} mt-1 font-mono`}
              value={weightsText}
              onChange={(event) => setWeightsText(event.target.value)}
              aria-describedby={`${weightsId}-help`}
              inputMode="numeric"
              data-testid="die-weights"
            />
            <p
              id={`${weightsId}-help`}
              className="mt-1 text-sm text-muted-foreground"
            >
              {t('dice.weightsHelp')}
            </p>
            {weightsProblem && (
              <p className="text-sm text-danger">{t('dice.weightsProblem')}</p>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <button
            type="submit"
            className={primaryButton}
            disabled={!valid}
            data-testid="die-save"
          >
            {t('dice.save')}
          </button>
          <button type="button" className={secondaryButton} onClick={onDone}>
            {t('common.cancel')}
          </button>
        </div>
        <div className="text-sm text-muted-foreground">
          <Formula>
            {t('dice.notationHint', { name: name.trim() || 'Red d20' })}
          </Formula>
        </div>
      </form>
    </Card>
  );
}

/**
 * Weights typed as a comma list: undefined for none (a fair die, also when all are equal), null for a list that does
 * not fit the faces.
 */
function parseWeights(
  text: string,
  faces: number,
): readonly number[] | undefined | null {
  if (text.trim() === '') return undefined;
  const weights = text
    .split(',')
    .map((part) => (part.trim() === '' ? NaN : Number(part)));
  if (!validWeights(weights, faces)) return null;
  return isUniform(weights) ? undefined : weights;
}

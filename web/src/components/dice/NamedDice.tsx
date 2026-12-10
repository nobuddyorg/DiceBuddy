'use client';

import { useId, useState } from 'react';

import { BarChart } from '@/components/charts/BarChart';
import { faceList, standardDie, type Face } from '@/engine/dice';
import { parseFace } from '@/engine/notation';
import { useI18n } from '@/i18n/useI18n';
import { formatNumber, formatPercent, formatSigned } from '@/lib/format';
import { useAppState } from '@/state/AppState';
import { dieLuck, dieOutcomes } from '@/state/evaluation';
import { useAllRolls } from '@/state/useAllRolls';
import type { NamedDieRecord, RollRecord } from '@/storage/schema';

import { LuckExplanation } from '../session/LuckMeter';
import { Card } from '../ui/Card';
import {
  dangerButton,
  input,
  label,
  primaryButton,
  quietButton,
  secondaryButton,
} from '../ui/classes';
import { Figure, Formula, Inputs } from '../ui/Info';
import { newId } from '@/lib/id';

const COLOURS = [
  '#c0392b',
  '#2563eb',
  '#16a34a',
  '#9333ea',
  '#f59e0b',
  '#111827',
  '#f5f5f4',
];

/** Your real dice, with names, colours and faces; their statistics come from every roll that used them. */
export function NamedDice() {
  const { t } = useI18n();
  const app = useAppState();
  const { rolls } = useAllRolls();
  const [editing, setEditing] = useState<NamedDieRecord | 'new'>();
  return (
    <div className="space-y-4" data-testid="named-dice">
      {app.namedDice.length === 0 && (
        <p className="text-muted-foreground">{t('dice.none')}</p>
      )}
      {app.namedDice.map((die) => (
        <NamedDieCard
          key={die.id}
          die={die}
          rolls={rolls}
          onEdit={() => setEditing(die)}
        />
      ))}
      {editing ? (
        <DieEditor
          die={editing === 'new' ? undefined : editing}
          onDone={() => setEditing(undefined)}
        />
      ) : (
        <button
          type="button"
          className={`${primaryButton} w-full`}
          onClick={() => setEditing('new')}
          data-testid="die-new"
        >
          {t('dice.add')}
        </button>
      )}
    </div>
  );
}

function NamedDieCard({
  die,
  rolls,
  onEdit,
}: {
  die: NamedDieRecord;
  rolls: readonly RollRecord[];
  onEdit: () => void;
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
        <p className="font-mono text-sm text-muted-foreground">
          {faceList(die.faces)}
        </p>
        <div className="grid grid-cols-2 gap-3">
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
        <div className="relative z-20 flex flex-wrap gap-2">
          <button type="button" className={secondaryButton} onClick={onEdit}>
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
      </div>
    </Card>
  );
}

function DieEditor({
  die,
  onDone,
}: {
  die: NamedDieRecord | undefined;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const nameId = useId();
  const facesId = useId();
  const [name, setName] = useState(die?.name ?? '');
  const [colour, setColour] = useState(
    die?.colour ?? COLOURS[app.namedDice.length % COLOURS.length],
  );
  const [faces, setFaces] = useState(
    die ? die.faces.join(', ') : standardDie(20).faces.join(', '),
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
  const valid =
    name.trim() !== '' &&
    !nameProblem &&
    parsedFaces !== undefined &&
    parsedFaces.length >= 2;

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
          void app.saveDie({
            id: die?.id ?? `named:${newId()}`,
            name: name.trim(),
            colour,
            faces: parsedFaces,
            createdAt: die?.createdAt ?? Date.now(),
            jailed: die?.jailed ?? false,
          });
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
                  name="die-colour"
                  className="sr-only"
                  checked={colour === option}
                  onChange={() => setColour(option)}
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

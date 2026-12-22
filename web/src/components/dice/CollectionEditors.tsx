'use client';

import { useId, useState } from 'react';

import { standardDie, STANDARD_SIDES, type Face } from '@/engine/dice';
import {
  faceFields,
  withField,
  withOneLess,
  withOneMore,
} from '@/engine/forge';
import { parseFace } from '@/engine/notation';
import { isUniform, validWeights } from '@/engine/steer';
import { useI18n } from '@/i18n/useI18n';
import { newId } from '@/lib/id';
import { useAppState } from '@/state/AppState';
import type { DiceSetRecord, NamedDieRecord } from '@/storage/schema';

import { Card } from '../ui/Card';
import {
  input,
  label,
  primaryButton,
  quietButton,
  secondaryButton,
} from '../ui/classes';
import { Formula } from '../ui/Info';

import { FaceFigures, FaceTiles } from './FaceGlance';
import { applyPhotoChange, PhotoField, type PhotoChange } from './Photo';

/** The swatches a die or a set can take; a new one takes the next in turn. */
const COLOURS = [
  '#c0392b',
  '#2563eb',
  '#16a34a',
  '#9333ea',
  '#f59e0b',
  '#111827',
  '#f5f5f4',
];

/** The colour a new die or set takes when there are `count` already. */
export function nextColour(count: number): string {
  return COLOURS[count % COLOURS.length];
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

/** The record's optional descriptions: set when filled in, left out when empty. */
function described(material: string, origin: string) {
  return {
    ...(material.trim() ? { material: material.trim() } : {}),
    ...(origin.trim() ? { origin: origin.trim() } : {}),
  };
}

/** The colour a die or set is shown in, one of a few swatches. */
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

/** A set's form: new, or one to change. */
export function SetEditor({
  set,
  onDone,
}: {
  set: DiceSetRecord | undefined;
  onDone: () => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const [name, setName] = useState(set?.name ?? '');
  const [colour, setColour] = useState(
    set?.colour ?? nextColour(app.diceSets.length),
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
        <NameField
          value={name}
          onChange={setName}
          maxLength={24}
          placeholder={t('collection.setPlaceholder')}
          problem={nameProblem}
          testId="set-name"
        />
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
        <FormActions valid={valid} onCancel={onDone} saveTestId="set-save" />
      </form>
    </Card>
  );
}

/** What a new die starts from: a ready-made one of the forge. */
export interface DieTemplate {
  readonly name: string;
  readonly faces: readonly Face[];
}

/** A die's form: new, perhaps from a template, or one to change; in a set when it is opened from one. */
export function DieEditor({
  die,
  setId: initialSet,
  template,
  onDone,
}: {
  die: NamedDieRecord | undefined;
  setId?: string;
  template?: DieTemplate;
  /** With the die when it was saved, without one when the form was cancelled. */
  onDone: (saved?: NamedDieRecord) => void;
}) {
  const { t } = useI18n();
  const app = useAppState();
  const inSet = app.diceSets.find(
    (candidate) => candidate.id === (die?.setId ?? initialSet),
  );
  const [name, setName] = useState(die?.name ?? template?.name ?? '');
  const [colour, setColour] = useState(
    die?.colour ?? inSet?.colour ?? nextColour(app.namedDice.length),
  );
  const [faces, setFaces] = useState(
    (die?.faces ?? template?.faces ?? standardDie(20).faces).join(', '),
  );
  const [material, setMaterial] = useState(
    die?.material ?? inSet?.material ?? '',
  );
  const [origin, setOrigin] = useState(die?.origin ?? inSet?.origin ?? '');
  const [setId, setSetId] = useState(inSet?.id ?? '');
  const [photo, setPhoto] = useState<PhotoChange>({ kind: 'keep' });
  const loading = app.settings.features.gameMaster;
  const [weightsText, setWeightsText] = useState(
    die?.weights?.join(', ') ?? '',
  );
  const parsedFaces = parseFaceList(faces);
  const nameTaken = app.namedDice.some(
    (other) =>
      other.id !== die?.id &&
      other.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const nameProblem = /[{}]/.test(name)
    ? t('dice.nameBraces')
    : nameTaken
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
          const saved: NamedDieRecord = {
            id,
            name: name.trim(),
            colour,
            faces: parsedFaces,
            createdAt: die?.createdAt ?? Date.now(),
            jailed: die?.jailed ?? false,
            ...described(material, origin),
            ...(setId ? { setId } : {}),
            ...(weights ? { weights } : {}),
          };
          void app.saveDie(saved).then(() => applyPhotoChange(app, id, photo));
          onDone(saved);
        }}
      >
        <NameField
          value={name}
          onChange={setName}
          maxLength={30}
          problem={nameProblem}
          testId="die-name"
        />
        <ColourField colour={colour} onChange={setColour} name="die-colour" />
        <FacesField
          text={faces}
          onChange={setFaces}
          understood={parsedFaces !== undefined}
        />
        {parsedFaces && parsedFaces.length >= 2 && (
          <div className="space-y-3 rounded-lg border border-border p-3">
            <FaceTiles faces={parsedFaces} />
            {/* A loaded die's average is another one: its card shows the true odds. */}
            {!weights && (
              <FaceFigures
                name={name.trim() || t('dice.notationExample')}
                faces={parsedFaces}
              />
            )}
          </div>
        )}
        {app.diceSets.length > 0 && (
          <SetField sets={app.diceSets} setId={setId} onChange={setSetId} />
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
          <WeightsField
            text={weightsText}
            onChange={setWeightsText}
            problem={weightsProblem}
          />
        )}
        <FormActions
          valid={valid}
          onCancel={() => onDone()}
          saveTestId="die-save"
        />
        <div className="text-sm text-muted-foreground">
          <Formula>
            {t('dice.notationHint', {
              name: name.trim() || t('dice.notationExample'),
            })}
          </Formula>
        </div>
      </form>
    </Card>
  );
}

/** A die's or a set's name, with what is wrong with it under the field. */
function NameField({
  value,
  onChange,
  maxLength,
  placeholder,
  problem,
  testId,
}: {
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
  problem: string;
  testId: string;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={label}>
        {t('dice.name')}
      </label>
      <input
        id={id}
        className={`${input} mt-1`}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        placeholder={placeholder}
        data-testid={testId}
      />
      {problem && <p className="text-sm text-danger">{problem}</p>}
    </div>
  );
}

/** More faces than this are edited as the list only: a field each would be a wall of them. */
const MAX_FACE_FIELDS = 24;

/** The faces: a standard die's one tap away, a field for each with one more or one less, and all as a comma list. */
function FacesField({
  text,
  onChange,
  understood,
}: {
  text: string;
  onChange: (text: string) => void;
  understood: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  const fields = faceFields(text);
  return (
    <div>
      <p className={label}>{t('dice.faces')}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {STANDARD_SIDES.map((sides) => (
          <button
            key={sides}
            type="button"
            className={quietButton}
            onClick={() => onChange(standardDie(sides).faces.join(', '))}
          >
            d{sides}
          </button>
        ))}
      </div>
      {fields.length <= MAX_FACE_FIELDS && (
        <>
          <div
            className="mt-1 grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2"
            role="group"
            aria-label={t('dice.faces')}
          >
            {fields.map((field, index) => (
              <input
                key={index}
                className={`${input} text-center font-semibold`}
                value={field}
                onChange={(event) =>
                  onChange(withField(text, index, event.target.value))
                }
                aria-label={t('forge.face', { number: index + 1 })}
                autoCapitalize="off"
                data-testid={`die-face-${index + 1}`}
              />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => onChange(withOneMore(text))}
              disabled={fields.length >= MAX_FACE_FIELDS}
              data-testid="die-face-more"
            >
              {t('forge.moreFaces')}
            </button>
            <button
              type="button"
              className={secondaryButton}
              onClick={() => onChange(withOneLess(text))}
              disabled={fields.length <= 2}
              data-testid="die-face-less"
            >
              {t('forge.fewerFaces')}
            </button>
          </div>
        </>
      )}
      <label htmlFor={id} className="mt-3 block text-sm text-muted-foreground">
        {t('forge.asList')}
      </label>
      <input
        id={id}
        className={`${input} mt-1 font-mono`}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        data-testid="die-faces"
      />
      {!understood && (
        <p className="text-sm text-danger">{t('builder.customProblem')}</p>
      )}
    </div>
  );
}

/** Which set a die belongs to, if any. */
function SetField({
  sets,
  setId,
  onChange,
}: {
  sets: readonly DiceSetRecord[];
  setId: string;
  onChange: (setId: string) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={label}>
        {t('collection.set')}
      </label>
      <select
        id={id}
        className={`${input} mt-1`}
        value={setId}
        onChange={(event) => onChange(event.target.value)}
        data-testid="die-set"
      >
        <option value="">{t('collection.noSet')}</option>
        {sets.map((option) => (
          <option key={option.id} value={option.id}>
            {option.name}
          </option>
        ))}
      </select>
    </div>
  );
}

/** A loaded die's weights, for the game master: one per face, as a comma list. */
function WeightsField({
  text,
  onChange,
  problem,
}: {
  text: string;
  onChange: (text: string) => void;
  problem: boolean;
}) {
  const { t } = useI18n();
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={label}>
        {t('dice.weights')}
      </label>
      <input
        id={id}
        className={`${input} mt-1 font-mono`}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        aria-describedby={`${id}-help`}
        inputMode="numeric"
        data-testid="die-weights"
      />
      <p id={`${id}-help`} className="mt-1 text-sm text-muted-foreground">
        {t('dice.weightsHelp')}
      </p>
      {problem && (
        <p className="text-sm text-danger">{t('dice.weightsProblem')}</p>
      )}
    </div>
  );
}

/** Save, which waits for a valid form, and Cancel. */
function FormActions({
  valid,
  onCancel,
  saveTestId,
}: {
  valid: boolean;
  onCancel: () => void;
  saveTestId: string;
}) {
  const { t } = useI18n();
  return (
    <div className="flex gap-2">
      <button
        type="submit"
        className={primaryButton}
        disabled={!valid}
        data-testid={saveTestId}
      >
        {t('dice.save')}
      </button>
      <button type="button" className={secondaryButton} onClick={onCancel}>
        {t('common.cancel')}
      </button>
    </div>
  );
}

/** Faces typed as a comma list ("1, 2, ☠"); undefined while one of them is not a face. */
function parseFaceList(text: string): Face[] | undefined {
  try {
    return text.split(',').map((face) => parseFace(face));
  } catch {
    return undefined;
  }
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

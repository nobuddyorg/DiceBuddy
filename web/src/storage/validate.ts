import {
  diceCount,
  expandPool,
  hasNegativeDice,
  isNumericPool,
  MAX_DICE,
  MAX_FACE_VALUE,
  MAX_MODIFIER,
  MAX_SIDES,
  MAX_SPAN,
  poolSpan,
  type Die,
  type Face,
  type Pool,
} from '@/engine/dice';
import { validWeights } from '@/engine/steer';

/**
 * Checks an export's records one by one before any of them is stored. An import replaces or adds to what the device
 * holds, and the app reads its records back as the types in schema.ts: a hand-edited or broken file whose rolls lack a
 * pool, or whose die spans a million totals, would otherwise be stored and stop every page that reads it from loading.
 * Only what the app relies on is checked; fields it adds later are optional and read with defaults.
 */

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isText = (value: unknown): value is string => typeof value === 'string';

/** A finite number (Number.isFinite is false for anything but a number). */
const isTime = (value: unknown): value is number => Number.isFinite(value);

/** Absent, or text: an optional reference such as a player's or a set's id. */
const optionalText = (value: unknown) => value === undefined || isText(value);

/** Every one of the record's `fields` is text. */
const textFields = (record: Fields, fields: readonly string[]) =>
  fields.every((field) => isText(record[field]));

const isWhole = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) &&
  (value as number) >= min &&
  (value as number) <= max;

/** A face as the notation reads one: a whole number within MAX_FACE_VALUE, or a label. */
export function isFace(value: unknown): value is Face {
  return isText(value) || isWhole(value, -MAX_FACE_VALUE, MAX_FACE_VALUE);
}

/** One to MAX_SIDES faces (a d1000 has a thousand), each a face. */
function isFaceList(value: unknown): value is Face[] {
  return (
    Array.isArray(value) &&
    isWhole(value.length, 1, MAX_SIDES) &&
    value.every(isFace)
  );
}

function isDie(value: unknown): value is Die {
  return (
    isObject(value) &&
    isText(value.id) &&
    optionalText(value.name) &&
    isFaceList(value.faces)
  );
}

/** A pool the engine can work out: dice of the right shape, as many and as wide as the notation allows. */
export function isPool(value: unknown): value is Pool {
  if (!isObject(value) || !Array.isArray(value.entries)) return false;
  const entries: unknown[] = value.entries;
  if (
    !entries.every(
      (entry) =>
        isObject(entry) &&
        isDie(entry.die) &&
        isWhole(entry.count, 1, MAX_DICE) &&
        (entry.negative === undefined || entry.negative === true),
    )
  )
    return false;
  const pool = value as unknown as Pool;
  return (
    (value.modifier === undefined ||
      isWhole(value.modifier, -MAX_MODIFIER, MAX_MODIFIER)) &&
    // Only numeric dice are taken away (1d20-1d4): symbols have no total.
    (!hasNegativeDice(pool) || isNumericPool(pool)) &&
    diceCount(pool) <= MAX_DICE &&
    poolSpan(pool) <= MAX_SPAN
  );
}

/** A roll: its pool, and one outcome per die of it, each naming a face that die has. */
export function isRoll(value: unknown): boolean {
  if (
    !isObject(value) ||
    !textFields(value, ['id', 'sessionId', 'source']) ||
    !optionalText(value.playerId) ||
    !isTime(value.time) ||
    typeof value.hidden !== 'boolean' ||
    !isPool(value.pool) ||
    !Array.isArray(value.dice)
  )
    return false;
  const dice = expandPool(value.pool);
  const outcomes: unknown[] = value.dice;
  return (
    outcomes.length === dice.length &&
    outcomes.every(
      (outcome, index) =>
        isObject(outcome) &&
        isWhole(outcome.faceIndex, 0, dice[index].faces.length - 1) &&
        isFace(outcome.face),
    )
  );
}

export function isSession(value: unknown): boolean {
  return (
    isObject(value) &&
    textFields(value, ['id', 'name']) &&
    isTime(value.createdAt) &&
    (value.kind === 'play' || value.kind === 'bench') &&
    typeof value.passAndPlay === 'boolean' &&
    optionalText(value.benchDieId) &&
    optionalText(value.activePlayerId)
  );
}

export function isPlayer(value: unknown): boolean {
  return (
    isObject(value) &&
    textFields(value, ['id', 'sessionId', 'name', 'colour']) &&
    isTime(value.order)
  );
}

export function isSavedPool(value: unknown): boolean {
  return (
    isObject(value) &&
    textFields(value, ['id', 'name', 'notation']) &&
    isTime(value.createdAt)
  );
}

/** A named die: its faces as a custom die's, and weights, if any, one per face. */
export function isNamedDie(value: unknown): boolean {
  return (
    isObject(value) &&
    textFields(value, ['id', 'name', 'colour']) &&
    isTime(value.createdAt) &&
    typeof value.jailed === 'boolean' &&
    isFaceList(value.faces) &&
    optionalText(value.setId) &&
    (value.weights === undefined ||
      (Array.isArray(value.weights) &&
        validWeights(value.weights, value.faces.length)))
  );
}

export function isDiceSet(value: unknown): boolean {
  return (
    isObject(value) &&
    textFields(value, ['id', 'name', 'colour']) &&
    isTime(value.createdAt)
  );
}

/** Each list of an export with the check its records must pass. */
const CHECKS: Readonly<Record<string, (value: unknown) => boolean>> = {
  pools: isSavedPool,
  sessions: isSession,
  rolls: isRoll,
  dice: isNamedDie,
  players: isPlayer,
  sets: isDiceSet,
};

/** Whether every record of the export's lists has the shape the app reads (the lists themselves are checked before). */
export function recordsValid(data: Readonly<Record<string, unknown>>): boolean {
  return Object.entries(CHECKS).every(([list, check]) =>
    (data[list] as unknown[]).every(check),
  );
}

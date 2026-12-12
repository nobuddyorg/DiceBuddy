import { isSoundPackId } from '@/feedback/packs';
import { normalizeRate, normalizeVoice } from '@/feedback/speech';
import { normalizeAppearance } from '@/appearance/appearance';
import { normalizeQuiz } from '@/state/quiz';

import {
  DEFAULT_FEATURES,
  DEFAULT_SETTINGS,
  DICE_SKINS,
  DICE_TABLES,
  FEATURES,
  MAX_SHEET_POOLS,
  type DiceSetRecord,
  type Feature,
  type Features,
  type GameMasterSetup,
  type NamedDieRecord,
  type PoolSteering,
  type PlayerRecord,
  type RollRecord,
  type SavedPoolRecord,
  type SessionRecord,
  type Settings,
} from './schema';

/** What the stores hold, as far as it tells which extras someone already uses. */
export interface DataInUse {
  readonly pools: readonly SavedPoolRecord[];
  readonly dice: readonly NamedDieRecord[];
  readonly sets: readonly DiceSetRecord[];
  readonly players: readonly PlayerRecord[];
  readonly sessions: readonly SessionRecord[];
  readonly rolls: readonly RollRecord[];
}

/**
 * The extras the data shows in use: favourites saved, named dice, sets or a test bench, players, hidden or real-dice rolls.
 * Settings stored before the switches existed get these switched on, so nothing someone made disappears from view.
 */
export function featuresInUse(data: DataInUse): Partial<Features> {
  const bench = new Set(
    data.sessions
      .filter((session) => session.kind === 'bench')
      .map((session) => session.id),
  );
  const played = data.rolls.filter(
    (roll) => !bench.has(roll.sessionId) && roll.source !== 'shared',
  );
  const inUse: Partial<Record<Feature, boolean>> = {
    favourites: data.pools.length > 0,
    diceWorkshop:
      data.dice.length > 0 || data.sets.length > 0 || bench.size > 0,
    players: data.players.length > 0,
    hiddenRolls: played.some((roll) => roll.hidden),
    manualEntry: played.some((roll) => roll.source === 'manual'),
  };
  return Object.fromEntries(Object.entries(inUse).filter(([, on]) => on));
}

/**
 * Stored settings completed with the defaults, key by key, the features and the look included; features this version
 * does not know are dropped, and a palette or accent it does not know falls back to the default.
 */
export function withDefaults(
  stored: Partial<Settings> | undefined,
  inUse: Partial<Features> = {},
): Settings {
  const storedFeatures: Partial<Record<string, unknown>> =
    typeof stored?.features === 'object' && stored.features !== null
      ? stored.features
      : {};
  const features = Object.fromEntries(
    FEATURES.map((feature) => {
      const value = storedFeatures[feature];
      return [
        feature,
        typeof value === 'boolean'
          ? value
          : (inUse[feature] ?? DEFAULT_FEATURES[feature]),
      ];
    }),
  ) as Features;
  const settings = {
    ...DEFAULT_SETTINGS,
    ...stored,
    features,
    appearance: normalizeAppearance(stored?.appearance),
    // Added after the first release: answers this version cannot read are dropped, and none is an empty start.
    quiz: normalizeQuiz(stored?.quiz),
  };
  return {
    ...settings,
    // Added after the first release, so checked: a pack this version does not know, or a volume out of range, falls back.
    soundPack: isSoundPackId(settings.soundPack)
      ? settings.soundPack
      : DEFAULT_SETTINGS.soundPack,
    soundVolume:
      // Stryker disable next-line ConditionalExpression: Number.isFinite is false for anything but a number; typeof only narrows the type.
      typeof settings.soundVolume === 'number' &&
      Number.isFinite(settings.soundVolume)
        ? Math.min(1, Math.max(0, settings.soundVolume))
        : DEFAULT_SETTINGS.soundVolume,
    resultCues:
      typeof settings.resultCues === 'boolean'
        ? settings.resultCues
        : DEFAULT_SETTINGS.resultCues,
    // Added for reading aloud: a switch that is no switch is off, a speed out of reach is kept in it.
    readAloud: settings.readAloud === true,
    readAloudDice: settings.readAloudDice === true,
    readAloudVoice: normalizeVoice(settings.readAloudVoice),
    readAloudRate: normalizeRate(settings.readAloudRate),
    // A choice this version does not know (written by a newer one, or hand-edited) falls back to the default.
    dice3d:
      typeof settings.dice3d === 'boolean'
        ? settings.dice3d
        : DEFAULT_SETTINGS.dice3d,
    diceUntilTap: settings.diceUntilTap === true,
    tableDice3d: settings.tableDice3d === true,
    skinTable: settings.skinTable !== false,
    diceSkin: oneOf(DICE_SKINS, settings.diceSkin, DEFAULT_SETTINGS.diceSkin),
    diceTable: oneOf(
      DICE_TABLES,
      settings.diceTable,
      DEFAULT_SETTINGS.diceTable,
    ),
    smartDiceLinks: stringRecord(settings.smartDiceLinks),
    gameMaster: normalizeGameMaster(settings.gameMaster),
    // Added later: anything but a list keeps the default; entries that are no text are dropped, the list capped.
    sheetPools: Array.isArray(settings.sheetPools)
      ? settings.sheetPools
          .filter(
            (notation): notation is string => typeof notation === 'string',
          )
          .slice(0, MAX_SHEET_POOLS)
      : DEFAULT_SETTINGS.sheetPools,
    trayTilt:
      typeof settings.trayTilt === 'boolean'
        ? settings.trayTilt
        : DEFAULT_SETTINGS.trayTilt,
    // Read as notation on every page: anything but text (a hand-edited import) would stop them all.
    lastPool:
      typeof settings.lastPool === 'string'
        ? settings.lastPool
        : DEFAULT_SETTINGS.lastPool,
  };
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Face indices: whole numbers from 0. */
function isIndexList(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.every((index) => Number.isInteger(index) && index >= 0)
  );
}

const optionalInteger = (value: unknown) =>
  Number.isInteger(value) ? { value: value as number } : undefined;

/** One pool's steering, with whatever does not have the stored shape dropped. */
function normalizeSteering(value: unknown): PoolSteering | undefined {
  if (!isRecord(value)) return undefined;
  const next = Array.isArray(value.next) ? value.next.filter(isIndexList) : [];
  const allowed: Record<string, number[]> = isRecord(value.allowed)
    ? Object.fromEntries(
        Object.entries(value.allowed).filter(
          (entry): entry is [string, number[]] => isIndexList(entry[1]),
        ),
      )
    : {};
  const min = optionalInteger(value.min);
  const max = optionalInteger(value.max);
  const steering: PoolSteering = {
    next,
    ...(Object.keys(allowed).length > 0 ? { allowed } : {}),
    ...(min ? { min: min.value } : {}),
    ...(max ? { max: max.value } : {}),
  };
  return next.length > 0 || Object.keys(steering).length > 1
    ? steering
    : undefined;
}

/** The game master's set-up as stored, checked entry by entry: something hand-edited or broken is dropped, not trusted. */
export function normalizeGameMaster(value: unknown): GameMasterSetup {
  const pools = isRecord(value) && isRecord(value.pools) ? value.pools : {};
  return {
    pools: Object.fromEntries(
      Object.entries(pools).flatMap(([key, steering]) => {
        const normal = normalizeSteering(steering);
        return normal ? [[key, normal]] : [];
      }),
    ),
  };
}

/** A map of text to text; anything else in it (or no map at all) is dropped. */
function stringRecord(value: unknown): Readonly<Record<string, string>> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return {};
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => typeof entry === 'string'),
  );
}

function oneOf<T extends string>(
  options: readonly T[],
  value: unknown,
  fallback: T,
): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

/** Whether stored settings come from before the feature switches, so the switches are worked out from the data. */
export function lacksFeatures(stored: Partial<Settings> | undefined): boolean {
  return stored?.features === undefined;
}

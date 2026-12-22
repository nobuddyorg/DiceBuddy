// The dice collection: named dice as the engine's dice and found by name, sets grouping named dice, each die's track
// record (rolls, luck, fairness tests), the highlights ("your luckiest die", "most tested set"), the pool a pick from
// the collection rolls, and the size a photo is kept at. Pure.

import type { Die, Face } from '@/engine/dice';
import type { NamedDiceLookup } from '@/engine/notation';
import { sequentialTest, type LabVerdict } from '@/engine/sequential';
import type {
  DiceSetRecord,
  NamedDieRecord,
  RollRecord,
  SessionRecord,
} from '@/storage/schema';

import { dieLuck, dieOutcomes } from './evaluation';
import { labEntries } from './fairness';

/** A die record as an engine die: id, faces and the name it is written with in notation. */
export function namedDie(record: NamedDieRecord): Die {
  return { id: record.id, name: record.name, faces: record.faces };
}

/** Finds a named die by the name it is written with, whatever its case, as the notation parser asks. */
export function lookupFor(dice: readonly NamedDieRecord[]): NamedDiceLookup {
  return {
    find(name) {
      const record = dice.find(
        (die) => die.name.toLowerCase() === name.toLowerCase(),
      );
      return record && { die: namedDie(record), jailed: record.jailed };
    },
  };
}

/** The longest side a photo is kept at: plenty for a card on a phone, a few dozen kilobytes as JPEG. */
export const PHOTO_MAX_SIDE = 512;

/** A photo's size once downscaled to fit `max` on its longer side: never larger than it was, whole pixels, at least 1. */
export function photoSize(
  width: number,
  height: number,
  max = PHOTO_MAX_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export interface SetGroup {
  readonly set: DiceSetRecord;
  readonly dice: readonly NamedDieRecord[];
}

/**
 * The collection as it is shown: each set with its dice, then the single dice. A die whose set is gone (deleted on
 * another device, an import) counts as single. Order as given.
 */
export function collectionGroups(
  sets: readonly DiceSetRecord[],
  dice: readonly NamedDieRecord[],
): { readonly sets: SetGroup[]; readonly singles: NamedDieRecord[] } {
  const known = new Set<string | undefined>(sets.map((set) => set.id));
  return {
    sets: sets.map((set) => ({
      set,
      dice: dice.filter((die) => die.setId === set.id),
    })),
    singles: dice.filter((die) => !known.has(die.setId)),
  };
}

/** A named die in notation, once: `1{Red d20}`. */
export function oneOf(die: Pick<NamedDieRecord, 'name'>): string {
  return `1{${die.name}}`;
}

/**
 * The pool a set rolls, one of each of its dice: `1{Ruby d4}+1{Ruby d6}`. Jailed dice stay out; undefined when no die
 * is left to roll.
 */
export function setNotation(
  dice: readonly Pick<NamedDieRecord, 'name' | 'jailed'>[],
): string | undefined {
  const free = dice.filter((die) => !die.jailed);
  return free.length > 0 ? free.map(oneOf).join('+') : undefined;
}

/** `base`, or `base 2`, `base 3`, … whichever no name in `taken` is yet (names are compared without case). */
export function uniqueName(base: string, taken: readonly string[]): string {
  const used = new Set(taken.map((name) => name.toLowerCase()));
  let name = base;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
  return name;
}

/**
 * A die of the collection with exactly these faces that can be rolled as a fair one: the forge offers to roll it rather
 * than make it twice. Jailed and loaded dice do not count.
 */
export function dieWithFaces(
  dice: readonly NamedDieRecord[],
  faces: readonly Face[],
): NamedDieRecord | undefined {
  return dice.find(
    (die) =>
      !die.jailed &&
      !die.weights &&
      die.faces.length === faces.length &&
      die.faces.every((face, index) => face === faces[index]),
  );
}

/** A die's record so far: how often it was rolled, how lucky it was, and what its fairness tests say. */
export interface TrackRecord {
  readonly rolls: number;
  /** Real-dice results the fairness test runs on: from the test bench and from the table. */
  readonly tested: number;
  readonly verdict?: LabVerdict;
  /** Its luck as a percentile (0–1, higher is luckier); none for a symbol die or one never rolled. */
  readonly luck?: number;
}

export function trackRecord(
  die: NamedDieRecord,
  rolls: readonly RollRecord[],
  sessions: readonly SessionRecord[],
): TrackRecord {
  const entries = labEntries(
    { id: die.id, name: die.name, faces: die.faces },
    rolls,
    sessions,
  );
  return {
    rolls: dieOutcomes(rolls, die.id).length,
    tested: entries.length,
    verdict:
      entries.length > 0
        ? sequentialTest(
            entries.map((entry) => entry.faceIndex),
            die.faces.length,
          ).verdict
        : undefined,
    luck: dieLuck(rolls, die.id)?.percentile,
  };
}

/** A die is ranked as the luckiest only after this many rolls: a lucky first roll proves nothing. */
export const RANKED_MIN_ROLLS = 10;

/** A die with the best luck of the collection, its luck taken out of its record as a sure number. */
export interface LuckiestDie {
  readonly die: NamedDieRecord;
  readonly record: TrackRecord;
  readonly luck: number;
}

/** The die with the highest luck, among those rolled often enough; more rolls, then the earlier one, break a tie. */
export function luckiestDie(
  dice: readonly NamedDieRecord[],
  records: ReadonlyMap<string, TrackRecord>,
  minRolls = RANKED_MIN_ROLLS,
): LuckiestDie | undefined {
  let best: LuckiestDie | undefined;
  for (const die of dice) {
    const record = records.get(die.id);
    if (record?.luck === undefined || record.rolls < minRolls) continue;
    const { luck } = record;
    if (
      !best ||
      luck > best.luck ||
      (luck === best.luck && record.rolls > best.record.rolls)
    )
      best = { die, record, luck };
  }
  return best;
}

/** The set whose dice have the most fairness-test results; the earlier one breaks a tie. None before any test. */
export function mostTestedSet(
  groups: readonly SetGroup[],
  records: ReadonlyMap<string, TrackRecord>,
): { readonly set: DiceSetRecord; readonly tested: number } | undefined {
  let best: { set: DiceSetRecord; tested: number } | undefined;
  for (const { set, dice } of groups) {
    const tested = dice.reduce(
      (sum, die) => sum + (records.get(die.id)?.tested ?? 0),
      0,
    );
    if (tested > (best?.tested ?? 0)) best = { set, tested };
  }
  return best;
}

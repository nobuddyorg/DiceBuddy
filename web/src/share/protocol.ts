// The messages a shared session sends over its data channels, and their validation: input from a peer is untrusted.
import type { Face, Pool } from '@/engine/dice';
import { parsePool } from '@/engine/notation';

export interface Participant {
  readonly id: string;
  readonly name: string;
  readonly colour: string;
}

export interface SharedRoll {
  readonly rollNumber: number;
  readonly playerId: string;
  readonly notation: string;
  readonly faceIndices: readonly number[];
  readonly guestSeeds: readonly string[];
  readonly time: number;
}

export type GuestMessage =
  | {
      readonly type: 'hello';
      readonly name: string;
      readonly seed: string;
      readonly id: string;
    }
  | { readonly type: 'rollRequest'; readonly notation: string };

export type HostMessage =
  | {
      readonly type: 'welcome';
      readonly sessionName: string;
      readonly commitment: string;
      readonly you: string;
      readonly participants: readonly Participant[];
      readonly rolls: readonly SharedRoll[];
    }
  | {
      readonly type: 'participants';
      readonly participants: readonly Participant[];
    }
  | { readonly type: 'roll'; readonly roll: SharedRoll }
  | { readonly type: 'reveal'; readonly seed: string };

const HEX_64 = /^[0-9a-f]{64}$/;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  // Stryker disable next-line ConditionalExpression: a JSON primitive has none of the properties checked next, so it fails those instead.
  typeof value === 'object' && value !== null;
const isText = (value: unknown, max = 200): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max;
const isIntegerList = (value: unknown): value is number[] =>
  Array.isArray(value) &&
  value.length <= 100 &&
  value.every((n) => Number.isInteger(n) && n >= 0);

function isParticipant(value: unknown): value is Participant {
  return (
    isRecord(value) &&
    isText(value.id) &&
    isText(value.name, 40) &&
    isText(value.colour, 20)
  );
}

export function isSharedRoll(value: unknown): value is SharedRoll {
  return (
    isRecord(value) &&
    Number.isInteger(value.rollNumber) &&
    isText(value.playerId) &&
    isText(value.notation, 500) &&
    isIntegerList(value.faceIndices) &&
    Array.isArray(value.guestSeeds) &&
    value.guestSeeds.every(
      (seed) => typeof seed === 'string' && HEX_64.test(seed),
    ) &&
    typeof value.time === 'number'
  );
}

/**
 * A roll as it goes over the wire: these six fields and nothing else, whatever the object carries on this device. A
 * shared roll shows its result and no more – in particular nothing a game master's own record of a roll may hold.
 */
export function sharedRollOf(roll: SharedRoll): SharedRoll {
  const { rollNumber, playerId, notation, faceIndices, guestSeeds, time } =
    roll;
  return { rollNumber, playerId, notation, faceIndices, guestSeeds, time };
}

export function parseGuestMessage(raw: string): GuestMessage | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    // Not JSON: value stays undefined, which is no record.
  }
  if (!isRecord(value)) return undefined;
  if (
    value.type === 'hello' &&
    isText(value.name, 40) &&
    typeof value.seed === 'string' &&
    HEX_64.test(value.seed) &&
    isText(value.id)
  ) {
    return { type: 'hello', name: value.name, seed: value.seed, id: value.id };
  }
  if (value.type === 'rollRequest' && isText(value.notation, 500))
    return { type: 'rollRequest', notation: value.notation };
  return undefined;
}

export function parseHostMessage(raw: string): HostMessage | undefined {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    // Not JSON: value stays undefined, which is no record.
  }
  if (!isRecord(value)) return undefined;
  switch (value.type) {
    case 'welcome':
      return isText(value.sessionName) &&
        typeof value.commitment === 'string' &&
        HEX_64.test(value.commitment) &&
        isText(value.you) &&
        Array.isArray(value.participants) &&
        value.participants.every(isParticipant) &&
        Array.isArray(value.rolls) &&
        value.rolls.every(isSharedRoll)
        ? (value as unknown as HostMessage)
        : undefined;
    case 'participants':
      return Array.isArray(value.participants) &&
        value.participants.every(isParticipant)
        ? (value as unknown as HostMessage)
        : undefined;
    case 'roll':
      return isSharedRoll(value.roll)
        ? { type: 'roll', roll: value.roll }
        : undefined;
    case 'reveal':
      return typeof value.seed === 'string' && HEX_64.test(value.seed)
        ? { type: 'reveal', seed: value.seed }
        : undefined;
  }
  return undefined;
}

/** The pool and faces of a shared roll, or undefined when its notation or face indices do not fit together. */
export function resolveRoll(
  roll: SharedRoll,
):
  | { pool: Pool; faces: { dieIndex: number; faceIndex: number; face: Face }[] }
  | undefined {
  const parsed = parsePool(roll.notation);
  if (!parsed.ok) return undefined;
  const dice = parsed.pool.entries.flatMap((entry) =>
    Array.from({ length: entry.count }, () => entry.die),
  );
  if (
    dice.length !== roll.faceIndices.length ||
    roll.faceIndices.some((index, i) => index >= dice[i].faces.length)
  )
    return undefined;
  return {
    pool: parsed.pool,
    faces: roll.faceIndices.map((faceIndex, dieIndex) => ({
      dieIndex,
      faceIndex,
      face: dice[dieIndex].faces[faceIndex],
    })),
  };
}

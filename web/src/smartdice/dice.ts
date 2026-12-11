import { customDie, standardDie, type Die, type Face } from '@/engine/dice';
import type { NamedDieRecord } from '@/storage/schema';

/** One face of a die, as a roll record keeps it. */
export interface SmartResult {
  readonly faceIndex: number;
  readonly face: Face;
}

/**
 * Where a smart die's value lands on a die of the app: the face with that value; a 0 of a die numbered 0–9 is the 10
 * of a die numbered 1–10, as a d10's 0 is read at the table.
 */
export function resultFor(die: Die, value: number): SmartResult | undefined {
  let faceIndex = die.faces.indexOf(value);
  if (faceIndex < 0 && value === 0) faceIndex = die.faces.indexOf(10);
  return faceIndex < 0 ? undefined : { faceIndex, face: die.faces[faceIndex] };
}

/** Whether every value the smart die shows lands on its own face of `die`. */
export function fits(die: Die, values: readonly number[]): boolean {
  const indexes = values.map((value) => resultFor(die, value)?.faceIndex);
  return (
    die.faces.length === values.length &&
    indexes.every((index) => index !== undefined) &&
    new Set(indexes).size === values.length
  );
}

/**
 * The die a smart die counts as when no named die is linked: the standard dN for 1–N (and for a d10 numbered 0–9),
 * otherwise a die with exactly its faces (a percentile d00 is [0,10,…,90]).
 */
export function defaultDie(values: readonly number[]): Die {
  const standard = standardDie(values.length);
  return fits(standard, values) ? standard : customDie(values);
}

/** The named dice a smart die can stand for: not in jail, with the same faces. */
export function linkableDice(
  dice: readonly NamedDieRecord[],
  values: readonly number[],
): NamedDieRecord[] {
  return dice.filter(
    (record) =>
      !record.jailed && fits({ id: record.id, faces: record.faces }, values),
  );
}

/** The die a roll is recorded for: the linked named die if it still fits, else the default one. */
export function dieFor(
  values: readonly number[],
  linkedId: string | undefined,
  dice: readonly NamedDieRecord[],
): Die {
  const linked = linkableDice(dice, values).find(
    (record) => record.id === linkedId,
  );
  return linked
    ? { id: linked.id, name: linked.name, faces: linked.faces }
    : defaultDie(values);
}

/**
 * Where Web Bluetooth can be used: a secure page (https or this device) in a browser that has it – Chrome and Edge on
 * Android and desktop, not Safari or Firefox. Read from what the browser offers, never from its name.
 */
export type BluetoothSupport = 'supported' | 'unsupported' | 'insecure';

export function bluetoothSupport(
  navigator: { readonly bluetooth?: unknown } | undefined,
  secure: boolean,
): BluetoothSupport {
  if (!secure) return 'insecure';
  return navigator?.bluetooth ? 'supported' : 'unsupported';
}

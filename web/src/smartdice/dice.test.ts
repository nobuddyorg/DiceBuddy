import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from '@/engine/dice';
import type { NamedDieRecord } from '@/storage/schema';

import {
  bluetoothSupport,
  defaultDie,
  dieFor,
  fits,
  linkableDice,
  resultFor,
} from './dice';
import { faceValues } from './pixels';

const d6 = [1, 2, 3, 4, 5, 6];
const d10 = faceValues('d10') as number[];
const d00 = faceValues('d00') as number[];

function named(
  id: string,
  faces: (number | string)[],
  jailed = false,
): NamedDieRecord {
  return { id, name: id, colour: '#f00', faces, createdAt: 0, jailed };
}

describe('resultFor', () => {
  it('finds the face with the value', () => {
    expect(resultFor(standardDie(6), 5)).toEqual({ faceIndex: 4, face: 5 });
    expect(resultFor(customDie([0, 10, 20]), 0)).toEqual({
      faceIndex: 0,
      face: 0,
    });
  });

  it('reads a 0 as the 10 of a die numbered 1–10', () => {
    expect(resultFor(standardDie(10), 0)).toEqual({ faceIndex: 9, face: 10 });
  });

  it('finds nothing for a value the die does not show', () => {
    expect(resultFor(standardDie(6), 7)).toBeUndefined();
    expect(resultFor(standardDie(6), 0)).toBeUndefined();
    expect(resultFor(standardDie(10), 11)).toBeUndefined();
  });
});

describe('fits', () => {
  it('needs every value on a face of its own, and no faces to spare', () => {
    expect(fits(standardDie(6), d6)).toBe(true);
    expect(fits(standardDie(10), d10)).toBe(true);
    expect(fits(standardDie(8), d6)).toBe(false);
    expect(fits(standardDie(6), [1, 2, 3, 4, 5, 7])).toBe(false);
    // Two values on the same face: 0 and 10 both land on the 10.
    expect(fits(standardDie(10), [0, 1, 2, 3, 4, 5, 6, 7, 8, 10])).toBe(false);
    expect(fits(customDie([1, 1, 2, 3, 4, 5]), d6)).toBe(false);
  });
});

describe('defaultDie', () => {
  it('is the standard die for 1–N and for a d10 numbered 0–9', () => {
    expect(defaultDie(d6)).toEqual(standardDie(6));
    expect(defaultDie(d10)).toEqual(standardDie(10));
  });

  it('is a die of exactly its faces otherwise', () => {
    expect(defaultDie(d00)).toEqual(customDie(d00));
  });
});

describe('linkableDice and dieFor', () => {
  const red = named('named:red', d6);
  const jailed = named('named:jail', d6, true);
  const big = named('named:big', [1, 2, 3, 4, 5, 6, 7, 8]);
  const symbols = named('named:sym', ['a', 'b', 'c', 'd', 'e', 'f']);
  const dice = [red, jailed, big, symbols];

  it('offers the named dice with the same faces, none in jail', () => {
    expect(linkableDice(dice, d6)).toEqual([red]);
    expect(linkableDice(dice, d10)).toEqual([]);
  });

  it('records for the linked die, or the default one when there is none or it no longer fits', () => {
    expect(dieFor(d6, 'named:red', dice)).toEqual({
      id: 'named:red',
      name: 'named:red',
      faces: d6,
    });
    expect(dieFor(d6, undefined, dice)).toEqual(standardDie(6));
    expect(dieFor(d6, 'named:jail', dice)).toEqual(standardDie(6));
    expect(dieFor(d6, 'named:gone', dice)).toEqual(standardDie(6));
    expect(dieFor(d10, 'named:red', dice)).toEqual(standardDie(10));
  });
});

describe('bluetoothSupport', () => {
  it('is there where the browser offers Web Bluetooth on a secure page', () => {
    expect(bluetoothSupport({ bluetooth: {} }, true)).toBe('supported');
  });

  it('is missing where the browser has none (Safari, Firefox)', () => {
    expect(bluetoothSupport({}, true)).toBe('unsupported');
    expect(bluetoothSupport({ bluetooth: undefined }, true)).toBe(
      'unsupported',
    );
    expect(bluetoothSupport(undefined, true)).toBe('unsupported');
  });

  it('needs a secure page', () => {
    expect(bluetoothSupport({ bluetooth: {} }, false)).toBe('insecure');
  });
});

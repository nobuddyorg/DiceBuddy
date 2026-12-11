import { describe, expect, it } from 'vitest';

import { standardDie } from './dice';
import {
  commitment,
  fairRoll,
  fairSource,
  newSeed,
  verify,
  type LoggedRoll,
} from './fair';
import { fromHex, hmacSha256, utf8 } from './sha256';

const pool = {
  entries: [
    { die: standardDie(6), count: 3 },
    { die: standardDie(20), count: 1 },
  ],
};
const hostSeed = 'a'.repeat(64);
const guests = ['guest-two', 'guest-one'];

function log(seed: string, count: number): LoggedRoll[] {
  return Array.from({ length: count }, (_, index) => ({
    rollNumber: index + 1,
    pool,
    faceIndices: fairRoll(pool, seed, guests, index + 1).map(
      (result) => result.faceIndex,
    ),
    guestSeeds: guests,
  }));
}

describe('provably fair rolling', () => {
  it('derives the same roll from the same seeds, whatever order the guests joined in', () => {
    const a = fairRoll(pool, hostSeed, guests, 5).map((result) => result.face);
    const b = fairRoll(pool, hostSeed, [...guests].reverse(), 5).map(
      (result) => result.face,
    );
    expect(a).toEqual(b);
    expect(
      fairRoll(pool, hostSeed, guests, 6).map((result) => result.face),
    ).not.toEqual(a);
  });

  it('draws more HMAC blocks when a roll needs more than eight words', () => {
    const source = fairSource(hostSeed, guests, 1);
    const words = Array.from({ length: 20 }, () => source.nextUint32());
    expect(new Set(words).size).toBe(20);
    expect(source.name).toContain('HMAC');
  });

  it('verifies an honest log', () => {
    const committed = commitment(hostSeed);
    expect(verify(committed, hostSeed, log(hostSeed, 30))).toEqual({
      kind: 'verified',
      rolls: 30,
    });
  });

  it('names the first manipulated roll', () => {
    const tampered = log(hostSeed, 30).map((entry) =>
      entry.rollNumber === 17
        ? {
            ...entry,
            faceIndices: entry.faceIndices.map((index) => (index + 1) % 6),
          }
        : entry,
    );
    expect(verify(commitment(hostSeed), hostSeed, tampered)).toEqual({
      kind: 'mismatch',
      rollNumber: 17,
    });
    const shortened = log(hostSeed, 3).map((entry) =>
      entry.rollNumber === 2 ? { ...entry, faceIndices: [0] } : entry,
    );
    expect(verify(commitment(hostSeed), hostSeed, shortened)).toEqual({
      kind: 'mismatch',
      rollNumber: 2,
    });
  });

  it('verifies rolls made before and after a guest joined', () => {
    const before = {
      rollNumber: 1,
      pool,
      guestSeeds: [],
      faceIndices: fairRoll(pool, hostSeed, [], 1).map((r) => r.faceIndex),
    };
    const after = {
      rollNumber: 2,
      pool,
      guestSeeds: guests,
      faceIndices: fairRoll(pool, hostSeed, guests, 2).map((r) => r.faceIndex),
    };
    expect(verify(commitment(hostSeed), hostSeed, [before, after])).toEqual({
      kind: 'verified',
      rolls: 2,
    });
  });

  it('refuses a seed that does not match the commitment, or is not hex', () => {
    expect(verify(commitment(hostSeed), 'b'.repeat(64), [])).toEqual({
      kind: 'badSeed',
    });
    expect(verify(commitment(hostSeed), 'not hex', [])).toEqual({
      kind: 'badSeed',
    });
  });

  it('makes fresh 32-byte seeds', () => {
    expect(newSeed()).toMatch(/^[0-9a-f]{64}$/);
    expect(newSeed()).not.toBe(newSeed());
  });
});

describe('the derivation every device recomputes', () => {
  /** Word `index` of HMAC-SHA256(host seed, message), big-endian: what fairSource must hand out. */
  function word(message: string, index: number) {
    const digest = hmacSha256(fromHex(hostSeed), utf8(message));
    return new DataView(digest.buffer).getUint32(index * 4);
  }

  it('keys each block on the sorted guest seeds, the roll number and the block number', () => {
    const source = fairSource(hostSeed, ['b2', 'a1'], 7);
    const words = Array.from({ length: 9 }, () => source.nextUint32());
    expect(words).toEqual([
      ...Array.from({ length: 8 }, (_, index) => word('a1:b2|7|0', index)),
      word('a1:b2|7|1', 0),
    ]);
  });

  it('keeps guest seeds apart', () => {
    const first = (seeds: string[]) =>
      fairSource(hostSeed, seeds, 1).nextUint32();
    expect(first(['ab', 'cd'])).not.toBe(first(['abc', 'd']));
    expect(first(['ab', 'cd'])).not.toBe(first([]));
  });

  it('refuses a revealed seed that is not hex', () => {
    expect(verify(commitment(hostSeed), 'not hex', log(hostSeed, 3))).toEqual({
      kind: 'badSeed',
    });
    expect(verify(commitment(hostSeed), 'not hex', [])).toEqual({
      kind: 'badSeed',
    });
  });

  it('names a roll with a die added or one die changed', () => {
    const honest = log(hostSeed, 2);
    const added = honest.map((entry) =>
      entry.rollNumber === 2
        ? { ...entry, faceIndices: [...entry.faceIndices, 0] }
        : entry,
    );
    expect(verify(commitment(hostSeed), hostSeed, added)).toEqual({
      kind: 'mismatch',
      rollNumber: 2,
    });
    const changed = honest.map((entry) =>
      entry.rollNumber === 1
        ? {
            ...entry,
            faceIndices: entry.faceIndices.map((faceIndex, index) =>
              index === 3 ? (faceIndex + 1) % 20 : faceIndex,
            ),
          }
        : entry,
    );
    expect(verify(commitment(hostSeed), hostSeed, changed)).toEqual({
      kind: 'mismatch',
      rollNumber: 1,
    });
  });
});

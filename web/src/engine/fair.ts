// Provably fair rolling: commit to a secret seed, derive every roll from HMAC-SHA256, reveal and let everyone recompute.
import { expandPool, type Pool } from './dice';
import { rollDie, type DieResult, type RandomSource } from './random';
import { fromHex, hmacSha256, sha256, toHex, utf8 } from './sha256';

/** The public commitment to a seed: SHA-256 of its bytes, in hex. */
export function commitment(seedHex: string): string {
  return toHex(sha256(fromHex(seedHex)));
}

/** A fresh secret seed of 32 random bytes, in hex. */
export function newSeed(
  crypto: {
    getRandomValues<T extends ArrayBufferView>(array: T): T;
  } = globalThis.crypto,
): string {
  return toHex(crypto.getRandomValues(new Uint8Array(32)));
}

/** The message a roll's randomness is keyed on: the guests' seeds (sorted, so join order does not matter) and the roll number. */
function rollMessage(
  guestSeeds: readonly string[],
  rollNumber: number,
  block: number,
): Uint8Array {
  return utf8(`${[...guestSeeds].sort().join(':')}|${rollNumber}|${block}`);
}

/** A random source for one roll: HMAC-SHA256(host seed, guest seeds | roll number | block), 8 words per block. */
export function fairSource(
  hostSeedHex: string,
  guestSeeds: readonly string[],
  rollNumber: number,
): RandomSource {
  const key = fromHex(hostSeedHex);
  let block = 0;
  let words: number[] = [];
  return {
    name: 'HMAC-SHA256 (commit-reveal)',
    nextUint32() {
      if (words.length === 0) {
        const digest = hmacSha256(
          key,
          rollMessage(guestSeeds, rollNumber, block++),
        );
        const view = new DataView(digest.buffer);
        words = Array.from({ length: 8 }, (_, index) =>
          view.getUint32(index * 4),
        );
      }
      return words.shift() as number;
    },
  };
}

/** A roll derived from the seeds: everyone with the seeds gets the same faces. */
export function fairRoll(
  pool: Pool,
  hostSeedHex: string,
  guestSeeds: readonly string[],
  rollNumber: number,
): DieResult[] {
  const source = fairSource(hostSeedHex, guestSeeds, rollNumber);
  return expandPool(pool).map((die) => rollDie(die, source));
}

export interface LoggedRoll {
  readonly rollNumber: number;
  readonly pool: Pool;
  readonly faceIndices: readonly number[];
  /** The guests' seeds in effect for this roll: guests who join later only shape the rolls after they joined. */
  readonly guestSeeds: readonly string[];
}

export type Verification =
  | { readonly kind: 'verified'; readonly rolls: number }
  | { readonly kind: 'badSeed' }
  | { readonly kind: 'mismatch'; readonly rollNumber: number };

/** Checks the revealed seed against the commitment, then recomputes every logged roll. */
export function verify(
  committed: string,
  revealedSeedHex: string,
  log: readonly LoggedRoll[],
): Verification {
  let matches = false;
  try {
    matches = commitment(revealedSeedHex) === committed;
  } catch {
    // Not hex at all: it matches nothing, and matches stays false.
  }
  if (!matches) return { kind: 'badSeed' };
  for (const entry of log) {
    const recomputed = fairRoll(
      entry.pool,
      revealedSeedHex,
      entry.guestSeeds,
      entry.rollNumber,
    ).map((result) => result.faceIndex);
    const same =
      recomputed.length === entry.faceIndices.length &&
      recomputed.every(
        (faceIndex, index) => faceIndex === entry.faceIndices[index],
      );
    if (!same) return { kind: 'mismatch', rollNumber: entry.rollNumber };
  }
  return { kind: 'verified', rolls: log.length };
}

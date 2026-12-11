import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inflateSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { HEAVY_TEST_TIMEOUT } from '@/lib/testTimeouts';

import { detectDice, type DetectedDie } from './detect';
import type { RgbaImage } from './image';
import { decodePng } from './png';

/**
 * The camera reader measured on its test set: 32 synthetic photos of 1 to 6 pip dice (scripts/make-dice-images.mjs)
 * in six colour schemes on five surfaces, at any rotation, 26–60 px a side, seen a little from the side, under a
 * lighting gradient and vignette, with soft shadows, glints on some faces, up to three passes of blur and sensor noise.
 * Measured when it was written: 105 of 108 dice read right (97.2 %), 29 of 32 photos entirely right, nothing taken for
 * a die that is none. The thresholds sit just below, so a change that makes the reader worse fails here.
 */
const MIN_DICE_ACCURACY = 0.95;
const MIN_SCENES_RIGHT = 28;

interface Truth {
  readonly file: string;
  readonly seed: number;
  readonly noise: number;
  readonly dice: readonly {
    readonly x: number;
    readonly y: number;
    readonly side: number;
    readonly value: number;
  }[];
}

const SET = join(import.meta.dirname, 'testset');
const truth = JSON.parse(
  readFileSync(join(SET, 'truth.json'), 'utf8'),
) as Truth[];

/** A camera's sensor noise, added as a scene is read: stored without it, the files stay small (and the same seed gives the same noise). */
function withNoise(image: RgbaImage, sigma: number, seed: number): RgbaImage {
  let state = seed >>> 0;
  const random = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const data = new Uint8ClampedArray(image.data);
  for (let i = 0; i < data.length; i++) {
    if (i % 4 === 3) continue;
    const u = Math.max(random(), 1e-9);
    data[i] +=
      Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random()) * sigma;
  }
  return { ...image, data };
}

function read(scene: Truth): DetectedDie[] {
  const image = decodePng(readFileSync(join(SET, scene.file)), (data) =>
    inflateSync(data),
  );
  return detectDice(withNoise(image, scene.noise, scene.seed));
}

const near = (die: DetectedDie, truth: Truth['dice'][number]) =>
  Math.hypot(die.x - truth.x, die.y - truth.y) < truth.side / 2;

describe('the camera reader on its test set', () => {
  // A measurement, not a check of each step: detect.test.ts pins those down. Under mutation testing reading the whole
  // set takes over a minute on instrumented code, for each of the reader's hundreds of mutants, so it sits that out.
  it.skipIf(process.env.DICEBUDDY_MUTATION)(
    `finds every die and nothing else, reads at least ${MIN_DICE_ACCURACY * 100} % of them and ${MIN_SCENES_RIGHT} of the ${truth.length} photos entirely right`,
    () => {
      const results = truth.map((scene) => ({ scene, detected: read(scene) }));
      const dice = results.flatMap(({ scene, detected }) =>
        scene.dice.map((die) => ({
          die,
          read: detected.find((found) => near(found, die)),
        })),
      );
      expect(dice.every(({ read }) => read !== undefined)).toBe(true);
      const extra = results.flatMap(({ scene, detected }) =>
        detected.filter((found) => !scene.dice.some((die) => near(found, die))),
      );
      expect(extra).toEqual([]);

      const right = dice.filter(({ die, read }) => read?.value === die.value);
      expect(right.length / dice.length).toBeGreaterThanOrEqual(
        MIN_DICE_ACCURACY,
      );

      const scenesRight = results.filter(
        ({ scene, detected }) =>
          detected.length === scene.dice.length &&
          scene.dice.every(
            (die) =>
              detected.find((found) => near(found, die))?.value === die.value,
          ),
      );
      expect(scenesRight.length).toBeGreaterThanOrEqual(MIN_SCENES_RIGHT);
    },
    HEAVY_TEST_TIMEOUT,
  );
});

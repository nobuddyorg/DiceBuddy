import { createHash } from 'node:crypto';

import { describe, expect, it, vi } from 'vitest';

import { seededSource } from '@/engine/random';

import { EFFECT_IDS, EFFECTS, type EffectId } from '../registry';
import type { EffectRenderer } from '../types';

/** Every number to six significant digits: enough to tell any changed constant apart, and steady across platforms. */
function show(value: unknown): string {
  if (typeof value === 'number') return String(Number(value.toPrecision(6)));
  if (typeof value === 'string') return value;
  return String(value);
}

/** A 2D context that writes down every call and every property set, in order. */
function recordingContext(log: string[]): CanvasRenderingContext2D {
  let gradients = 0;
  const target: Record<string | symbol, unknown> = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
  };
  return new Proxy(target, {
    get(object, key) {
      if (key in object) return object[key];
      const name = String(key);
      return (...args: unknown[]) => {
        log.push(`${name}(${args.map(show).join(',')})`);
        if (
          name === 'createRadialGradient' ||
          name === 'createLinearGradient'
        ) {
          const id = `gradient${++gradients}`;
          return {
            addColorStop: (offset: number, colour: string) =>
              log.push(`${id}.addColorStop(${show(offset)},${colour})`),
            toString: () => id,
          };
        }
        return undefined;
      };
    },
    set(object, key, value) {
      object[key] = value;
      log.push(`${String(key)}=${show(value)}`);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

/**
 * Three bursts – the winner, a smaller one later, and one from a short hex colour on a landscape stage – drawn at
 * uneven frame lengths until the effect comes to rest.
 */
function perform(renderer: EffectRenderer, log: string[]) {
  const ctx = recordingContext(log);
  const portrait = { width: 400, height: 700 };
  const landscape = { width: 900, height: 500 };
  let frames = 0;
  let busy = true;
  while (busy || frames < 25) {
    if (frames === 0)
      renderer.fire({ x: 200, y: 600, colour: '#ff5a5f', power: 1 }, portrait);
    if (frames === 10)
      renderer.fire(
        { x: 380, y: 100, colour: '#4d8dff', power: 0.45 },
        portrait,
      );
    if (frames === 25)
      renderer.fire({ x: 30, y: 350, colour: '#fa0', power: 0.7 }, landscape);
    log.push(`frame ${frames}`);
    busy = renderer.draw(ctx, frames % 3 === 2 ? 1 / 30 : 1 / 60, portrait);
    frames++;
    if (frames > 900) throw new Error('the effect never came to rest');
  }
  return frames;
}

/*
 * What each effect draws, pinned as a digest of the whole call log. A change of look on purpose changes the digest:
 * check the effect by eye in the app, then copy the new figures from the failure.
 */
const GOLDEN: Record<
  EffectId,
  { frames: number; calls: number; digest: string }
> = {
  shockwave: { frames: 97, calls: 206010, digest: 'd55fa5872d75f25a' },
  starburst: { frames: 115, calls: 152157, digest: '25976d411295eb36' },
  ribbons: { frames: 125, calls: 349921, digest: '0274dd5edfee64a1' },
  confetti: { frames: 160, calls: 302277, digest: '658e220b6533e4fe' },
  ripple: { frames: 102, calls: 8257, digest: 'f6f389f1f8b5bf94' },
  forge: { frames: 138, calls: 172765, digest: '47d92f34e73a6c79' },
  leaves: { frames: 158, calls: 282927, digest: '288e5e551a8469ea' },
  dragonfire: { frames: 159, calls: 247813, digest: '7272639b2fe660e5' },
  rift: { frames: 143, calls: 437090, digest: 'ef7dab7c7e5531b7' },
  gunsmoke: { frames: 151, calls: 102121, digest: '4736bd90dcfe5e25' },
  splash: { frames: 134, calls: 127428, digest: 'a90222f32c9da81a' },
  sandstorm: { frames: 145, calls: 191474, digest: '47441ac2f2659750' },
  glitch: { frames: 105, calls: 16337, digest: 'c59a14dd4095a8dc' },
  sigil: { frames: 150, calls: 78885, digest: 'b8a63e8047d40dfa' },
};

/**
 * Even chances and borderline input: every draw of `random` is exactly ½, one burst has a power of exactly ½, one
 * goes off right on the floor of the stage, and the first frame takes no time at all.
 */
function performEvenly(renderer: EffectRenderer, log: string[]) {
  const ctx = recordingContext(log);
  const size = { width: 400, height: 700 };
  renderer.fire({ x: 200, y: 698, colour: '#abc', power: 0.5 }, size);
  renderer.fire({ x: 120, y: 699.5, colour: '#ff5a5f', power: 1 }, size);
  let frames = 0;
  let busy = true;
  while (busy) {
    log.push(`frame ${frames}`);
    busy = renderer.draw(ctx, frames === 0 ? 0 : 1 / 64, size);
    log.push(`busy ${busy}`);
    frames++;
    if (frames > 900) throw new Error('the effect never came to rest');
  }
  return frames;
}

const EVEN: Record<
  EffectId,
  { frames: number; calls: number; digest: string }
> = {
  shockwave: { frames: 104, calls: 204260, digest: 'f2d33856d5c539ff' },
  starburst: { frames: 129, calls: 149870, digest: 'c70b689202c36973' },
  ribbons: { frames: 133, calls: 354448, digest: 'efab9f62df8f18fa' },
  confetti: { frames: 155, calls: 286604, digest: '5feee26c2aaf074e' },
  ripple: { frames: 110, calls: 7986, digest: '6ee7531fedbeb113' },
  forge: { frames: 129, calls: 171036, digest: '24c4667327653612' },
  leaves: { frames: 179, calls: 275009, digest: 'f7494243555a23ff' },
  dragonfire: { frames: 161, calls: 248012, digest: 'fca86d65b17fb212' },
  rift: { frames: 168, calls: 440617, digest: 'a432e050be1ee46b' },
  gunsmoke: { frames: 142, calls: 99110, digest: '32f44ea527172075' },
  splash: { frames: 155, calls: 127574, digest: 'dcbaa4195a0c0296' },
  sandstorm: { frames: 155, calls: 190844, digest: 'c6d1ee9e0597fca2' },
  glitch: { frames: 91, calls: 16220, digest: 'a926f872750d6432' },
  sigil: { frames: 137, calls: 74026, digest: 'fa3f21af1a734ebb' },
};

const digestOf = (log: string[]) =>
  createHash('sha256').update(log.join('\n')).digest('hex').slice(0, 16);

describe('the moments that matter', () => {
  const size = { width: 400, height: 700 };
  const burst = { x: 200, y: 350, colour: '#ff5a5f', power: 1 };

  it('the dragon breathes for 0.6 s and the fireball bursts at that moment, glowing only after it', async () => {
    const create = await EFFECTS.dragonfire.load();
    const renderer = create(() => 0);
    const log: string[] = [];
    renderer.fire(burst, size);
    renderer.draw(recordingContext(log), 0.6, size);
    // The smoke of the fireball, and not yet its glow.
    expect(log.some((line) => line.includes('rgba(68, 64, 60'))).toBe(true);
    expect(log.some((line) => line.includes('rgba(255, 251, 235'))).toBe(false);
  });

  it('the ribbons stop growing at 70 % of their life, and a trail of one point is gone then', async () => {
    const create = await EFFECTS.ribbons.load();
    const renderer = create(() => 0);
    renderer.fire(burst, size);
    expect(renderer.draw(recordingContext([]), 2.2 * 0.7, size)).toBe(false);
  });
});

describe('what every effect draws', () => {
  it.each(EFFECT_IDS)('%s draws the same at even chances', async (id) => {
    const create = await EFFECTS[id].load();
    const log: string[] = [];
    const frames = performEvenly(
      create(() => 0.5),
      log,
    );
    expect({ frames, calls: log.length, digest: digestOf(log) }).toEqual(
      EVEN[id],
    );
  });

  // A frame that ends exactly on an effect's last moment ends the effect.
  it.each([
    ['ripple', [1.7]],
    ['shockwave', [1.6]],
    ['starburst', [2]],
    ['rift', [2.6]],
    ['leaves', [2.6]],
    ['splash', [2.4]],
    // The ribbons have to grow a trail first, or the empty trail would end them anyway.
    ['ribbons', [1.1, 1.1]],
  ] as const)('%s is over the moment its time is up', async (id, frames) => {
    const create = await EFFECTS[id].load();
    const renderer = create(() => 0);
    const ctx = recordingContext([]);
    const size = { width: 400, height: 700 };
    renderer.fire({ x: 200, y: 350, colour: '#ff5a5f', power: 1 }, size);
    const busy = frames.map((dt) => renderer.draw(ctx, dt, size));
    expect(busy.at(-1)).toBe(false);
  });

  it.each(EFFECT_IDS)('%s draws exactly what it drew before', async (id) => {
    // A fresh copy of the renderer, so its colour tables count as covered by this test too (mutation testing).
    vi.resetModules();
    const create = await EFFECTS[id].load();
    const source = seededSource(7);
    const log: string[] = [];
    const frames = perform(
      create(() => source.nextUint32() / 2 ** 32),
      log,
    );
    expect({ frames, calls: log.length, digest: digestOf(log) }).toEqual(
      GOLDEN[id],
    );
  });
});

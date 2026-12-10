import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import {
  DEFAULT_SOUND_PACK,
  isSoundPackId,
  modalFrequencies,
  SOUND_PACK_IDS,
  SOUND_PACKS,
  soundPack,
} from './packs';
import { cueNotes, VARIANTS } from './plan';
import {
  biquad,
  MAX_TAKE_SECONDS,
  renderCue,
  renderImpact,
  seeded,
} from './synth';

const RATE = 48000;

const peak = (samples: Float32Array) =>
  samples.reduce((max, sample) => Math.max(max, Math.abs(sample)), 0);
const energy = (samples: Float32Array) =>
  samples.reduce((sum, sample) => sum + sample * sample, 0);

describe('sound packs', () => {
  it('ship wood, felt, glass, metal, stone and silent, with the classic clatter first and the default', () => {
    expect(SOUND_PACK_IDS).toEqual(
      expect.arrayContaining([
        'wood',
        'felt',
        'glass',
        'metal',
        'stone',
        'silent',
      ]),
    );
    expect(DEFAULT_SOUND_PACK).toBe('classic');
    for (const id of SOUND_PACK_IDS) expect(SOUND_PACKS[id].id).toBe(id);
  });

  it('are plain data that survive a JSON round trip', () => {
    expect(JSON.parse(JSON.stringify(SOUND_PACKS))).toEqual(SOUND_PACKS);
  });

  it('read an unknown id as the default', () => {
    expect(soundPack('kazoo').id).toBe(DEFAULT_SOUND_PACK);
    expect(soundPack('glass').id).toBe('glass');
    expect(isSoundPackId('stone')).toBe(true);
    expect(isSoundPackId(3)).toBe(false);
  });

  it('give each material its own modal set: ascending, inharmonic, under Nyquist', () => {
    const modal = SOUND_PACK_IDS.filter(
      (id) => SOUND_PACKS[id].synth === 'modal',
    );
    expect(modal).toEqual(['wood', 'felt', 'glass', 'metal', 'stone']);
    const sets = modal.map((id) => modalFrequencies(SOUND_PACKS[id]));
    for (const set of sets) {
      expect(set.length).toBeGreaterThanOrEqual(3);
      for (let i = 1; i < set.length; i++)
        expect(set[i].frequency).toBeGreaterThan(set[i - 1].frequency);
      // Not a harmonic series: some ratio is not a whole number.
      expect(
        set.some(
          (mode) => !Number.isInteger(mode.frequency / set[0].frequency),
        ),
      ).toBe(true);
      for (const mode of set) {
        expect(mode.frequency).toBeLessThan(RATE / 2);
        expect(mode.decay).toBeGreaterThan(0);
      }
    }
    expect(new Set(sets.map((set) => JSON.stringify(set))).size).toBe(
      modal.length,
    );
  });

  it('let glass and metal ring longest and felt die fastest', () => {
    const ring = (id: keyof typeof SOUND_PACKS) =>
      Math.max(...SOUND_PACKS[id].modes.map((mode) => mode.decay));
    for (const dull of ['wood', 'felt', 'stone'] as const) {
      expect(ring('glass')).toBeGreaterThan(ring(dull));
      expect(ring('metal')).toBeGreaterThan(ring(dull));
    }
    for (const other of ['wood', 'glass', 'metal', 'stone'] as const)
      expect(ring('felt')).toBeLessThan(ring(other));
  });

  it('scale the modes with the die pitch, and leave out what would alias', () => {
    const base = modalFrequencies(SOUND_PACKS.metal);
    const high = modalFrequencies(SOUND_PACKS.metal, 1.1);
    expect(high[0].frequency).toBeCloseTo(base[0].frequency * 1.1);
    expect(high[0].decay).toBeLessThan(base[0].decay);
    expect(modalFrequencies(SOUND_PACKS.metal, 1, 12000).length).toBeLessThan(
      base.length,
    );
  });
});

describe('renderImpact', () => {
  it('is finite, peaks at 1, fades out and stays short, for every pack, contact and take', () => {
    for (const id of SOUND_PACK_IDS)
      for (const contact of ['surface', 'die'] as const)
        for (let variant = 0; variant < VARIANTS; variant++) {
          const samples = renderImpact(SOUND_PACKS[id], contact, variant, RATE);
          if (id === 'silent') {
            expect(samples.length).toBe(0);
            continue;
          }
          expect(samples.every(Number.isFinite)).toBe(true);
          expect(peak(samples)).toBeCloseTo(1, 5);
          expect(samples.length).toBeLessThanOrEqual(
            MAX_TAKE_SECONDS * RATE + 1,
          );
          const tenth = Math.floor(samples.length / 10);
          expect(energy(samples.subarray(-tenth))).toBeLessThan(
            energy(samples.subarray(0, tenth)),
          );
          expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.05);
        }
  });

  it('renders the same take the same way, and different takes differently', () => {
    const a = renderImpact(SOUND_PACKS.wood, 'surface', 1, RATE);
    expect(renderImpact(SOUND_PACKS.wood, 'surface', 1, RATE)).toEqual(a);
    expect(renderImpact(SOUND_PACKS.wood, 'surface', 2, RATE)).not.toEqual(a);
  });

  it('keeps the classic clatter at 30 ms of noise', () => {
    expect(renderImpact(SOUND_PACKS.classic, 'surface', 0, RATE).length).toBe(
      Math.floor(RATE * 0.03),
    );
  });

  it('rings longer for glass than for felt', () => {
    expect(
      renderImpact(SOUND_PACKS.glass, 'surface', 0, RATE).length,
    ).toBeGreaterThan(
      renderImpact(SOUND_PACKS.felt, 'surface', 0, RATE).length * 5,
    );
  });
});

describe('renderCue', () => {
  it('is finite and peaks at 1 for every cue', () => {
    for (const cue of ['max', 'min', 'rare'] as const) {
      const samples = renderCue(cueNotes(cue), RATE);
      expect(samples.every(Number.isFinite)).toBe(true);
      expect(peak(samples)).toBeCloseTo(1, 5);
      // A soft attack: no click at the very start.
      expect(Math.abs(samples[0])).toBeLessThan(0.01);
    }
  });
});

describe('dsp helpers', () => {
  it('seeded draws stay in [0, 1) and repeat per seed', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const a = seeded(seed);
        const b = seeded(seed);
        for (let i = 0; i < 20; i++) {
          const x = a();
          expect(x).toBeGreaterThanOrEqual(0);
          expect(x).toBeLessThan(1);
          expect(b()).toBe(x);
        }
      }),
    );
  });

  it('a low-pass keeps a low tone and damps a high one', () => {
    const tone = (frequency: number) =>
      Float32Array.from({ length: RATE / 10 }, (_, i) =>
        Math.sin((2 * Math.PI * frequency * i) / RATE),
      );
    const low = biquad(tone(200), 'lowpass', 1000, 0.7, RATE);
    const high = biquad(tone(10000), 'lowpass', 1000, 0.7, RATE);
    expect(peak(low.subarray(1000))).toBeGreaterThan(0.9);
    expect(peak(high.subarray(1000))).toBeLessThan(0.05);
  });
});

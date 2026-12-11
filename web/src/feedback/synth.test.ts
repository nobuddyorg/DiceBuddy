import { createHash } from 'node:crypto';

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

/** Every sample, rounded so the digest does not hang on the last bit. */
const digest = (samples: Iterable<number>) =>
  createHash('sha256')
    .update(Array.from(samples, (x) => x.toPrecision(6)).join(' '))
    .digest('hex')
    .slice(0, 16);

/** A fixed burst of noise to filter. */
const noise = (length: number) => {
  const random = seeded(7);
  return Float32Array.from({ length }, () => random() * 2 - 1);
};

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
    expect(modal).toEqual([
      'wood',
      'felt',
      'glass',
      'metal',
      'stone',
      'bone',
      'abyss',
      'surf',
      'clay',
      'chrome',
      'crystal',
    ]);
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

  it('colour each surface and bounce each die as tuned', () => {
    const tuning = Object.fromEntries(
      SOUND_PACK_IDS.map((id) => {
        const pack = SOUND_PACKS[id];
        return [id, [pack.modes.length, pack.surface.filter, pack.bounce]];
      }),
    );
    const bounce = (
      restitution: number,
      firstGap: number,
      maxBounces: number,
      minVelocity: number,
    ) => ({ restitution, firstGap, maxBounces, minVelocity });
    expect(tuning).toEqual({
      classic: [0, 'bandpass', bounce(0.55, 0.085, 3, 0.2)],
      wood: [4, 'bandpass', bounce(0.5, 0.1, 5, 0.08)],
      felt: [3, 'lowpass', bounce(0.32, 0.07, 3, 0.12)],
      glass: [4, 'highpass', bounce(0.62, 0.11, 6, 0.08)],
      metal: [4, 'bandpass', bounce(0.42, 0.08, 5, 0.08)],
      stone: [4, 'bandpass', bounce(0.36, 0.075, 4, 0.1)],
      bone: [4, 'bandpass', bounce(0.46, 0.085, 5, 0.09)],
      abyss: [4, 'lowpass', bounce(0.3, 0.09, 3, 0.12)],
      surf: [4, 'bandpass', bounce(0.4, 0.08, 4, 0.1)],
      clay: [4, 'highpass', bounce(0.34, 0.07, 4, 0.1)],
      chrome: [4, 'highpass', bounce(0.52, 0.09, 5, 0.08)],
      crystal: [5, 'highpass', bounce(0.58, 0.1, 5, 0.09)],
      // Nothing to hear, but the bounces still pace the haptics.
      silent: [0, 'bandpass', bounce(0.5, 0.09, 4, 0.1)],
    });
    expect(SOUND_PACKS.silent.surface).toEqual({
      filter: 'bandpass',
      frequency: 1000,
      q: 1,
      decay: 0.01,
      gain: 0,
    });
  });

  it('leave out a mode right at Nyquist, keep one just under it', () => {
    // Metal's fundamental is 3100 Hz: at 6200 Hz it sits exactly on Nyquist.
    expect(modalFrequencies(SOUND_PACKS.metal, 1, 6200)).toEqual([]);
    expect(modalFrequencies(SOUND_PACKS.metal, 1, 6202)).toEqual([
      { frequency: 3100, decay: 0.3, gain: 1 },
    ]);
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

describe('renderImpact, exactly', () => {
  it('renders every take of every pack as tuned, at the usual rate and at one that drops the highest modes', () => {
    const rendered = Object.fromEntries(
      SOUND_PACK_IDS.filter((id) => id !== 'silent').map((id) => {
        const takes: number[] = [];
        for (const contact of ['surface', 'die'] as const)
          for (let variant = 0; variant < VARIANTS; variant++)
            for (const rate of [RATE, 22050])
              takes.push(
                ...renderImpact(SOUND_PACKS[id], contact, variant, rate),
              );
        return [id, digest(takes)];
      }),
    );
    expect(rendered).toEqual({
      abyss: 'ac6fa97bb146829f',
      bone: '4b64fa5c4374a83f',
      chrome: '2000969fc1f88259',
      classic: '75fb6904fbe6fcdc',
      clay: '54f648e0c0de92a1',
      felt: 'b71e733d5323f952',
      glass: '93e290c80c229470',
      metal: 'ee90dbda9f358d3a',
      stone: 'd4d7e208e2847cf6',
      surf: '8021faf63eec4c60',
      wood: '897ec777bc135db3',
      crystal: '33d05607d9552040',
    });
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

  it('renders every cue as tuned, at the usual rate and at one that drops the upper partials', () => {
    const rendered = Object.fromEntries(
      (['max', 'min', 'rare'] as const).flatMap((cue) =>
        [RATE, 8000].map((rate) => [
          `${cue}:${rate}`,
          digest(renderCue(cueNotes(cue), rate)),
        ]),
      ),
    );
    expect(rendered).toEqual({
      'max:48000': '43a1b80d814fdffc',
      'max:8000': '505104932a7bdab5',
      'min:48000': 'ef71182288f89357',
      'min:8000': '831d59cdd8fc5dc4',
      'rare:48000': '4a082a57e4766ef9',
      'rare:8000': 'de835550c197ddb3',
    });
  });

  it('lasts 1.2 s past its last note, at any order of the notes', () => {
    const notes = [
      { time: 0.3, frequency: 440, gain: 1 },
      { time: 0, frequency: 660, gain: 1 },
    ];
    expect(renderCue(notes, 1000).length).toBe(1500);
  });

  it('leaves out a partial right at Nyquist', () => {
    // 1000 Hz at 2000 Hz sampling sits on Nyquist; its overtones lie above it.
    const samples = renderCue([{ time: 0, frequency: 1000, gain: 1 }], 2000);
    expect(samples).toHaveLength(2400);
    expect(peak(samples)).toBe(0);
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

  it('seeded draws the mulberry32 sequence', () => {
    const random = seeded(1);
    expect([random(), random(), random()]).toEqual([
      0.6270739405881613, 0.002735721180215478, 0.5274470399599522,
    ]);
  });

  it('filters the same noise the same way as before, for each kind', () => {
    const filtered = Object.fromEntries(
      (['lowpass', 'bandpass', 'highpass'] as const).map((kind) => [
        kind,
        digest(biquad(noise(500), kind, 3000, 2, RATE)),
      ]),
    );
    expect(filtered).toEqual({
      lowpass: 'ae4fbb38b98ca067',
      bandpass: '6c4e1a1232394146',
      highpass: 'cbd29b6b632fa408',
    });
  });

  it('caps the filter frequency at 0.45 of the sample rate', () => {
    for (const kind of ['lowpass', 'bandpass', 'highpass'] as const)
      expect(biquad(noise(200), kind, 30000, 0.7, RATE)).toEqual(
        biquad(noise(200), kind, 21600, 0.7, RATE),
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

// The synths: each turns a pack (plain data) into the samples of one impact, computed on the device. The modal synth
// sums a few damped sinusoids – the die's resonances, at the material's frequency ratios and damping – over a burst
// of noise filtered the way the surface colours it. Rendered once per pack, contact and take, then replayed with a
// per-die pitch, speed-dependent brightness, level and pan (sound.ts). Pure: no Web Audio here.

import { modalFrequencies, type SoundPack, type SynthId } from './packs';
import type { Contact, CueNote } from './plan';

/** A small deterministic generator (mulberry32), so a take sounds the same every time it is rendered. */
export function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type FilterKind = 'lowpass' | 'bandpass' | 'highpass';

/** Filters `samples` in place with an RBJ-cookbook biquad. */
export function biquad(
  samples: Float32Array<ArrayBuffer>,
  kind: FilterKind,
  frequency: number,
  q: number,
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const w = (2 * Math.PI * Math.min(frequency, sampleRate * 0.45)) / sampleRate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  let b0: number, b1: number, b2: number;
  if (kind === 'lowpass') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else if (kind === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (const [i, x] of samples.entries()) {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    samples[i] = y;
  }
  return samples;
}

/** Scales to a peak of `peak`; silence stays silence. */
function normalize(
  samples: Float32Array<ArrayBuffer>,
  peak = 1,
): Float32Array<ArrayBuffer> {
  let max = 0;
  for (const sample of samples) max = Math.max(max, Math.abs(sample));
  if (max > 0) for (const i of samples.keys()) samples[i] *= peak / max;
  return samples;
}

/** The longest take (s): glass and metal ring on, but a dice roll is not a gong. */
export const MAX_TAKE_SECONDS = 1.2;

/** Damped sinusoids plus surface noise: the modal synth. */
function modalImpact(
  pack: SoundPack,
  contact: Contact,
  variant: number,
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const random = seeded(
    0x9e3779b1 ^ (variant * 7919 + (contact === 'die' ? 13 : 0)),
  );
  // Die against die: a small, hard contact excites the higher modes and rings shorter, with hardly any surface noise.
  const pitch = contact === 'die' ? 1.6 : 1;
  const modes = modalFrequencies(pack, pitch, sampleRate).map((mode) => ({
    ...mode,
    decay: contact === 'die' ? mode.decay * 0.5 : mode.decay,
    // Each take strikes the die at a slightly different spot: the modes are excited a little unevenly.
    gain: mode.gain * (0.75 + 0.5 * random()),
    // And the material is never quite uniform.
    frequency: mode.frequency * (1 + (random() * 2 - 1) * 0.01),
  }));
  const ring = modes.reduce(
    (longest, mode) => Math.max(longest, mode.decay),
    0,
  );
  const seconds = Math.min(
    MAX_TAKE_SECONDS,
    Math.max(ring, pack.surface.decay) * 6 + 0.005,
  );
  const length = Math.max(1, Math.ceil(seconds * sampleRate));
  const noise = new Float32Array(length);
  const noiseGain = pack.surface.gain * (contact === 'die' ? 0.25 : 1);
  for (const i of noise.keys())
    noise[i] =
      (random() * 2 - 1) * Math.exp(-i / (pack.surface.decay * sampleRate));
  biquad(
    noise,
    contact === 'die' ? 'highpass' : pack.surface.filter,
    pack.surface.frequency * (contact === 'die' ? 1.5 : 1),
    pack.surface.q,
    sampleRate,
  );
  normalize(noise, noiseGain);
  const out = noise;
  for (const mode of modes) {
    const omega = (2 * Math.PI * mode.frequency) / sampleRate;
    const damping = Math.exp(-1 / (mode.decay * sampleRate));
    let envelope = mode.gain;
    for (const i of out.keys()) {
      out[i] += envelope * Math.sin(omega * i);
      envelope *= damping;
    }
  }
  // The last few milliseconds fade out, so a truncated ring does not click.
  const fade = Math.min(length, Math.round(0.005 * sampleRate));
  // Stryker disable next-line EqualityOperator: one step more scales a sample by fade / fade, which is 1.
  for (let i = 0; i < fade; i++) out[length - 1 - i] *= i / fade;
  return normalize(out);
}

/** DiceBuddy's first sound: 30 ms of noise with a cubic fade, through the pack's surface filter (a band-pass). */
function classicImpact(
  pack: SoundPack,
  contact: Contact,
  variant: number,
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const random = seeded(0x51ed270b ^ (variant * 104729));
  const length = Math.max(1, Math.floor(sampleRate * 0.03));
  const samples = new Float32Array(length);
  for (const i of samples.keys())
    samples[i] = (random() * 2 - 1) * (1 - i / length) ** 3;
  biquad(
    samples,
    pack.surface.filter,
    pack.surface.frequency * (contact === 'die' ? 1.3 : 1),
    pack.surface.q,
    sampleRate,
  );
  return normalize(samples);
}

export type Synth = (
  pack: SoundPack,
  contact: Contact,
  variant: number,
  sampleRate: number,
) => Float32Array<ArrayBuffer>;

/** One synth per kind of pack; a world skin with a sound of its own adds one here. */
export const SYNTH_FUNCTIONS: Readonly<Record<SynthId, Synth>> = {
  modal: modalImpact,
  classic: classicImpact,
  silent: () => new Float32Array(0),
};

/** The samples of one impact of a pack. Empty for a silent pack. */
export function renderImpact(
  pack: SoundPack,
  contact: Contact,
  variant: number,
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  return SYNTH_FUNCTIONS[pack.synth](pack, contact, variant, sampleRate);
}

/** Bell partials of a cue note (a small struck bar: 1 : 2.76 : 5.4), with a 5 ms attack so it does not click in. */
const CUE_PARTIALS = [
  { ratio: 1, decay: 0.45, gain: 1 },
  { ratio: 2.756, decay: 0.18, gain: 0.25 },
  { ratio: 5.404, decay: 0.07, gain: 0.1 },
];

/** The samples of a result cue: its notes, mixed. */
export function renderCue(
  notes: readonly CueNote[],
  sampleRate: number,
): Float32Array<ArrayBuffer> {
  const seconds = Math.max(...notes.map((note) => note.time)) + 1.2;
  const out = new Float32Array(Math.ceil(seconds * sampleRate));
  const attack = 0.005 * sampleRate;
  for (const note of notes) {
    // The note's part of the cue, from its start to the end.
    const tail = out.subarray(Math.round(note.time * sampleRate));
    for (const partial of CUE_PARTIALS) {
      const frequency = note.frequency * partial.ratio;
      if (frequency >= sampleRate / 2) continue;
      const omega = (2 * Math.PI * frequency) / sampleRate;
      const damping = Math.exp(-1 / (partial.decay * sampleRate));
      let envelope = partial.gain * note.gain;
      for (const i of tail.keys()) {
        tail[i] += envelope * Math.min(1, i / attack) * Math.sin(omega * i);
        envelope *= damping;
      }
    }
  }
  return normalize(out);
}

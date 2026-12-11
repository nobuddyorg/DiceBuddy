// Sound packs: plain, serialisable presets. Each names the synth that turns it into sound (synth.ts) and carries the
// physics that synth and the bounce planner (plan.ts) read. A world skin adds its own pack here: data, and at most a
// new synth. Nothing here touches the Web Audio API, so it is the same in tests, on the server and in the browser.

/** One resonance of a die or a surface: a damped sinusoid at `ratio` × the pack's fundamental. */
export interface ModalMode {
  /** Frequency as a multiple of the fundamental. Real materials are inharmonic: a free wooden bar rings at 1 : 2.76 : 5.40. */
  readonly ratio: number;
  /** Time (s) for the mode to fall to 1/e. Damping is the material's fingerprint: felt kills it, glass and metal keep it. */
  readonly decay: number;
  /** Relative amplitude. */
  readonly gain: number;
}

/** The impact transient: a short burst of noise, coloured by the surface the die lands on. */
export interface SurfaceNoise {
  readonly filter: 'lowpass' | 'bandpass' | 'highpass';
  /** Filter centre or corner (Hz). */
  readonly frequency: number;
  readonly q: number;
  /** Time (s) for the burst to fall to 1/e. */
  readonly decay: number;
  readonly gain: number;
}

/** How a die bounces: each bounce leaves `restitution` of the speed, so the gaps shrink geometrically, like a real drop. */
export interface BounceModel {
  /** Speed kept per bounce, 0–1. Felt swallows the bounce, glass gives it back. */
  readonly restitution: number;
  /** Seconds between the first and the second impact at full speed. */
  readonly firstGap: number;
  /** At most this many impacts per die. */
  readonly maxBounces: number;
  /** A bounce slower than this (0–1) is not heard. */
  readonly minVelocity: number;
}

/** The synths there are; a pack names one. `classic` is the noise-burst clatter DiceBuddy started with. */
export const SYNTHS = ['modal', 'classic', 'silent'] as const;
export type SynthId = (typeof SYNTHS)[number];

export interface SoundPack {
  readonly id: string;
  readonly synth: SynthId;
  /** Lowest mode (Hz) of a die of this material at rest pitch. */
  readonly fundamental: number;
  /** Die resonances. */
  readonly modes: readonly ModalMode[];
  /** Per-die pitch spread, ±fraction: no two dice are cut quite alike. */
  readonly spread: number;
  readonly surface: SurfaceNoise;
  readonly bounce: BounceModel;
  /** Low-pass corner (Hz) of a full-speed impact; slower ones sound duller (see synth.ts). */
  readonly brightness: number;
  /** Overall level of the pack, so the packs sit at about the same loudness. */
  readonly gain: number;
}

/** The packs the app ships, in the order the picker shows them. */
export const SOUND_PACK_IDS = [
  'classic',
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
  'silent',
] as const;
export type SoundPackId = (typeof SOUND_PACK_IDS)[number];

/** Today's sound stays the first-visit sound. */
export const DEFAULT_SOUND_PACK: SoundPackId = 'classic';

const defaultBounce: BounceModel = {
  restitution: 0.5,
  firstGap: 0.09,
  maxBounces: 4,
  minVelocity: 0.1,
};

export const SOUND_PACKS: Readonly<Record<SoundPackId, SoundPack>> = {
  // The original clatter: band-passed noise clicks, two or three per die. No resonances.
  classic: {
    id: 'classic',
    synth: 'classic',
    fundamental: 2400,
    modes: [],
    spread: 0.3,
    surface: {
      filter: 'bandpass',
      frequency: 2600,
      q: 3,
      decay: 0.008,
      gain: 1,
    },
    bounce: {
      restitution: 0.55,
      firstGap: 0.085,
      maxBounces: 3,
      minVelocity: 0.2,
    },
    brightness: 9000,
    gain: 0.21,
  },
  // Resin dice on a wooden table: a hollow knock (the board, free-bar ratios 1 : 2.76 : 5.40) under the die's click.
  wood: {
    id: 'wood',
    synth: 'modal',
    fundamental: 380,
    modes: [
      { ratio: 1, decay: 0.045, gain: 1 },
      { ratio: 2.756, decay: 0.028, gain: 0.55 },
      { ratio: 5.404, decay: 0.016, gain: 0.3 },
      { ratio: 9.8, decay: 0.008, gain: 0.35 },
    ],
    spread: 0.07,
    surface: {
      filter: 'bandpass',
      frequency: 1900,
      q: 1.2,
      decay: 0.006,
      gain: 0.7,
    },
    bounce: {
      restitution: 0.5,
      firstGap: 0.1,
      maxBounces: 5,
      minVelocity: 0.08,
    },
    brightness: 7000,
    gain: 0.32,
  },
  // A felt-lined tray: the cloth soaks up the ring and most of the bounce. Soft, low thuds; the quietest pack.
  felt: {
    id: 'felt',
    synth: 'modal',
    fundamental: 170,
    modes: [
      { ratio: 1, decay: 0.018, gain: 1 },
      { ratio: 2.3, decay: 0.01, gain: 0.4 },
      { ratio: 4.1, decay: 0.006, gain: 0.15 },
    ],
    spread: 0.05,
    surface: {
      filter: 'lowpass',
      frequency: 700,
      q: 0.7,
      decay: 0.01,
      gain: 0.8,
    },
    bounce: {
      restitution: 0.32,
      firstGap: 0.07,
      maxBounces: 3,
      minVelocity: 0.12,
    },
    brightness: 1800,
    gain: 0.32,
  },
  // Glass dice on glass: bright, inharmonic plate modes that ring on, little noise.
  glass: {
    id: 'glass',
    synth: 'modal',
    fundamental: 2350,
    modes: [
      { ratio: 1, decay: 0.24, gain: 1 },
      { ratio: 2.32, decay: 0.16, gain: 0.5 },
      { ratio: 4.25, decay: 0.09, gain: 0.28 },
      { ratio: 6.63, decay: 0.05, gain: 0.15 },
    ],
    spread: 0.05,
    surface: {
      filter: 'highpass',
      frequency: 4500,
      q: 0.7,
      decay: 0.003,
      gain: 0.35,
    },
    bounce: {
      restitution: 0.62,
      firstGap: 0.11,
      maxBounces: 6,
      minVelocity: 0.08,
    },
    brightness: 14000,
    gain: 0.19,
  },
  // Metal dice: dense, so they hit hard and bounce little; a cube of steel rings in closely spaced, long modes.
  metal: {
    id: 'metal',
    synth: 'modal',
    fundamental: 3100,
    modes: [
      { ratio: 1, decay: 0.3, gain: 1 },
      { ratio: 1.47, decay: 0.26, gain: 0.7 },
      { ratio: 2.09, decay: 0.18, gain: 0.45 },
      { ratio: 2.56, decay: 0.12, gain: 0.3 },
    ],
    spread: 0.04,
    surface: {
      filter: 'bandpass',
      frequency: 3000,
      q: 0.9,
      decay: 0.004,
      gain: 0.5,
    },
    bounce: {
      restitution: 0.42,
      firstGap: 0.08,
      maxBounces: 5,
      minVelocity: 0.08,
    },
    brightness: 12000,
    gain: 0.19,
  },
  // Stone on stone, for the dwarves: heavy and dull, a gritty contact and a short, low knock that barely bounces.
  stone: {
    id: 'stone',
    synth: 'modal',
    fundamental: 720,
    modes: [
      { ratio: 1, decay: 0.035, gain: 1 },
      { ratio: 1.58, decay: 0.025, gain: 0.6 },
      { ratio: 2.24, decay: 0.018, gain: 0.4 },
      { ratio: 3.1, decay: 0.01, gain: 0.25 },
    ],
    spread: 0.06,
    surface: {
      filter: 'bandpass',
      frequency: 1300,
      q: 0.8,
      decay: 0.012,
      gain: 0.9,
    },
    bounce: {
      restitution: 0.36,
      firstGap: 0.075,
      maxBounces: 4,
      minVelocity: 0.1,
    },
    brightness: 5000,
    gain: 0.3,
  },
  // Dragon-bone dice on a hoard, for the dragon world: a dry, hollow clack with short, bright modes and a lively bounce.
  bone: {
    id: 'bone',
    synth: 'modal',
    fundamental: 1650,
    modes: [
      { ratio: 1, decay: 0.03, gain: 1 },
      { ratio: 2.13, decay: 0.02, gain: 0.55 },
      { ratio: 3.47, decay: 0.012, gain: 0.35 },
      { ratio: 5.2, decay: 0.007, gain: 0.2 },
    ],
    spread: 0.08,
    surface: {
      filter: 'bandpass',
      frequency: 2200,
      q: 1.4,
      decay: 0.005,
      gain: 0.75,
    },
    bounce: {
      restitution: 0.46,
      firstGap: 0.085,
      maxBounces: 5,
      minVelocity: 0.09,
    },
    brightness: 9000,
    gain: 0.27,
  },
  // Something sunk in deep water, for the cosmic-horror world: a low, muffled thud that keeps on resonating below.
  abyss: {
    id: 'abyss',
    synth: 'modal',
    fundamental: 140,
    modes: [
      { ratio: 1, decay: 0.22, gain: 1 },
      { ratio: 1.43, decay: 0.16, gain: 0.5 },
      { ratio: 2.71, decay: 0.08, gain: 0.25 },
      { ratio: 4.9, decay: 0.03, gain: 0.12 },
    ],
    spread: 0.09,
    surface: {
      filter: 'lowpass',
      frequency: 500,
      q: 1.8,
      decay: 0.02,
      gain: 0.9,
    },
    bounce: {
      restitution: 0.3,
      firstGap: 0.09,
      maxBounces: 3,
      minVelocity: 0.12,
    },
    brightness: 1400,
    gain: 0.34,
  },
  // Pearl dice on wet sand, for the ocean world: a glassy, watery ring over the hush of foam, the bounce soaked up.
  surf: {
    id: 'surf',
    synth: 'modal',
    fundamental: 1180,
    modes: [
      { ratio: 1, decay: 0.12, gain: 1 },
      { ratio: 2.41, decay: 0.08, gain: 0.45 },
      { ratio: 3.93, decay: 0.05, gain: 0.25 },
      { ratio: 6.07, decay: 0.025, gain: 0.12 },
    ],
    spread: 0.07,
    surface: {
      filter: 'bandpass',
      frequency: 850,
      q: 0.6,
      decay: 0.03,
      gain: 0.65,
    },
    bounce: {
      restitution: 0.4,
      firstGap: 0.08,
      maxBounces: 4,
      minVelocity: 0.1,
    },
    brightness: 6000,
    gain: 0.25,
  },
  // Fired clay on sandstone, for the desert world: a dry, short tock, a hiss of sand under it, and a low, dead bounce.
  clay: {
    id: 'clay',
    synth: 'modal',
    fundamental: 940,
    modes: [
      { ratio: 1, decay: 0.022, gain: 1 },
      { ratio: 1.87, decay: 0.015, gain: 0.5 },
      { ratio: 3.26, decay: 0.009, gain: 0.3 },
      { ratio: 4.71, decay: 0.005, gain: 0.18 },
    ],
    spread: 0.07,
    surface: {
      filter: 'highpass',
      frequency: 2600,
      q: 0.6,
      decay: 0.016,
      gain: 0.85,
    },
    bounce: {
      restitution: 0.34,
      firstGap: 0.07,
      maxBounces: 4,
      minVelocity: 0.1,
    },
    brightness: 6000,
    gain: 0.3,
  },
  // Chrome dice on a circuit board, for the cyberpunk world: a crisp tick, then a short electronic blip, its partials
  // a fifth and an octave over the fundamental, like a synthesiser's rather than a material's.
  chrome: {
    id: 'chrome',
    synth: 'modal',
    fundamental: 1900,
    modes: [
      { ratio: 1, decay: 0.05, gain: 1 },
      { ratio: 1.5, decay: 0.04, gain: 0.6 },
      { ratio: 2.01, decay: 0.03, gain: 0.45 },
      { ratio: 3.97, decay: 0.015, gain: 0.25 },
    ],
    spread: 0.06,
    surface: {
      filter: 'highpass',
      frequency: 5200,
      q: 0.9,
      decay: 0.002,
      gain: 0.55,
    },
    bounce: {
      restitution: 0.52,
      firstGap: 0.09,
      maxBounces: 5,
      minVelocity: 0.08,
    },
    brightness: 12000,
    gain: 0.2,
  },
  // Crystal dice on a star chart, for the arcane world: a clear chime, a small bell's partials (minor third, fifth and
  // octave over its hum) ringing on, and a light bounce.
  crystal: {
    id: 'crystal',
    synth: 'modal',
    fundamental: 1320,
    modes: [
      { ratio: 1, decay: 0.42, gain: 1 },
      { ratio: 1.19, decay: 0.3, gain: 0.35 },
      { ratio: 1.5, decay: 0.24, gain: 0.3 },
      { ratio: 2, decay: 0.2, gain: 0.5 },
      { ratio: 2.66, decay: 0.12, gain: 0.25 },
    ],
    spread: 0.06,
    surface: {
      filter: 'highpass',
      frequency: 3800,
      q: 0.8,
      decay: 0.004,
      gain: 0.3,
    },
    bounce: {
      restitution: 0.58,
      firstGap: 0.1,
      maxBounces: 5,
      minVelocity: 0.09,
    },
    brightness: 12000,
    gain: 0.18,
  },
  // Nothing to hear; the bounce model still paces the haptics.
  silent: {
    id: 'silent',
    synth: 'silent',
    fundamental: 1000,
    modes: [],
    spread: 0,
    surface: {
      filter: 'bandpass',
      frequency: 1000,
      q: 1,
      decay: 0.01,
      gain: 0,
    },
    bounce: defaultBounce,
    brightness: 1000,
    gain: 0,
  },
};

export function isSoundPackId(value: unknown): value is SoundPackId {
  // includes() matches by identity, so only one of the id strings passes.
  return (SOUND_PACK_IDS as readonly unknown[]).includes(value);
}

/** The pack with this id; an unknown id (a pack of a later version, a typo) gets the default. */
export function soundPack(id: string): SoundPack {
  return SOUND_PACKS[isSoundPackId(id) ? id : DEFAULT_SOUND_PACK];
}

/** The pack's resonances in Hz at the given pitch factor, those at or above Nyquist left out (they would alias). */
export function modalFrequencies(
  pack: SoundPack,
  pitch = 1,
  sampleRate = 48000,
): { frequency: number; decay: number; gain: number }[] {
  return pack.modes
    .map((mode) => ({
      frequency: pack.fundamental * mode.ratio * pitch,
      // A higher-pitched (smaller) die also rings a little shorter.
      decay: mode.decay / pitch,
      gain: mode.gain,
    }))
    .filter((mode) => mode.frequency < sampleRate / 2);
}

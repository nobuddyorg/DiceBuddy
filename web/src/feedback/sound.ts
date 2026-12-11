// The sound engine: one shared AudioContext, every sound synthesised on the device (synth.ts); no audio files, nothing
// fetched. A roll is planned as plain data (plan.ts) and scheduled ahead on the audio clock, each impact a replayed
// take through its own pitch, brightness, level and pan, all into one volume and a limiter, so a big handful never
// clips. The context is resumed only from a user gesture, and nothing plays while the tab is hidden.

import {
  DEFAULT_SOUND_PACK,
  soundPack,
  type SoundPack,
  type SoundPackId,
} from './packs';
import {
  cueNotes,
  hapticPattern,
  rollPlan,
  type Contact,
  type Random,
  type ResultCue,
  type RollPlan,
} from './plan';
import { renderCue, renderImpact } from './synth';

/** The part of an AudioContext the engine uses, so tests can hand in a stand-in. */
export type AudioContextLike = Pick<
  BaseAudioContext,
  | 'currentTime'
  | 'sampleRate'
  | 'state'
  | 'destination'
  | 'createBuffer'
  | 'createBufferSource'
  | 'createBiquadFilter'
  | 'createGain'
  | 'createDynamicsCompressor'
> & {
  createStereoPanner?: BaseAudioContext['createStereoPanner'];
  /** Only an AudioContext has it (an offline one does not): a roll clip records the sound through it. */
  createMediaStreamDestination?: AudioContext['createMediaStreamDestination'];
  resume?: () => Promise<void>;
};

/** A copy of what the engine plays, as a stream (a roll clip's sound track); `stop` ends the copy. */
export interface SoundCapture {
  readonly stream: MediaStream;
  stop(): void;
}

/** Where the engine lives: injected, so it runs in tests and the WAV renderer as it does in the page. */
export interface SoundEnvironment {
  createContext(): AudioContextLike | undefined;
  /** True while the page is hidden: then nothing plays. */
  hidden(): boolean;
  /** True inside a user gesture (a tap, a key): only then may a suspended context be resumed. */
  gestureActive(): boolean;
  /** Calls `listener` on every user gesture, so the context resumes on the first tap even when a shake rolled. */
  onGesture?(listener: () => void): void;
  random: Random;
}

export interface SoundConfig {
  readonly enabled: boolean;
  readonly pack: SoundPackId;
  /** 0–1. */
  readonly volume: number;
}

export const DEFAULT_VOLUME = 0.8;

/** Voices sounding at once, beyond which a new impact is skipped: a 3D table calling per collision cannot pile up. */
export const MAX_ACTIVE_VOICES = 48;

/** One impact, as a 3D dice table would report a collision. `velocity` 0–1, `pan` −1 (left) to 1 (right). */
export interface ImpactInput {
  /** The pack whose material is heard; the configured pack when left out. */
  readonly material?: SoundPackId;
  readonly velocity: number;
  readonly pan?: number;
  readonly contact?: Contact;
  /** Pitch factor (around 1). */
  readonly pitch?: number;
  /** Seconds from now. */
  readonly delay?: number;
}

const clamp = (value: number, low: number, high: number) =>
  Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : low;

export function createSoundEngine(environment: SoundEnvironment) {
  let context: AudioContextLike | undefined;
  let bus: GainNode | undefined;
  let limiter: DynamicsCompressorNode | undefined;
  let config: SoundConfig = {
    enabled: true,
    pack: DEFAULT_SOUND_PACK,
    volume: DEFAULT_VOLUME,
  };
  let active = 0;
  const takes = new Map<string, AudioBuffer | null>();
  const cues = new Map<ResultCue, AudioBuffer>();
  let listening = false;

  function resume(audio: AudioContextLike): void {
    if (audio.state === 'suspended' && environment.gestureActive())
      void audio.resume?.().catch(() => undefined);
  }

  /** The shared context and its output chain (volume → limiter → speakers), made on first use. */
  function ready(): AudioContextLike | undefined {
    if (environment.hidden()) return undefined;
    if (!context) {
      // Not before the first gesture: a context made earlier only sits suspended.
      if (!environment.gestureActive()) return undefined;
      context = environment.createContext();
      if (!context) return undefined;
      limiter = context.createDynamicsCompressor();
      // A limiter, not a compressor: it only catches the peaks of many dice landing at once.
      limiter.threshold.value = -6;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      bus = context.createGain();
      bus.gain.value = config.volume;
      bus.connect(limiter).connect(context.destination);
    }
    const audio = context;
    if (!listening && environment.onGesture) {
      listening = true;
      environment.onGesture(() => resume(audio));
    }
    resume(audio);
    // Suspended and no gesture to resume it: sounds scheduled now would all burst out on the next tap.
    return context.state === 'running' || environment.gestureActive()
      ? context
      : undefined;
  }

  function take(
    audio: AudioContextLike,
    pack: SoundPack,
    contact: Contact,
    variant: number,
  ): AudioBuffer | null {
    const key = `${pack.id}:${contact}:${variant}`;
    let buffer = takes.get(key);
    if (buffer === undefined) {
      const samples = renderImpact(pack, contact, variant, audio.sampleRate);
      buffer =
        samples.length === 0
          ? null
          : audio.createBuffer(1, samples.length, audio.sampleRate);
      buffer?.copyToChannel(samples, 0);
      takes.set(key, buffer);
    }
    return buffer;
  }

  /** Schedules one impact at `when` on the audio clock. */
  function schedule(
    audio: AudioContextLike,
    pack: SoundPack,
    impact: {
      velocity: number;
      pan: number;
      pitch: number;
      contact: Contact;
      variant: number;
    },
    level: number,
    when: number,
    output: AudioNode | undefined = bus,
  ): boolean {
    if (!output || active >= MAX_ACTIVE_VOICES) return false;
    const buffer = take(audio, pack, impact.contact, impact.variant);
    if (!buffer) return false;
    const velocity = clamp(impact.velocity, 0, 1);
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = clamp(impact.pitch, 0.5, 2);
    // A soft hit excites fewer high partials: slower impacts are darker, not only quieter.
    const tone = audio.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = Math.min(
      pack.brightness * (0.3 + 0.7 * velocity ** 0.7),
      audio.sampleRate * 0.45,
    );
    tone.Q.value = 0.5;
    const gain = audio.createGain();
    gain.gain.value = pack.gain * level * velocity ** 1.5;
    let chain = source.connect(tone).connect(gain);
    if (audio.createStereoPanner) {
      const panner = audio.createStereoPanner();
      panner.pan.value = clamp(impact.pan, -1, 1);
      chain = chain.connect(panner);
    }
    chain.connect(output);
    active++;
    source.onended = () => {
      active--;
      source.disconnect();
    };
    source.start(when);
    return true;
  }

  return {
    configure(next: Partial<SoundConfig>): void {
      config = {
        ...config,
        ...next,
        volume: clamp(next.volume ?? config.volume, 0, 1),
      };
      // The bus is made right after the context: where there is one, there is the other.
      bus?.gain.setTargetAtTime(config.volume, context!.currentTime, 0.02);
    },

    get config(): SoundConfig {
      return config;
    },

    /** Call from a tap or key handler: makes or resumes the context, so the next sound is heard. */
    unlock(): void {
      ready();
    },

    /**
     * One impact, now (or `delay` seconds from now): the stable entry point for a physics-driven table that knows
     * when, where and how hard each die lands. Silent while sound is off or the tab is hidden.
     */
    playImpact(input: ImpactInput): boolean {
      if (!config.enabled) return false;
      const audio = ready();
      if (!audio) return false;
      const pack = soundPack(input.material ?? config.pack);
      return schedule(
        audio,
        pack,
        {
          velocity: input.velocity,
          pan: input.pan ?? 0,
          pitch: input.pitch ?? 1,
          contact: input.contact ?? 'surface',
          variant: Math.floor(environment.random() * 3),
        },
        1,
        audio.currentTime + 0.005 + Math.max(0, input.delay ?? 0),
      );
    },

    /**
     * Impacts timed ahead (the 3D dice touching down), through an output of their own: the returned function silences
     * those not heard yet, for when the throw is skipped.
     */
    playImpacts(inputs: readonly ImpactInput[]): () => void {
      const silence = () => undefined;
      if (!config.enabled || inputs.length === 0) return silence;
      const audio = ready();
      if (!audio || !bus) return silence;
      const output = audio.createGain();
      output.connect(bus);
      const start = audio.currentTime + 0.005;
      for (const input of inputs)
        schedule(
          audio,
          soundPack(input.material ?? config.pack),
          {
            velocity: input.velocity,
            pan: input.pan ?? 0,
            pitch: input.pitch ?? 1,
            contact: input.contact ?? 'surface',
            variant: Math.floor(environment.random() * 3),
          },
          1,
          start + Math.max(0, input.delay ?? 0),
          output,
        );
      return () => output.disconnect();
    },

    /**
     * Everything played from now on, copied into a stream as well as to the speakers, for a roll clip's sound track.
     * Undefined while sound is off, before the first gesture, or where the browser cannot make a stream of it.
     */
    capture(): SoundCapture | undefined {
      if (!config.enabled) return undefined;
      const audio = ready();
      if (!audio?.createMediaStreamDestination) return undefined;
      // The limiter is made with the context: where there is one, there is the other.
      const output = limiter!;
      const tap = audio.createMediaStreamDestination();
      output.connect(tap);
      return { stream: tap.stream, stop: () => output.disconnect(tap) };
    },

    /** The clatter of `dice` dice in the configured pack (or `pack`); returns the plan, for haptics and cues. */
    playRoll(dice: number, pack?: SoundPackId): RollPlan {
      const chosen = soundPack(pack ?? config.pack);
      const plan = rollPlan(dice, chosen, environment.random);
      if (!config.enabled || chosen.synth === 'silent') return plan;
      const audio = ready();
      if (!audio) return plan;
      const start = audio.currentTime + 0.01;
      for (const impact of plan.impacts)
        schedule(audio, chosen, impact, plan.level, start + impact.time);
      return plan;
    },

    /** A result cue, `delay` seconds from now. */
    playCue(cue: ResultCue, delay = 0): boolean {
      if (!config.enabled || soundPack(config.pack).synth === 'silent')
        return false;
      const audio = ready();
      if (!audio || !bus) return false;
      let buffer = cues.get(cue);
      if (!buffer) {
        const samples = renderCue(cueNotes(cue), audio.sampleRate);
        buffer = audio.createBuffer(1, samples.length, audio.sampleRate);
        buffer.copyToChannel(samples, 0);
        cues.set(cue, buffer);
      }
      const source = audio.createBufferSource();
      source.buffer = buffer;
      const gain = audio.createGain();
      // Subtle: a cue sits under the clatter's level.
      gain.gain.value = 0.12;
      source.connect(gain).connect(bus);
      source.onended = () => source.disconnect();
      source.start(audio.currentTime + 0.01 + Math.max(0, delay));
      return true;
    },
  };
}

export type SoundEngine = ReturnType<typeof createSoundEngine>;

/** The page's environment: a real AudioContext, the page's visibility, the browser's user activation. */
export function browserEnvironment(): SoundEnvironment {
  return {
    createContext() {
      if (typeof window === 'undefined' || !('AudioContext' in window))
        return undefined;
      try {
        return new AudioContext({ latencyHint: 'interactive' });
      } catch {
        // No audio device, or the browser will not make a context: no sound.
      }
      return undefined;
    },
    hidden: () =>
      typeof document !== 'undefined' && document.visibilityState === 'hidden',
    gestureActive() {
      if (typeof navigator === 'undefined') return false;
      // Browsers without the User Activation API (older Safari): the caller is a tap handler, or resume() just fails.
      return navigator.userActivation?.isActive ?? true;
    },
    onGesture(listener) {
      for (const type of ['pointerdown', 'keydown', 'touchend'])
        window.addEventListener(type, listener, {
          capture: true,
          passive: true,
        });
    },
    random: Math.random,
  };
}

let engine: SoundEngine | undefined;

/** The one engine of the page. */
export function soundEngine(): SoundEngine {
  engine ??= createSoundEngine(browserEnvironment());
  return engine;
}

/** The roll sound of `dice` dice in the configured pack: kept for callers from before the packs. */
export function playRollSound(dice: number): RollPlan {
  return soundEngine().playRoll(dice);
}

/** A copy of the sound to record; see the engine's `capture`. */
export function captureSound(): SoundCapture | undefined {
  return soundEngine().capture();
}

/** One impact; see the engine's `playImpact`. */
export function playImpact(input: ImpactInput): boolean {
  return soundEngine().playImpact(input);
}

/** A die of the 3D throw touching down: seconds after the throw starts, and how hard (1 for the first fall). */
export interface Impact {
  readonly time: number;
  readonly strength: number;
  /** Where on screen, from -1 (left) to 1 (right), for a sound placed in stereo. */
  readonly pan?: number;
  /** The die's finish (the skin's material, such as 'glass' or 'metal'); the sound keeps the chosen pack. */
  readonly material?: string;
}

/** The most touch-downs of one throw that sound, the hardest kept. */
export const MAX_SOUNDED_IMPACTS = 18;

/**
 * The touch-downs to sound, in time order: hits closer than 12 ms merge into one (harder) hit, and at most
 * MAX_SOUNDED_IMPACTS sound, the hardest first, so a handful of dice clatter without a wall of noise.
 */
export function impactPlan(impacts: readonly Impact[]): Impact[] {
  const merged: Impact[] = [];
  for (const hit of [...impacts].sort((a, b) => a.time - b.time)) {
    const last = merged.at(-1);
    if (last && hit.time - last.time < 0.012)
      merged[merged.length - 1] = {
        ...last,
        strength: Math.min(1, last.strength + hit.strength * 0.5),
      };
    else merged.push(hit);
  }
  return merged
    .sort((a, b) => b.strength - a.strength)
    .slice(0, MAX_SOUNDED_IMPACTS)
    .sort((a, b) => a.time - b.time);
}

/**
 * Sounds the 3D dice's touch-downs in the chosen pack, in step with them; the returned function silences the rest (when
 * the animation is skipped).
 */
export function playImpactSound(impacts: readonly Impact[]): () => void {
  return soundEngine().playImpacts(
    impactPlan(impacts).map((hit) => ({
      velocity: hit.strength,
      pan: hit.pan,
      delay: hit.time,
    })),
  );
}

/**
 * A buzz per hard touch-down of the 3D dice, as a vibration pattern that starts at the first one: when to start (ms
 * from now) and the pattern. At most four pulses.
 */
export function impactVibration(impacts: readonly Impact[]): {
  delay: number;
  pattern: number[];
} {
  const hard = [...impacts]
    .filter((hit) => hit.strength >= 0.25)
    .sort((a, b) => a.time - b.time);
  const pulses: number[] = [];
  for (const hit of hard) {
    const ms = Math.round(hit.time * 1000);
    if (pulses.length === 0 || ms - pulses.at(-1)! >= 60) pulses.push(ms);
    if (pulses.length === 4) break;
  }
  if (pulses.length === 0) return { delay: 0, pattern: [] };
  const pattern: number[] = [];
  pulses.forEach((ms, index) => {
    const pulse = index === 0 ? 22 : 12;
    if (index > 0) pattern.push(ms - pulses[index - 1] - pattern.at(-1)!);
    pattern.push(pulse);
  });
  return { delay: pulses[0], pattern };
}

/** Whether this browser can vibrate at all (Safari cannot). */
export function hapticsSupported(): boolean {
  return (
    typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'
  );
}

/** Taps along with a roll's clatter, where the device can; never while the tab is hidden. */
export function vibrate(plan: RollPlan): void {
  if (!hapticsSupported() || browserEnvironment().hidden()) return;
  const pattern = hapticPattern(plan.impacts);
  if (pattern.length > 0) navigator.vibrate(pattern);
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

// The roll sound: a few short bursts of filtered noise, like dice clattering, synthesised on the device; no audio files.

let context: AudioContext | undefined;

function audioContext(): AudioContext | undefined {
  if (typeof window === 'undefined' || !('AudioContext' in window))
    return undefined;
  context ??= new AudioContext();
  return context;
}

/** Times (s) and pitches of the clicks: `dice` dice, each bouncing two or three times, a little randomised. */
export function clatterPlan(
  dice: number,
  jitter: () => number,
): { time: number; frequency: number; gain: number }[] {
  const plan: { time: number; frequency: number; gain: number }[] = [];
  for (let die = 0; die < Math.min(dice, 6); die++) {
    const start = die * 0.035 + jitter() * 0.03;
    const bounces = 2 + Math.round(jitter());
    for (let bounce = 0; bounce < bounces; bounce++) {
      plan.push({
        time: start + bounce * (0.07 + jitter() * 0.04) * (1 - bounce * 0.2),
        frequency: 1800 + jitter() * 1600,
        gain: 0.5 / (bounce + 1),
      });
    }
  }
  return plan.sort((a, b) => a.time - b.time);
}

type Click = { time: number; frequency: number; gain: number };

/** Plays `clicks`, scheduled on the audio clock; returns a function that silences what has not sounded yet. */
function playClicks(clicks: readonly Click[]): () => void {
  const audio = audioContext();
  if (!audio) return () => undefined;
  if (audio.state === 'suspended') void audio.resume();
  const length = Math.floor(audio.sampleRate * 0.03);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index++)
    data[index] = (Math.random() * 2 - 1) * (1 - index / length) ** 3;
  const now = audio.currentTime + 0.01;
  const output = audio.createGain();
  output.connect(audio.destination);
  for (const click of clicks) {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = click.frequency;
    filter.Q.value = 3;
    const gain = audio.createGain();
    gain.gain.value = click.gain;
    source.connect(filter).connect(gain).connect(output);
    source.start(now + click.time);
  }
  return () => output.disconnect();
}

export function playRollSound(dice: number): void {
  playClicks(clatterPlan(dice, Math.random));
}

/** A touch-down of a 3D die: seconds from now and how hard (0–1). */
/** A die touching down: seconds after the throw starts, and how hard (1 for the first fall). */
export interface Impact {
  readonly time: number;
  readonly strength: number;
  /** Where on screen, from -1 (left) to 1 (right), for a sound placed in stereo. */
  readonly pan?: number;
  /** The die's finish (the skin's material, such as 'glass' or 'metal'), for a sound that suits it. */
  readonly material?: string;
}

/**
 * The clicks for the 3D dice's touch-downs, in step with them: hits closer than 12 ms merge into one (louder) click,
 * and at most 18 sound, the hardest first, so a handful of dice clatter without a wall of noise.
 */
export function impactPlan(
  impacts: readonly Impact[],
  jitter: () => number,
): Click[] {
  const merged: Impact[] = [];
  for (const hit of [...impacts].sort((a, b) => a.time - b.time)) {
    const last = merged.at(-1);
    if (last && hit.time - last.time < 0.012)
      merged[merged.length - 1] = {
        time: last.time,
        strength: Math.min(1, last.strength + hit.strength * 0.5),
      };
    else merged.push(hit);
  }
  return merged
    .sort((a, b) => b.strength - a.strength)
    .slice(0, 18)
    .sort((a, b) => a.time - b.time)
    .map((hit) => ({
      time: hit.time,
      frequency: 1500 + jitter() * 1500 + (1 - hit.strength) * 800,
      gain: 0.55 * hit.strength,
    }));
}

/**
 * Plays the touch-downs; the returned function silences the rest (when the animation is skipped). The one place the
 * 3D dice make their sound: a voice per impact (by material, strength and pan) plugs in here.
 */
export function playImpactSound(impacts: readonly Impact[]): () => void {
  return playClicks(impactPlan(impacts, Math.random));
}

/**
 * A buzz per hard touch-down, as a vibration pattern that starts at the first one: when to start (ms from now) and
 * the pattern. At most four pulses, like vibrationPattern.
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

/** A short buzz pattern: one pulse per die, capped. */
export function vibrationPattern(dice: number): number[] {
  return Array.from({ length: Math.min(dice, 4) }, (_, index) =>
    index === 0 ? 25 : 15,
  ).flatMap((pulse, index) => (index === 0 ? [pulse] : [40, pulse]));
}

export function vibrate(dice: number): void {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  )
    navigator.vibrate(vibrationPattern(dice));
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

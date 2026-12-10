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

export function playRollSound(dice: number): void {
  const audio = audioContext();
  if (!audio) return;
  if (audio.state === 'suspended') void audio.resume();
  const length = Math.floor(audio.sampleRate * 0.03);
  const buffer = audio.createBuffer(1, length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index++)
    data[index] = (Math.random() * 2 - 1) * (1 - index / length) ** 3;
  const now = audio.currentTime + 0.01;
  for (const click of clatterPlan(dice, Math.random)) {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    const filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = click.frequency;
    filter.Q.value = 3;
    const gain = audio.createGain();
    gain.gain.value = click.gain;
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start(now + click.time);
  }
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

// The fairness lab's entry feedback: a short tick whose pitch rises with the face, so a mistyped entry sounds wrong,
// and a short buzz. Synthesised on the device; nothing is loaded.

let context: AudioContext | undefined;

function audioContext(): AudioContext | undefined {
  if (typeof window === 'undefined' || !('AudioContext' in window))
    return undefined;
  context ??= new AudioContext();
  return context;
}

/** The pitch of a face's tick: a pentatonic step per face, so neighbours sound distinct but never harsh. */
export function tickFrequency(faceIndex: number, faces: number): number {
  const steps = [0, 2, 4, 7, 9];
  const position = faces <= 1 ? 0 : Math.round((faceIndex / (faces - 1)) * 14);
  const semitones =
    12 * Math.floor(position / steps.length) + steps[position % steps.length];
  return 440 * 2 ** (semitones / 12);
}

/** A 60 ms tick at `frequency` Hz; an undo sounds as a lower, falling one. */
export function playTick(frequency: number, falling = false): void {
  const audio = audioContext();
  if (!audio) return;
  // Created before a tap the context may start suspended (autoplay policy); the tap that calls this resumes it.
  if (audio.state === 'suspended') void audio.resume();
  const now = audio.currentTime;
  const oscillator = new OscillatorNode(audio, {
    type: 'triangle',
    frequency,
  });
  if (falling)
    oscillator.frequency.exponentialRampToValueAtTime(
      frequency / 2,
      now + 0.08,
    );
  const gain = new GainNode(audio, { gain: 0.0001 });
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.25, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(now);
  oscillator.stop(now + 0.07);
}

/** A short buzz where the device can (not on iOS Safari, which has no Vibration API). */
export function buzz(pattern: number | number[] = 12): void {
  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.vibrate === 'function'
  )
    navigator.vibrate(pattern);
}

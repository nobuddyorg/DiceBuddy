// What a roll sounds and feels like, worked out as plain data before any audio node exists: when each die hits, how
// hard, where in the stereo field, and the vibration pattern that goes with it. Pure: randomness is passed in.

import { rarity, type RollOdds, type TotalOdds } from '@/engine/odds';

import type { BounceModel, SoundPack } from './packs';

/** A source of uniform numbers in [0, 1). */
export type Random = () => number;

/** What a die hit: the table, or another die (a brighter, lighter click). */
export type Contact = 'surface' | 'die';

/** One impact of the clatter. */
export interface Impact {
  /** Seconds after the throw. */
  readonly time: number;
  /** Which die (0-based) it belongs to. */
  readonly die: number;
  /** Impact speed, 0–1: sets loudness and brightness. */
  readonly velocity: number;
  /** Stereo position, −1 (left) to 1 (right). */
  readonly pan: number;
  /** Pitch factor of this die (around 1): each die is cut a little differently. */
  readonly pitch: number;
  readonly contact: Contact;
  /** Which of the pre-rendered takes (see synth.ts) to use, so repeated hits do not sound copied. */
  readonly variant: number;
}

export interface RollPlan {
  readonly impacts: readonly Impact[];
  /** Level per impact at full speed: more dice share the headroom (see `densityLevel`). */
  readonly level: number;
  /** When the last impact lands (s). */
  readonly end: number;
}

/** No more impacts than this per roll: beyond it a bigger handful sounds no different, it only costs voices. */
export const MAX_IMPACTS = 32;
/** Dice beyond this many are heard as density, not as more individual dice. */
export const MAX_VOICED_DICE = 10;
/** Takes rendered per pack and contact. */
export const VARIANTS = 3;

/** One die's bounce series: impact times rise, the gaps between them and the speeds fall, as a dropped die's do. */
export function bounceSeries(
  model: BounceModel,
  startVelocity: number,
  random: Random,
): { time: number; velocity: number }[] {
  const series = [{ time: 0, velocity: startVelocity }];
  let velocity = startVelocity;
  let time = 0;
  while (series.length < model.maxBounces) {
    // An edge or a corner lands now and then: the speed kept varies a little, but always stays below what came in.
    const kept = Math.min(0.95, model.restitution * (0.85 + 0.25 * random()));
    const next = velocity * kept;
    if (next < model.minVelocity) break;
    // Time aloft is proportional to the take-off speed (t = 2v/g): the gaps shrink with the speed.
    time += (model.firstGap * next) / model.restitution;
    velocity = next;
    series.push({ time, velocity });
  }
  return series;
}

/** Headroom per voice: one die at full level, ten at about half each, so a handful does not clip the mix. */
export function densityLevel(voicedDice: number): number {
  return 1 / (1 + 0.12 * Math.max(0, voicedDice - 1));
}

const clamp = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/**
 * The clatter of `dice` dice in a pack: each die is thrown a moment after the last, bounces as the pack's surface
 * lets it, sits somewhere left to right and is pitched a little apart from the others. More dice land closer together
 * (a denser clatter) and knock into each other; the impacts are capped at MAX_IMPACTS, the softest dropped first.
 */
export function rollPlan(
  dice: number,
  pack: SoundPack,
  random: Random,
): RollPlan {
  const voiced = clamp(Math.floor(dice), 0, MAX_VOICED_DICE);
  if (voiced === 0) return { impacts: [], level: 1, end: 0 };
  // A handful leaves the hand over a short moment; the more dice, the tighter they land together.
  const window = 0.02 + 0.1 * (1 - 1 / Math.sqrt(voiced));
  const width = Math.min(0.8, 0.2 + 0.1 * (voiced - 1));
  const impacts: Impact[] = [];
  const pans: number[] = [];
  for (let die = 0; die < voiced; die++) {
    const start = die === 0 ? 0 : window * random();
    const pitch = 1 + (random() * 2 - 1) * pack.spread;
    const pan = (random() * 2 - 1) * width;
    const drift = (random() * 2 - 1) * 0.15;
    pans.push(pan);
    const series = bounceSeries(pack.bounce, 0.75 + 0.25 * random(), random);
    series.forEach((bounce, index) =>
      impacts.push({
        time: start + bounce.time,
        die,
        velocity: bounce.velocity,
        // A die rolls on a little as it settles.
        pan: clamp(pan + drift * index, -1, 1),
        pitch,
        contact: 'surface',
        variant: Math.floor(random() * VARIANTS) % VARIANTS,
      }),
    );
  }
  // Dice in one throw knock into each other while they are still moving.
  const knocks = Math.min(voiced - 1, 4);
  const firstEnd = Math.max(...impacts.map((impact) => impact.time));
  for (let knock = 0; knock < knocks; knock++) {
    const a = Math.floor(random() * voiced) % voiced;
    impacts.push({
      time: 0.01 + firstEnd * 0.6 * random(),
      die: a,
      velocity: 0.2 + 0.3 * random(),
      pan: clamp(pans[a] * 0.8, -1, 1),
      pitch: 1 + (random() * 2 - 1) * pack.spread,
      contact: 'die',
      variant: Math.floor(random() * VARIANTS) % VARIANTS,
    });
  }
  const kept =
    impacts.length > MAX_IMPACTS
      ? [...impacts]
          .sort((x, y) => y.velocity - x.velocity)
          .slice(0, MAX_IMPACTS)
      : impacts;
  const sorted = [...kept].sort((x, y) => x.time - y.time);
  return {
    impacts: sorted,
    level: densityLevel(voiced),
    end: sorted[sorted.length - 1].time,
  };
}

/** The longest a vibration pattern may run (ms): a roll is felt, not buzzed through. */
export const HAPTIC_MAX_MS = 600;
/** At most this many pulses. */
export const HAPTIC_MAX_PULSES = 6;
/** Shorter gaps than this are merged: a vibration motor cannot stop and start that fast. */
const HAPTIC_MIN_GAP_MS = 20;

/**
 * A Vibration API pattern (pulse, pause, pulse, …) that taps along with the clatter's surface impacts: a hard hit is
 * a longer pulse, impacts closer together than a motor can follow are merged, and the whole stays short.
 */
export function hapticPattern(impacts: readonly Impact[]): number[] {
  const hits = impacts.filter(
    (impact) => impact.contact === 'surface' && impact.velocity >= 0.15,
  );
  const pattern: number[] = [];
  let end = 0;
  for (const hit of hits) {
    const at = Math.round(hit.time * 1000);
    const pulse = Math.round(8 + 14 * hit.velocity);
    if (pattern.length === 0) {
      pattern.push(pulse);
      end = at + pulse;
      continue;
    }
    const gap = at - end;
    if (gap < HAPTIC_MIN_GAP_MS) continue;
    if ((pattern.length + 1) / 2 >= HAPTIC_MAX_PULSES) break;
    if (end + gap + pulse > HAPTIC_MAX_MS) break;
    pattern.push(gap, pulse);
    end = at + pulse;
  }
  return pattern;
}

/** A short sound after the clatter for a result worth noticing: the highest or lowest total there is, or a rare one. */
export type ResultCue = 'max' | 'min' | 'rare';

const EPSILON = 1e-12;

function totalCue(odds: TotalOdds): ResultCue | undefined {
  // A coin flip "maxes out" every other roll: only results less likely than even get a cue.
  if (odds.exactly < 0.5 - EPSILON) {
    if (odds.atLeast <= odds.exactly + EPSILON) return 'max';
    if (odds.atMost <= odds.exactly + EPSILON) return 'min';
  }
  return rarity(odds).rare ? 'rare' : undefined;
}

/** The cue for a roll's odds, if any. For symbol dice only rarity counts: a symbol count has no "best". */
export function resultCue(odds: RollOdds): ResultCue | undefined {
  if (odds.kind === 'sum') return totalCue(odds.total);
  return odds.symbols.some((symbol) => rarity(symbol).rare)
    ? 'rare'
    : undefined;
}

/** A note of a cue: a soft bell partial set at `frequency`. */
export interface CueNote {
  readonly time: number;
  readonly frequency: number;
  readonly gain: number;
}

/** The cues' notes: a rising fifth for the top, a falling one for the bottom, a quick sparkle for the rare. */
export function cueNotes(cue: ResultCue): CueNote[] {
  switch (cue) {
    case 'max':
      return [
        { time: 0, frequency: 1046.5, gain: 0.8 },
        { time: 0.11, frequency: 1568, gain: 1 },
      ];
    case 'min':
      return [
        { time: 0, frequency: 392, gain: 1 },
        { time: 0.14, frequency: 261.6, gain: 0.9 },
      ];
    case 'rare':
      return [
        { time: 0, frequency: 1318.5, gain: 0.7 },
        { time: 0.07, frequency: 1661.2, gain: 0.8 },
        { time: 0.14, frequency: 1975.5, gain: 1 },
      ];
  }
}

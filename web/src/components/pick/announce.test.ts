import { describe, expect, it } from 'vitest';

import { interpolate, resolveTranslationKey } from '@/i18n/I18nProvider';
import de from '@/i18n/de.json';
import en from '@/i18n/en.json';
import type { RandomSource } from '@/engine/random';

import { announcement, status, who } from './announce';
import { INITIAL, pickAtOnce, press, type PickState } from './machine';

const translator =
  (dictionary: typeof en) =>
  (key: string, values: Record<string, string | number> = {}) =>
    interpolate(resolveTranslationKey(dictionary, key) ?? key, values);
const t = translator(en);

/** A source that always draws the given values in turn, so the outcome is known. */
const fixed = (...draws: number[]): RandomSource => {
  let index = 0;
  return { name: 'fixed', nextUint32: () => draws[index++ % draws.length] };
};
const size = { width: 400, height: 400 };

describe('the announcement', () => {
  it('says who starts by colour', () => {
    const state = pickAtOnce(3, size, { mode: 'start', teams: 2 }, fixed(1), 0);
    expect(announcement(state, t)).toBe('Player in blue starts.');
    expect(status(state, t)).toBe('Player in blue starts.');
    expect(announcement(state, translator(de))).toBe('Blau beginnt.');
  });

  it('says the name with the colour when the rings carry names', () => {
    const state = pickAtOnce(
      2,
      size,
      { mode: 'start', teams: 2 },
      fixed(0),
      0,
      ['Ana', 'Ben'],
    );
    expect(announcement(state, t)).toBe('Ana (red) starts.');
    expect(who(state.fingers[1], t)).toBe('Ben (blue)');
  });

  it('reads out the whole turn order', () => {
    // Fisher–Yates on [0, 1, 2] with draws 0, 0: swap 2↔0 → [2, 1, 0], then 1↔0 → [1, 2, 0].
    const state = pickAtOnce(3, size, { mode: 'order', teams: 2 }, fixed(0), 0);
    expect(announcement(state, t)).toBe(
      'Turn order: 1. Player in blue, 2. Player in yellow, 3. Player in red.',
    );
    // The stage keeps it short: the numbers are on the rings.
    expect(status(state, t)).toBe('The turn order: follow the numbers.');
  });

  it('lists the teams by team colour', () => {
    const state = pickAtOnce(4, size, { mode: 'teams', teams: 2 }, fixed(0), 0);
    const text = announcement(state, t);
    expect(text).toMatch(/^Teams: Team A \(red\): .+; Team B \(blue\): .+\.$/);
    // Fisher–Yates with draws of 0 orders the four as [1, 2, 3, 0], dealt A, B, A, B.
    expect(text).toBe(
      'Teams: Team A (red): Player in blue, Player in green; Team B (blue): Player in red, Player in yellow.',
    );
    for (const colour of ['red', 'blue', 'yellow', 'green'])
      expect(text).toContain(`Player in ${colour}`);
    expect(status(state, t)).toBe('The teams: same letter, same team.');
  });

  it('says nothing before the result, and tells the table what to do', () => {
    expect(announcement(INITIAL, t)).toBe('');
    expect(status(INITIAL, t)).toBe('Everyone: one finger on the screen');
    const one = press(INITIAL, { id: 'a', x: 0, y: 0 }, 0);
    expect(status(one, t)).toBe('Waiting for more fingers …');
    const two = press(one, { id: 'b', x: 0, y: 0 }, 0);
    expect(status(two, t)).toBe('2 fingers – keep still …');
    const countdown: PickState = { ...two, phase: 'countdown' };
    expect(status(countdown, t)).toBe('Get ready …');
    // An outcome is only read out in the result phase, and a result without one says nothing.
    const decided = pickAtOnce(
      3,
      size,
      { mode: 'start', teams: 2 },
      fixed(1),
      0,
    );
    expect(announcement({ ...decided, phase: 'countdown' }, t)).toBe('');
    const empty: PickState = { ...decided, outcome: undefined };
    expect(status(empty, t)).toBe('');
  });

  it('treats a teams outcome without teams as one team with nobody in it', () => {
    const state: PickState = {
      ...pickAtOnce(2, size, { mode: 'teams', teams: 2 }, fixed(0), 0),
      outcome: { mode: 'teams', order: [0, 1] },
    };
    expect(announcement(state, t)).toBe('Teams: Team A (red): .');
  });
});

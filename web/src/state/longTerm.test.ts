import { describe, expect, it } from 'vitest';

import { standardDie } from '@/engine/dice';
import type { PlayerRecord, RollRecord, SessionRecord } from '@/storage/schema';

import {
  allTime,
  luckByDie,
  luckByPlayerName,
  playRolls,
  rollsPerMonth,
  sessionExtremes,
  years,
} from './longTerm';
import { rollRecord } from './rolls';

const d6 = standardDie(6);
const sessions: SessionRecord[] = [
  { id: 's1', name: 'One', createdAt: 1, kind: 'play', passAndPlay: false },
  { id: 's2', name: 'Two', createdAt: 2, kind: 'play', passAndPlay: false },
  {
    id: 'b',
    name: 'Bench',
    createdAt: 3,
    kind: 'bench',
    benchDieId: 'd6',
    passAndPlay: false,
  },
];
const players: PlayerRecord[] = [
  { id: 'p1', sessionId: 's1', name: 'Al', colour: '#000', order: 1 },
  { id: 'p2', sessionId: 's2', name: 'al ', colour: '#000', order: 1 },
  { id: 'p3', sessionId: 's2', name: 'Bo', colour: '#000', order: 2 },
];
let counter = 0;
const roll = (
  sessionId: string,
  face: number,
  time: number,
  playerId?: string,
): RollRecord =>
  rollRecord({
    id: `r${counter++}`,
    sessionId,
    time,
    pool: { entries: [{ die: d6, count: 1 }] },
    results: [{ die: d6, faceIndex: face - 1, face }],
    source: 'digital',
    hidden: false,
    playerId,
  });

const jan = Date.UTC(2026, 0, 15, 12);
const mar = Date.UTC(2026, 2, 15, 12);
const rolls = [
  ...[6, 6, 5, 6, 6].map((face) => roll('s1', face, jan, 'p1')),
  ...[1, 1, 2, 1, 1].map((face) => roll('s2', face, mar, 'p3')),
  roll('s2', 6, mar, 'p2'),
  roll('b', 3, mar),
  roll('s1', 4, Date.UTC(2025, 5, 1)),
];

describe('long-term statistics', () => {
  it('counts play sessions and their rolls only', () => {
    expect(playRolls(rolls, sessions)).toHaveLength(12);
    const figures = allTime(rolls, sessions);
    expect(figures.sessions).toBe(2);
    expect(figures.rolls).toBe(12);
    expect(figures.rarest?.probability).toBeCloseTo(1 / 6);
  });

  it('merges players by name across sessions', () => {
    const list = luckByPlayerName(rolls, players);
    expect(list.map((entry) => entry.name)).toEqual(['Al', 'Bo']);
    expect(list[0].luck.rolls).toBe(6);
  });

  it('scores named dice', () => {
    expect(
      luckByDie(rolls, [
        { id: 'd6', name: 'Six' },
        { id: 'none', name: 'None' },
      ]),
    ).toHaveLength(1);
  });

  it('builds the year in review', () => {
    expect(years(rolls)).toEqual([2026, 2025]);
    expect(rollsPerMonth(rolls, 2026)).toEqual([
      5, 0, 7, 0, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);
    const extremes = sessionExtremes(rolls, sessions, 2026);
    expect(extremes?.luckiest.session.id).toBe('s1');
    expect(extremes?.unluckiest.session.id).toBe('s2');
    expect(sessionExtremes(rolls, sessions, 2025)).toBeUndefined();
  });
});

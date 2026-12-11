import { describe, expect, it } from 'vitest';

import { customDie, standardDie } from '@/engine/dice';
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

describe('long-term statistics details', () => {
  const people: PlayerRecord[] = [
    { id: 'q1', sessionId: 's1', name: 'Strauß', colour: '#000', order: 1 },
    { id: 'q2', sessionId: 's2', name: 'STRAUSS', colour: '#000', order: 1 },
    { id: 'q3', sessionId: 's2', name: 'Cy', colour: '#000', order: 2 },
    { id: 'q4', sessionId: 's2', name: 'Di', colour: '#000', order: 3 },
  ];
  const star = customDie(['★', '☐']);
  const symbolRoll = rollRecord({
    id: 'sym',
    sessionId: 's2',
    time: mar,
    pool: { entries: [{ die: star, count: 1 }] },
    results: [{ die: star, faceIndex: 0, face: '★' }],
    source: 'digital',
    hidden: false,
    playerId: 'q4',
  });

  it('merges names case-insensitively only, the luckiest first, without players who have no score', () => {
    const list = luckByPlayerName(
      [
        roll('s2', 1, mar, 'q3'),
        roll('s1', 6, jan, 'q1'),
        roll('s2', 5, mar, 'q2'),
        roll('s2', 3, mar),
        symbolRoll,
      ],
      people,
    );
    expect(list.map((entry) => [entry.name, entry.luck.rolls])).toEqual([
      ['Strauß', 1],
      ['STRAUSS', 1],
      ['Cy', 1],
    ]);
  });

  it('scores each named die with its own luck', () => {
    const [entry] = luckByDie(rolls, [{ id: 'd6', name: 'Six' }]);
    expect(entry.die).toEqual({ id: 'd6', name: 'Six' });
    expect(entry.luck.rolls).toBe(13);
  });

  it('lists the years newest first', () => {
    expect(
      years([
        roll('s1', 1, Date.UTC(2024, 5, 1)),
        roll('s1', 1, Date.UTC(2026, 5, 1)),
        roll('s1', 1, Date.UTC(2025, 5, 1)),
      ]),
    ).toEqual([2026, 2025, 2024]);
  });

  it('ranks play sessions of the year by their own rolls only', () => {
    // Unluckier than s2: a bench session that got in would be the unluckiest.
    const benchRolls = [1, 1, 1, 1, 1].map((face) => roll('b', face, mar));
    const extremes = sessionExtremes(
      [...rolls, ...benchRolls],
      [sessions[2], sessions[1], sessions[0]],
      2026,
    );
    expect(extremes?.luckiest.session.id).toBe('s1');
    expect(extremes?.luckiest.luck.rolls).toBe(5);
    expect(extremes?.unluckiest.session.id).toBe('s2');
    expect(extremes?.unluckiest.luck.rolls).toBe(6);
  });
});

describe('long-term statistics and steered rolls', () => {
  it('leave them out of the count, the luck and the rarest roll', () => {
    const honest = roll('s1', 3, jan);
    const forced: RollRecord = { ...roll('s1', 6, jan), cheat: 'forced' };
    const figures = allTime([honest, forced], sessions);
    expect(figures.rolls).toBe(1);
    expect(figures.luck.rolls).toBe(1);
    expect(figures.rarest?.roll.id).toBe(honest.id);
  });
});

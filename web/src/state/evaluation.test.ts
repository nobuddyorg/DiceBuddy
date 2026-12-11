import { describe, expect, it } from 'vitest';

import { standardDie, type Pool } from '@/engine/dice';
import type { PlayerRecord, RollRecord } from '@/storage/schema';

import {
  curves,
  dieLuck,
  dieOutcomes,
  jailSuggestions,
  luckyOne,
  playerLuck,
} from './evaluation';
import { rollRecord, rollsByPool, scoredRolls } from './rolls';

const red = { id: 'named:red', name: 'Red', faces: [1, 2, 3, 4, 5, 6] };
const pool: Pool = {
  entries: [
    { die: standardDie(6), count: 1 },
    { die: red, count: 1 },
  ],
};

function roll(
  id: string,
  faces: [number, number],
  playerId?: string,
  source: RollRecord['source'] = 'digital',
): RollRecord {
  return rollRecord({
    id,
    sessionId: 's',
    time: Number(id.replace(/\D/g, '')),
    pool,
    results: [
      { die: standardDie(6), faceIndex: faces[0] - 1, face: faces[0] },
      { die: red, faceIndex: faces[1] - 1, face: faces[1] },
    ],
    source,
    hidden: false,
    playerId,
  });
}

const players: PlayerRecord[] = [
  { id: 'a', sessionId: 's', name: 'Al', colour: '#000', order: 1 },
  { id: 'b', sessionId: 's', name: 'Bo', colour: '#111', order: 2 },
];

describe('session evaluation', () => {
  const rolls = [
    roll('r1', [6, 6], 'a'),
    roll('r2', [1, 2], 'b'),
    roll('r3', [5, 6], 'a'),
    roll('r4', [2, 1], 'b'),
  ];

  it('records totals and the die each face came from', () => {
    expect(rolls[0].total).toBe(12);
    expect(rolls[0].dice.map((d) => d.dieId)).toEqual(['d6', 'named:red']);
    expect(rolls[0].playerId).toBe('a');
    const symbol = rollRecord({
      id: 'x',
      sessionId: 's',
      time: 1,
      pool: {
        entries: [{ die: { id: 'custom:[★]', faces: ['★'] }, count: 1 }],
      },
      results: [
        { die: { id: 'custom:[★]', faces: ['★'] }, faceIndex: 0, face: '★' },
      ],
      source: 'manual',
      hidden: true,
      rollNumber: 3,
    });
    expect(symbol.total).toBeUndefined();
    expect(symbol.rollNumber).toBe(3);
    expect(scoredRolls([symbol])).toEqual([]);
    expect(rollsByPool([...rolls, symbol])[0].rolls).toHaveLength(4);
  });

  it('finds the lucky one', () => {
    const lucks = playerLuck(rolls, players);
    expect(lucks[0].luck.percentile).toBeGreaterThan(0.9);
    expect(lucks[1].luck.percentile).toBeLessThan(0.1);
    expect(luckyOne(lucks)?.player.name).toBe('Al');
    expect(luckyOne(lucks.slice(0, 1))).toBeUndefined();
  });

  it('draws one curve per player on the session axis', () => {
    const { all, perPlayer } = curves(rolls, players);
    expect(all.points.map((p) => p.sessionIndex)).toEqual([1, 2, 3, 4]);
    expect(perPlayer[1].points.map((p) => p.sessionIndex)).toEqual([2, 4]);
    expect(perPlayer[0].points.at(-1)?.cumulativeDeviation).toBeCloseTo(
      12 - 7 + 11 - 7,
    );
  });

  it('scores single dice and suggests unlucky named dice for jail', () => {
    expect(dieOutcomes(rolls, 'named:red')).toHaveLength(4);
    expect(dieOutcomes(rolls, 'named:red', 'manual')).toHaveLength(0);
    expect(dieLuck(rolls, 'nope')).toBeUndefined();
    const unlucky = Array.from({ length: 12 }, (_, i) => roll(`u${i}`, [4, 1]));
    expect(dieLuck(unlucky, 'named:red')?.percentile).toBeLessThan(0.01);
    expect(
      jailSuggestions(unlucky, [{ id: 'named:red', jailed: false }]),
    ).toHaveLength(1);
    expect(
      jailSuggestions(unlucky, [{ id: 'named:red', jailed: true }]),
    ).toHaveLength(0);
    expect(
      jailSuggestions(unlucky.slice(0, 5), [
        { id: 'named:red', jailed: false },
      ]),
    ).toHaveLength(0);
  });
});

describe('session evaluation details', () => {
  const rolls = [
    roll('r1', [1, 2], 'b'),
    roll('r2', [6, 6], 'a'),
    roll('r3', [2, 1], 'b'),
  ];

  it('finds the lucky one wherever they are listed, the first on a tie', () => {
    const lucks = playerLuck(rolls, [players[1], players[0]]);
    expect(luckyOne(lucks)?.player.id).toBe('a');
    const twins = playerLuck(
      [roll('r1', [3, 4], 'a'), roll('r2', [3, 4], 'b')],
      players,
    );
    expect(luckyOne(twins)?.player.id).toBe('a');
    expect(luckyOne([...twins].reverse())?.player.id).toBe('b');
  });

  it('names the all-rolls curve', () => {
    expect(curves(rolls, players).all.key).toBe('all');
  });

  it('keeps the outcomes of the asked source', () => {
    expect(dieOutcomes(rolls, 'named:red', 'digital')).toHaveLength(3);
  });

  it('suggests jail from ten unlucky rolls on, and only for an unlucky die', () => {
    const unlucky = Array.from({ length: 10 }, (_, i) => roll(`u${i}`, [4, 1]));
    const red = [{ id: 'named:red', jailed: false }];
    expect(jailSuggestions(unlucky, red)).toEqual([
      { dieId: 'named:red', luck: dieLuck(unlucky, 'named:red') },
    ]);
    expect(jailSuggestions(unlucky.slice(1), red)).toEqual([]);
    const lucky = Array.from({ length: 12 }, (_, i) => roll(`l${i}`, [4, 6]));
    expect(jailSuggestions(lucky, red)).toEqual([]);
  });
});

describe('steered rolls', () => {
  it('count for no die’s luck, fairness or jail', () => {
    const honest = roll('r1', [6, 6]);
    const forced: RollRecord = { ...roll('r2', [1, 1]), cheat: 'forced' };
    expect(dieOutcomes([honest, forced], 'named:red')).toHaveLength(1);
    expect(dieOutcomes([forced], 'named:red', 'digital')).toEqual([]);
    expect(dieLuck([forced], 'named:red')).toBeUndefined();
    const unlucky = Array.from({ length: 12 }, (_, i) => ({
      ...roll(`r${i + 10}`, [1, 1]),
      cheat: 'limited' as const,
    }));
    expect(
      jailSuggestions(unlucky, [{ id: 'named:red', jailed: false }]),
    ).toEqual([]);
  });
});

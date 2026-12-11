import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Pool } from '@/engine/dice';
import type { PlayerRecord, RollRecord } from '@/storage/schema';

import { cardData, rarestRoll } from './card';
import { rollRecord } from './rolls';

const twoD6: Pool = { entries: [{ die: standardDie(6), count: 2 }] };

function roll(
  id: string,
  faces: [number, number],
  playerId?: string,
): RollRecord {
  return rollRecord({
    id,
    sessionId: 's',
    time: Number(id.slice(1)),
    pool: twoD6,
    results: faces.map((face) => ({
      die: standardDie(6),
      faceIndex: face - 1,
      face,
    })),
    source: 'digital',
    hidden: false,
    playerId,
  });
}

const players: PlayerRecord[] = [
  { id: 'a', sessionId: 's', name: 'Al', colour: '#000', order: 1 },
  { id: 'b', sessionId: 's', name: 'Bo', colour: '#111', order: 2 },
];

describe('session card', () => {
  it('picks the roll with the smallest tail chance as the rarest', () => {
    const rolls = [roll('r1', [3, 4]), roll('r2', [1, 1]), roll('r3', [6, 5])];
    const rarest = rarestRoll(rolls);
    expect(rarest?.roll.id).toBe('r2');
    expect(rarest?.notation).toBe('2d6');
    expect(rarest?.probability).toBeCloseTo(1 / 36, 12);
  });

  it('has no rarest roll when no roll has a total', () => {
    const symbols: Pool = {
      entries: [{ die: customDie(['★', '☐']), count: 1 }],
    };
    const symbolRoll = rollRecord({
      id: 'x1',
      sessionId: 's',
      time: 1,
      pool: symbols,
      results: [{ die: customDie(['★', '☐']), faceIndex: 0, face: '★' }],
      source: 'digital',
      hidden: false,
    });
    expect(rarestRoll([symbolRoll])).toBeUndefined();
    expect(cardData([symbolRoll], []).rarest).toBeUndefined();
  });

  it('collects the key figures, with the lucky one only when two players rolled', () => {
    const rolls = [
      roll('r1', [6, 6], 'a'),
      roll('r2', [1, 2], 'b'),
      roll('r3', [5, 6], 'a'),
    ];
    const data = cardData(rolls, players);
    expect(data.rolls).toBe(3);
    expect(data.luckyOne?.name).toBe('Al');
    expect(data.rarest?.roll.id).toBe('r1');
    expect(data.curve).toHaveLength(3);
    expect(data.band).toHaveLength(3);
    expect(data.luck.rolls).toBe(3);

    const solo = cardData([roll('r1', [6, 6], 'a')], players);
    expect(solo.luckyOne).toBeUndefined();
  });
});

describe('session card details', () => {
  it('keeps the first of two equally rare rolls', () => {
    const rarest = rarestRoll([
      roll('r1', [3, 4]),
      roll('r2', [1, 1]),
      roll('r3', [6, 6]),
    ]);
    expect(rarest?.roll.id).toBe('r2');
  });

  it('draws the luck curve and its band from the rolls', () => {
    // 2d6: expected 7, variance 35/6 per roll.
    const data = cardData([roll('r1', [6, 6]), roll('r2', [1, 1])], players);
    expect(data.curve[0]).toBeCloseTo(5, 12);
    expect(data.curve[1]).toBeCloseTo(0, 12);
    expect(data.band[0]).toBeCloseTo(Math.sqrt(35 / 6), 12);
    expect(data.band[1]).toBeCloseTo(Math.sqrt(70 / 6), 12);
  });
});

describe('the session card and steered rolls', () => {
  it('leaves them out of the count, the luck and the rarest roll', () => {
    const rolls: RollRecord[] = [
      roll('r1', [3, 4]),
      { ...roll('r2', [1, 1]), cheat: 'forced' },
      { ...roll('r3', [6, 6]), cheat: 'fudge' },
    ];
    const data = cardData(rolls, players);
    expect(data.rolls).toBe(1);
    expect(data.luck.rolls).toBe(1);
    expect(data.rarest?.roll.id).toBe('r1');
    expect(data.curve).toHaveLength(1);
  });
});

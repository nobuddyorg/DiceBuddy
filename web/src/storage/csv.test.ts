import { describe, expect, it } from 'vitest';

import { standardDie } from '@/engine/dice';

import { csvField, toCsv } from './csv';
import type { RollRecord } from './schema';

describe('CSV export', () => {
  it('quotes and defuses fields', () => {
    expect(csvField('plain')).toBe('plain');
    expect(csvField('a,b')).toBe('"a,b"');
    expect(csvField('say "hi"')).toBe('"say ""hi"""');
    expect(csvField('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvField(-3)).toBe('-3');
    expect(csvField(undefined)).toBe('');
    expect(csvField(true)).toBe('true');
  });

  it('writes one row per die per roll', () => {
    const d6 = standardDie(6);
    const csv = toCsv(
      {
        sessions: [
          {
            id: 's',
            name: 'Friday, late',
            createdAt: 0,
            kind: 'play',
            passAndPlay: false,
          },
        ],
        players: [
          { id: 'p', sessionId: 's', name: 'Al', colour: '#000', order: 1 },
        ],
        rolls: [
          {
            id: 'r',
            sessionId: 's',
            time: 0,
            playerId: 'p',
            pool: { entries: [{ die: d6, count: 2 }] },
            dice: [
              { dieId: 'd6', faceIndex: 0, face: 1 },
              { dieId: 'd6', faceIndex: 5, face: 6 },
            ],
            total: 7,
            source: 'digital',
            hidden: false,
          },
        ],
      },
      's',
    );
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe(
      '"Friday, late",s,r,1970-01-01T00:00:00.000Z,Al,2d6,1,d6,d6,1,0,7,digital,false,,,1',
    );
    expect(
      toCsv({ sessions: [], players: [], rolls: [] }, 'other')
        .trim()
        .split('\r\n'),
    ).toHaveLength(1);
  });
});

describe('CSV export details', () => {
  const d6 = standardDie(6);
  const rollIn = (sessionId: string, playerId?: string) => ({
    id: `r-${sessionId}`,
    sessionId,
    time: 0,
    playerId,
    pool: { entries: [{ die: d6, count: 1 }] },
    dice: [{ dieId: 'd6', faceIndex: 2, face: 3 }],
    total: 3,
    source: 'digital' as const,
    hidden: true,
  });
  const data = {
    sessions: [
      {
        id: 'a',
        name: 'A',
        createdAt: 0,
        kind: 'play' as const,
        passAndPlay: false,
      },
      {
        id: 'b',
        name: 'B',
        createdAt: 0,
        kind: 'play' as const,
        passAndPlay: false,
      },
    ],
    players: [],
    // A roll of a deleted session, and one by a deleted player.
    rolls: [rollIn('a'), rollIn('b'), rollIn('gone'), rollIn('a', 'left')],
  };

  it('writes the header and every session without a filter', () => {
    expect(toCsv(data)).toBe(
      [
        'session,session_id,roll_id,time,player,pool,die_index,die_id,die,face,modifier,total,source,hidden,cheat,original_face,sign',
        'A,a,r-a,1970-01-01T00:00:00.000Z,,1d6,1,d6,d6,3,0,3,digital,true,,,1',
        'B,b,r-b,1970-01-01T00:00:00.000Z,,1d6,1,d6,d6,3,0,3,digital,true,,,1',
        ',gone,r-gone,1970-01-01T00:00:00.000Z,,1d6,1,d6,d6,3,0,3,digital,true,,,1',
        'A,a,r-a,1970-01-01T00:00:00.000Z,,1d6,1,d6,d6,3,0,3,digital,true,,,1',
        '',
      ].join('\r\n'),
    );
  });

  it('writes the modifier apart from the faces, and in the pool', () => {
    const lines = toCsv({
      sessions: [],
      players: [],
      rolls: [
        {
          ...rollIn('a'),
          pool: { entries: [{ die: d6, count: 1 }], modifier: -2 },
          total: 1,
        },
      ],
    })
      .trim()
      .split('\r\n');
    expect(lines[1]).toBe(
      ',a,r-a,1970-01-01T00:00:00.000Z,,1d6-2,1,d6,d6,3,-2,1,digital,true,,,1',
    );
  });

  it('keeps only the asked session', () => {
    const lines = toCsv(data, 'b').trim().split('\r\n');
    expect(lines.slice(1).map((line) => line.split(',')[1])).toEqual(['b']);
  });
});

describe('CSV export of dice taken away', () => {
  it('writes the sign of every die, so the faces add up to the total', () => {
    const lines = toCsv({
      sessions: [],
      players: [],
      rolls: [
        {
          id: 'r',
          sessionId: 's',
          time: 0,
          pool: {
            entries: [
              { die: standardDie(20), count: 1 },
              { die: standardDie(4), count: 1, negative: true },
            ],
            modifier: 1,
          },
          dice: [
            { dieId: 'd20', faceIndex: 14, face: 15 },
            { dieId: 'd4', faceIndex: 2, face: 3 },
          ],
          total: 13,
          source: 'digital',
          hidden: false,
        },
      ],
    })
      .trim()
      .split('\r\n');
    expect(lines.slice(1)).toEqual([
      ',s,r,1970-01-01T00:00:00.000Z,,1d20-1d4+1,1,d20,d20,15,1,13,digital,false,,,1',
      ',s,r,1970-01-01T00:00:00.000Z,,1d20-1d4+1,2,d4,d4,3,1,13,digital,false,,,-1',
    ]);
  });
});

describe('CSV export of steered rolls', () => {
  it('writes how a roll was steered, and what a fudged die really showed', () => {
    const d6 = standardDie(6);
    const roll: RollRecord = {
      id: 'r',
      sessionId: 's',
      time: 0,
      pool: { entries: [{ die: d6, count: 2 }] },
      dice: [
        { dieId: 'd6', faceIndex: 5, face: 6 },
        { dieId: 'd6', faceIndex: 5, face: 6 },
      ],
      total: 12,
      source: 'digital',
      hidden: true,
    };
    // The cheat and original face columns of each row, before the sign.
    const steering = (changes: Partial<RollRecord>) =>
      toCsv({ sessions: [], players: [], rolls: [{ ...roll, ...changes }] })
        .trim()
        .split('\r\n')
        .slice(1)
        .map((line) => line.split(',').slice(-3, -1).join(','));
    expect(
      steering({
        cheat: 'fudge',
        fudgedFrom: [
          { dieId: 'd6', faceIndex: 0, face: 1 },
          { dieId: 'd6', faceIndex: 1, face: 2 },
        ],
      }),
    ).toEqual(['fudge,1', 'fudge,2']);
    expect(steering({ cheat: 'forced' })).toEqual(['forced,', 'forced,']);
  });
});

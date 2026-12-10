import { describe, expect, it } from 'vitest';

import { standardDie } from '@/engine/dice';

import { csvField, toCsv } from './csv';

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
      '"Friday, late",s,r,1970-01-01T00:00:00.000Z,Al,2d6,1,d6,d6,1,7,digital,false',
    );
    expect(
      toCsv({ sessions: [], players: [], rolls: [] }, 'other')
        .trim()
        .split('\r\n'),
    ).toHaveLength(1);
  });
});

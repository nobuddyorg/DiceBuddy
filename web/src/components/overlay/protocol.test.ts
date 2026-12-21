import { describe, expect, it } from 'vitest';

import { customDie, standardDie, type Die, type Pool } from '@/engine/dice';
import { rollRecord } from '@/state/rolls';
import type { RollRecord } from '@/storage/schema';

import {
  MAX_FACES,
  MAX_ID,
  MAX_SYMBOLS,
  MAX_TEXT,
  nextShown,
  OVERLAY_CHANNEL,
  parseOverlayMessage,
  PROTOCOL_VERSION,
  rareOf,
  rollMessage,
  type HiddenMessage,
  type RollMessage,
  type SymbolResult,
} from './protocol';

const d6 = standardDie(6);
const STAR = customDie(['★', '☐']);

function roll(
  pool: Pool,
  faces: readonly number[],
  { hidden = false, id = 'r1' }: { hidden?: boolean; id?: string } = {},
): RollRecord {
  const dice: Die[] = pool.entries.flatMap((entry) =>
    Array.from({ length: entry.count }, () => entry.die),
  );
  return rollRecord({
    id,
    sessionId: 's',
    time: 0,
    pool,
    results: dice.map((die, index) => ({
      die,
      faceIndex: faces[index],
      face: die.faces[faces[index]],
    })),
    source: 'digital',
    hidden,
  });
}

const twoD6: Pool = { entries: [{ die: d6, count: 2 }] };
const boxcars = roll(twoD6, [5, 5]);

describe('the message for a roll', () => {
  it('carries the result, its odds and its luck', () => {
    expect(OVERLAY_CHANNEL).toBe('dicebuddy-overlay');
    expect(PROTOCOL_VERSION).toBe(1);
    const message = rollMessage(boxcars, false, 'Ana');
    expect(message).toEqual({
      v: 1,
      type: 'roll',
      id: 'r1',
      notation: '2d6',
      player: 'Ana',
      faces: [6, 6],
      result: {
        kind: 'sum',
        total: 12,
        exactly: 1 / 36,
        atLeast: 1 / 36,
        atMost: 1,
        luck: expect.closeTo(1 - 1 / 72, 12) as number,
      },
    });
  });

  it('sends the faces of dice taken away negative, so they add up to the total', () => {
    const d20MinusD4: Pool = {
      entries: [
        { die: standardDie(20), count: 1 },
        { die: standardDie(4), count: 1, negative: true },
      ],
    };
    expect(rollMessage(roll(d20MinusD4, [14, 2]), false)).toMatchObject({
      notation: '1d20-1d4',
      faces: [15, -3],
      result: { kind: 'sum', total: 12, exactly: 4 / 80 },
    });
  });

  it('names no player when the roll has none', () => {
    expect(rollMessage(boxcars, false)).not.toHaveProperty('player');
  });

  it('counts symbols for a symbol die', () => {
    const message = rollMessage(
      roll({ entries: [{ die: STAR, count: 2 }] }, [0, 1]),
      false,
    );
    expect(message).toMatchObject({
      type: 'roll',
      notation: '2d[★,☐]',
      faces: ['★', '☐'],
      result: {
        kind: 'symbols',
        symbols: [
          { label: '★', count: 1, exactly: 0.5, atLeast: 0.75, atMost: 0.75 },
          { label: '☐', count: 1, exactly: 0.5, atLeast: 0.75, atMost: 0.75 },
        ],
      },
    });
  });

  it('gives nothing of a hidden roll away', () => {
    const hidden = roll(twoD6, [5, 5], { hidden: true });
    const message = rollMessage(hidden, false, 'Ana');
    expect(message).toEqual({
      v: 1,
      type: 'hidden',
      id: 'r1',
      notation: '2d6',
      player: 'Ana',
    });
    expect(JSON.stringify(message)).not.toMatch(/12|6,6|total|faces/);
  });

  it('sends a hidden roll in full once it is uncovered', () => {
    const hidden = roll(twoD6, [5, 5], { hidden: true });
    expect(rollMessage(hidden, true)).toMatchObject({
      type: 'roll',
      faces: [6, 6],
    });
  });
});

describe('checking a message on arrival', () => {
  const sent = rollMessage(boxcars, false, 'Ana') as RollMessage;
  const symbols = rollMessage(
    roll({ entries: [{ die: STAR, count: 1 }] }, [0]),
    false,
  ) as RollMessage;
  const hidden = rollMessage(
    roll(twoD6, [0, 0], { hidden: true }),
    false,
  ) as HiddenMessage;

  it('reads back what the app sends, through structured cloning', () => {
    for (const message of [sent, symbols, hidden])
      expect(parseOverlayMessage(structuredClone(message))).toEqual(message);
    expect(parseOverlayMessage({ v: 1, type: 'request' })).toEqual({
      v: 1,
      type: 'request',
    });
  });

  it('copies only the fields it knows', () => {
    const extra = {
      ...sent,
      script: '<b>',
      result: { ...sent.result, colour: 'red' },
    };
    expect(parseOverlayMessage(extra)).toEqual(sent);
    expect(
      parseOverlayMessage({ v: 1, type: 'request', id: 'x', total: 3 }),
    ).toEqual({ v: 1, type: 'request' });
    const extraSymbol = {
      ...symbols,
      result: {
        kind: 'symbols',
        symbols: (symbols.result as SymbolResult).symbols.map((entry) => ({
          ...entry,
          x: 1,
        })),
      },
    };
    expect(parseOverlayMessage(extraSymbol)).toEqual(symbols);
    expect(parseOverlayMessage({ ...hidden, faces: [6, 6] })).toEqual(hidden);
  });

  it('keeps a copy of the faces, not the list it was sent', () => {
    const parsed = parseOverlayMessage(sent) as RollMessage;
    expect(parsed.faces).not.toBe(sent.faces);
  });

  it('takes a message without a player', () => {
    const anonymous = rollMessage(boxcars, false);
    expect(parseOverlayMessage(anonymous)).toEqual(anonymous);
    expect(parseOverlayMessage(anonymous)).not.toHaveProperty('player');
  });

  it('accepts the limits', () => {
    const edge = {
      ...sent,
      id: 'x'.repeat(MAX_ID),
      notation: 'n'.repeat(MAX_TEXT),
      player: 'p'.repeat(MAX_TEXT),
      faces: Array.from({ length: MAX_FACES }, () => 1),
      result: {
        kind: 'sum',
        total: -3,
        exactly: 0,
        atLeast: 1,
        atMost: 0,
        luck: 1,
      },
    };
    expect(parseOverlayMessage(edge)).toEqual(edge);
    const manySymbols = {
      ...symbols,
      faces: ['s'.repeat(MAX_TEXT)],
      result: {
        kind: 'symbols',
        symbols: Array.from({ length: MAX_SYMBOLS }, () => ({
          label: 'l'.repeat(MAX_TEXT),
          count: 0,
          exactly: 0,
          atLeast: 1,
          atMost: 0,
        })),
      },
    };
    expect(parseOverlayMessage(manySymbols)).toEqual(manySymbols);
    const oneSymbol = {
      ...symbols,
      result: { kind: 'symbols', symbols: [manySymbols.result.symbols[0]] },
    };
    expect(parseOverlayMessage(oneSymbol)).toEqual(oneSymbol);
  });

  const symbol = (change: object) => ({
    ...symbols,
    result: {
      kind: 'symbols',
      symbols: [
        { label: '★', count: 1, exactly: 0.5, atLeast: 1, atMost: 0.5 },
        change,
      ],
    },
  });
  const goodSymbol = {
    label: '☐',
    count: 0,
    exactly: 0.5,
    atLeast: 1,
    atMost: 0.5,
  };
  const sum = (change: object) => ({
    ...sent,
    result: { ...sent.result, ...change },
  });

  const refused: [string, unknown][] = [
    ['nothing', undefined],
    ['null', null],
    ['a number', 42],
    ['a string', 'roll'],
    ['another version', { ...sent, v: 2 }],
    ['no version', { ...sent, v: undefined }],
    ['a request of another version', { v: 2, type: 'request' }],
    ['an unknown type', { ...sent, type: 'reveal' }],
    ['no type', { ...sent, type: undefined }],
    ['an empty id', { ...sent, id: '' }],
    ['a long id', { ...sent, id: 'x'.repeat(MAX_ID + 1) }],
    ['an id that is a number', { ...sent, id: 5 }],
    ['a hidden roll without an id', { ...hidden, id: undefined }],
    ['no notation', { ...sent, notation: undefined }],
    ['a long notation', { ...sent, notation: 'n'.repeat(MAX_TEXT + 1) }],
    ['a player that is not text', { ...sent, player: 7 }],
    ['a long player name', { ...sent, player: 'p'.repeat(MAX_TEXT + 1) }],
    ['a hidden roll with a long player', { ...hidden, player: {} }],
    ['faces that are not a list', { ...sent, faces: '6,6' }],
    ['too many faces', { ...sent, faces: Array(MAX_FACES + 1).fill(1) }],
    ['a face that is an object', { ...sent, faces: [6, {}] }],
    ['a face that is infinite', { ...sent, faces: [6, Infinity] }],
    [
      'a face that is long text',
      { ...sent, faces: ['x'.repeat(MAX_TEXT + 1)] },
    ],
    ['no result', { ...sent, result: undefined }],
    ['a result of another kind', { ...sent, result: { kind: 'dice' } }],
    [
      'symbols of another kind',
      { ...symbols, result: { kind: 'dice', symbols: [goodSymbol] } },
    ],
    ['a total that is text', sum({ total: '12' })],
    ['an infinite total', sum({ total: Infinity })],
    ['a probability above 1', sum({ exactly: 1.01 })],
    ['a negative probability', sum({ atLeast: -0.01 })],
    ['a probability that is not a number', sum({ atMost: NaN })],
    ['a probability that is text', sum({ atMost: '0.5' })],
    ['luck outside 0–1', sum({ luck: 2 })],
    ['missing luck', sum({ luck: undefined })],
    [
      'symbols that are not a list',
      { ...symbols, result: { kind: 'symbols', symbols: 'x' } },
    ],
    ['no symbols', { ...symbols, result: { kind: 'symbols', symbols: [] } }],
    [
      'too many symbols',
      {
        ...symbols,
        result: {
          kind: 'symbols',
          symbols: Array(MAX_SYMBOLS + 1).fill(goodSymbol),
        },
      },
    ],
    ['a symbol that is null', symbol(null as unknown as object)],
    ['a symbol without a label', symbol({ ...goodSymbol, label: undefined })],
    [
      'a symbol with a long label',
      symbol({ ...goodSymbol, label: 'l'.repeat(MAX_TEXT + 1) }),
    ],
    ['a fractional count', symbol({ ...goodSymbol, count: 0.5 })],
    ['a negative count', symbol({ ...goodSymbol, count: -1 })],
    ['a symbol probability above 1', symbol({ ...goodSymbol, exactly: 2 })],
    ['a symbol at-least out of range', symbol({ ...goodSymbol, atLeast: -1 })],
    ['a symbol at-most out of range', symbol({ ...goodSymbol, atMost: 1.5 })],
  ];
  for (const [what, data] of refused)
    it(`refuses ${what}`, () => {
      expect(parseOverlayMessage(data)).toBeUndefined();
    });
});

describe('what the overlay shows', () => {
  const shown = rollMessage(boxcars, false) as RollMessage;
  const next = rollMessage(roll(twoD6, [0, 1], { id: 'r2' }), false);
  const hidden = rollMessage(
    roll(twoD6, [0, 1], { id: 'r3', hidden: true }),
    false,
  );
  const request = { v: 1, type: 'request' } as const;

  it('shows each new roll', () => {
    expect(nextShown(undefined, shown, 'wait')).toBe(shown);
    expect(nextShown(shown, next, 'placeholder')).toBe(next);
  });

  it('keeps what it shows when another overlay asks for the latest roll', () => {
    expect(nextShown(shown, request, 'wait')).toBe(shown);
    expect(nextShown(undefined, request, 'placeholder')).toBeUndefined();
  });

  it('shows nothing for a hidden roll, or its placeholder, never the roll before', () => {
    expect(nextShown(shown, hidden, 'wait')).toBeUndefined();
    expect(nextShown(shown, hidden, 'placeholder')).toBe(hidden);
  });
});

describe('the rare-roll highlight', () => {
  it('calls out a total in the high or the low tail, as 1 in N', () => {
    expect(rareOf((rollMessage(boxcars, false) as RollMessage).result)).toEqual(
      { direction: 'high', oneIn: 36 },
    );
    const snakeEyes = rollMessage(roll(twoD6, [0, 0]), false) as RollMessage;
    expect(rareOf(snakeEyes.result)).toEqual({ direction: 'low', oneIn: 36 });
  });

  it('leaves an ordinary roll alone', () => {
    const seven = rollMessage(roll(twoD6, [2, 3]), false) as RollMessage;
    expect(rareOf(seven.result)).toBeUndefined();
  });

  it('takes the rarest of several symbols', () => {
    expect(
      rareOf({
        kind: 'symbols',
        symbols: [
          { label: 'a', count: 0, exactly: 0.5, atLeast: 1, atMost: 0.5 },
          { label: 'b', count: 5, exactly: 0.03, atLeast: 0.03, atMost: 1 },
          { label: 'c', count: 0, exactly: 0.01, atLeast: 1, atMost: 0.01 },
          { label: 'd', count: 6, exactly: 0.04, atLeast: 0.04, atMost: 1 },
        ],
      }),
    ).toEqual({ direction: 'low', oneIn: 100 });
  });
});

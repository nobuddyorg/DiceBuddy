import { describe, expect, it } from 'vitest';

import type { PlayerRecord, SessionRecord } from '@/storage/schema';

import {
  colourFor,
  PLAYER_COLOURS,
  turnAfterRemoval,
  turnAfterRoll,
  turnTaken,
} from './players';

const player = (id: string, order: number): PlayerRecord => ({
  id,
  sessionId: 's',
  name: id,
  colour: '#000000',
  order,
});
const [ana, ben, cy] = [player('ana', 1), player('ben', 2), player('cy', 3)];

const session = (change: Partial<SessionRecord> = {}): SessionRecord => ({
  id: 's',
  name: 'Game night',
  createdAt: 0,
  kind: 'play',
  passAndPlay: true,
  ...change,
});

describe('player colours', () => {
  it('go in turn, round to the first after the last', () => {
    expect(PLAYER_COLOURS).toEqual([
      '#0072b2',
      '#c75b00',
      '#00805d',
      '#b3487f',
      '#4a7fa3',
      '#7a6a00',
    ]);
    expect(colourFor(0)).toBe('#0072b2');
    expect(colourFor(1)).toBe('#c75b00');
    expect(colourFor(5)).toBe('#7a6a00');
    expect(colourFor(6)).toBe('#0072b2');
  });
});

describe('the turn after a roll', () => {
  it('passes to the next player, and from the last back to the first', () => {
    expect(turnAfterRoll(session(), [ana, ben, cy], ana)).toBe(ben);
    expect(turnAfterRoll(session(), [ana, ben, cy], ben)).toBe(cy);
    expect(turnAfterRoll(session(), [ana, ben, cy], cy)).toBe(ana);
    expect(turnAfterRoll(session(), [ana, ben], ben)).toBe(ana);
  });

  it('stays without pass-and-play, with a single player, or with nobody’s turn', () => {
    expect(
      turnAfterRoll(session({ passAndPlay: false }), [ana, ben], ana),
    ).toBeUndefined();
    expect(turnAfterRoll(session(), [ana], ana)).toBeUndefined();
    expect(turnAfterRoll(session(), [ana, ben], undefined)).toBeUndefined();
  });
});

describe('whether a session already has a turn when a player joins', () => {
  it('has none when nobody’s turn is set, in the session shown or another', () => {
    expect(turnTaken(session(), [ana], 's')).toBe(false);
    expect(turnTaken(session(), [ana], 'other')).toBe(false);
  });

  it('has one when the turn is a present player’s, whichever of them', () => {
    expect(turnTaken(session({ activePlayerId: 'ana' }), [ana], 's')).toBe(
      true,
    );
    expect(
      turnTaken(session({ activePlayerId: 'ben' }), [ana, ben, cy], 's'),
    ).toBe(true);
  });

  it('has none when the turn is of a player since removed', () => {
    expect(turnTaken(session({ activePlayerId: 'gone' }), [ana], 's')).toBe(
      false,
    );
  });

  it('keeps the turn of a session that is not the one shown, whoever it names', () => {
    expect(turnTaken(session({ activePlayerId: 'gone' }), [ana], 'other')).toBe(
      true,
    );
    expect(turnTaken(session({ activePlayerId: 'gone' }), [], undefined)).toBe(
      true,
    );
  });
});

describe('the turn after the player whose turn it is leaves', () => {
  it('goes to the player who takes their place, or round to the first', () => {
    expect(turnAfterRemoval([ana, cy], 1)).toBe(cy);
    expect(turnAfterRemoval([ana, ben], 0)).toBe(ana);
    expect(turnAfterRemoval([ana, ben], 2)).toBe(ana);
  });

  it('goes to nobody when no one is left', () => {
    expect(turnAfterRemoval([], 0)).toBeUndefined();
  });
});

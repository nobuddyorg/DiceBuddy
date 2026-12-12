import type { PlayerRecord, SessionRecord } from '@/storage/schema';

/*
 * The players of a session: the colours they get, and whose turn it is, by the rules AppState applies when a roll is
 * added, a player joins or a player leaves.
 */

/** The colours players get in turn, as they join; they tell players apart in the log and the charts. */
export const PLAYER_COLOURS = [
  '#0072b2',
  '#c75b00',
  '#00805d',
  '#b3487f',
  '#4a7fa3',
  '#7a6a00',
];

/** The colour of the player who joins after `count` others: the next in PLAYER_COLOURS, round to the first. */
export function colourFor(count: number): string {
  return PLAYER_COLOURS[count % PLAYER_COLOURS.length];
}

/** After a roll by `active` in pass-and-play, the next player in `order`, round to the first; else nobody moves. */
export function turnAfterRoll(
  session: SessionRecord,
  order: readonly PlayerRecord[],
  active: PlayerRecord | undefined,
): PlayerRecord | undefined {
  if (!session.passAndPlay || order.length < 2 || !active) return undefined;
  return order[(order.indexOf(active) + 1) % order.length];
}

/**
 * Whether `session` already has a turn for a player of `before` (its players before one joined). A session that is
 * not the one shown keeps whatever turn it has, as its players are not at hand to check it against.
 */
export function turnTaken(
  session: SessionRecord,
  before: readonly PlayerRecord[],
  shownSessionId: string | undefined,
): boolean {
  if (session.activePlayerId === undefined) return false;
  return (
    session.id !== shownSessionId ||
    before.some((player) => player.id === session.activePlayerId)
  );
}

/**
 * When the player at `index` leaves while it is their turn, the turn goes to whoever takes their place in `remaining`
 * (the next player, round to the first), or to nobody when no one is left.
 */
export function turnAfterRemoval(
  remaining: readonly PlayerRecord[],
  index: number,
): PlayerRecord | undefined {
  return remaining.at(index % Math.max(1, remaining.length));
}

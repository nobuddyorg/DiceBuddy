import type { PickState } from '@/components/pick/machine';

/**
 * The turn order a pick hands to the turn clock, by finger index, or undefined when the round decided none (teams, or
 * no result yet). A drawn order is taken as drawn. When only the start player was drawn, the others follow round the
 * table clockwise from them, as their fingers lay around the middle of the screen – how most games pass the turn.
 */
export function turnOrder(state: PickState): number[] | undefined {
  const outcome = state.outcome;
  if (state.phase !== 'result' || !outcome || outcome.teams) return undefined;
  if (outcome.mode === 'order') return [...outcome.order];
  return clockwiseFrom(state.fingers, outcome.order[0]);
}

/**
 * Points in clockwise order round their centre, starting at `first`. Screen y runs downwards, so a growing angle of
 * atan2 turns clockwise on the screen.
 */
export function clockwiseFrom(
  points: readonly { readonly x: number; readonly y: number }[],
  first: number,
): number[] {
  const cx = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const cy = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const angle = (index: number) => {
    const turn =
      Math.atan2(points[index].y - cy, points[index].x - cx) -
      Math.atan2(points[first].y - cy, points[first].x - cx);
    // From the first point on, round a full turn: just under 2π for the one right before it.
    return turn < 0 ? turn + 2 * Math.PI : turn;
  };
  const others = points
    .map((_, index) => index)
    .filter((index) => index !== first)
    .sort((a, b) => angle(a) - angle(b));
  return [first, ...others];
}

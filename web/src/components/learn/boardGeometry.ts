// The dice board's layout: where the pegs, the bins and their floor go for a width, all in CSS pixels.

/** The board's layout for a width: everything in CSS pixels, derived from the width and the number of rows alone. */
export interface Geometry {
  readonly width: number;
  readonly height: number;
  readonly left: number;
  readonly slot: number;
  readonly rows: number;
  /** y of the top peg row. */
  readonly top: number;
  readonly rowGap: number;
  /** y below the last peg row, where the balls leave the field. */
  readonly exit: number;
  /** y where the bins' walls begin. */
  readonly binTop: number;
  /** The bins' floor. */
  readonly base: number;
  readonly ballR: number;
  readonly pegR: number;
}

/** A height that suits the width: tall enough on a phone for pegs and bars, not taller than a laptop screen wants. */
export function boardHeight(width: number): number {
  return Math.round(Math.min(500, Math.max(340, width * 0.72)));
}

export function boardGeometry(width: number, rows: number): Geometry {
  const height = boardHeight(width);
  const pad = 10;
  const bins = rows + 1;
  const slot = (width - 2 * pad) / bins;
  const base = height - 22;
  const ballR = Math.min(6.5, Math.max(2, slot * 0.26));
  const top = pad + Math.min(40, Math.max(24, slot * 1.4));
  const available = base - top;
  // A triangle of pegs as wide as the board, squeezed flatter when many rows would crowd out the bars.
  const field = rows === 0 ? 0 : Math.min(rows * slot * 0.87, available * 0.46);
  const rowGap = rows === 0 ? 0 : field / rows;
  const pegR = Math.min(2.6, Math.max(1, Math.min(slot, rowGap || slot) * 0.1));
  const exit = top + field;
  const binTop = exit + Math.max(8, ballR * 2);
  return {
    width,
    height,
    left: pad,
    slot,
    rows,
    top,
    rowGap,
    exit,
    binTop,
    base,
    ballR,
    pegR,
  };
}

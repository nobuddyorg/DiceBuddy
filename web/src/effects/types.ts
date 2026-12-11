/** Where an effect goes off: a point on the stage, the ring's colour, and how big (1 for the winner). */
export interface Burst {
  readonly x: number;
  readonly y: number;
  readonly colour: string;
  readonly power: number;
}

export interface StageSize {
  readonly width: number;
  readonly height: number;
}

/**
 * One firing effect: a little particle system drawn on a shared 2D canvas. The canvas is cleared before each frame,
 * so a renderer draws its whole state every time.
 */
export interface EffectRenderer {
  fire(burst: Burst, size: StageSize): void;
  /** Advances by `dt` seconds and draws; false once there is nothing left to draw, so the loop can rest. */
  draw(ctx: CanvasRenderingContext2D, dt: number, size: StageSize): boolean;
}

/** Builds a renderer; `random` returns [0, 1) and is for looks only, never for who wins. */
export type EffectFactory = (random: () => number) => EffectRenderer;

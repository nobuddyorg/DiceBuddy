// Whether this browser can draw the 3D dice, asked once: the canvas and WebGL context the question creates become the
// renderer's, so there is only ever one.

let probe:
  | { canvas: HTMLCanvasElement; context: WebGL2RenderingContext }
  | null
  | undefined;

/** The one canvas and WebGL 2 context for the dice, or null where WebGL is unavailable (or was lost for good). */
export function diceContext() {
  if (probe !== undefined) return probe;
  probe = null;
  if (typeof document === 'undefined') return probe;
  try {
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('webgl2', {
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      powerPreference: 'default',
    });
    if (context) probe = { canvas, context };
  } catch {
    // Blocked or broken WebGL: the rolls keep their 2D tumble.
  }
  return probe;
}

/** Forgets a context that was lost, so the next roll falls back to 2D instead of drawing into nothing. */
export function forgetDiceContext() {
  probe = null;
}

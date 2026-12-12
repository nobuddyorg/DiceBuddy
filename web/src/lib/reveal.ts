/** Where something lies on the screen, in px from the viewport's top, as getBoundingClientRect gives it. */
export interface Span {
  readonly top: number;
  readonly bottom: number;
}

/**
 * How far to scroll (down positive) so a new result is seen without losing the controls that made it. A result below
 * the visible part of the page comes up until its bottom shows, but never so far that the top of `keep` (the Roll
 * button) leaves the top: on a short screen the button stays and as much of the result as fits shows under it. A
 * result above the visible part (rolled by shake or a key while scrolled down) comes back down to its top. 0 when it
 * already shows. `keep` lies above the result, as the button does.
 */
export function revealDelta(result: Span, keep: Span, view: Span): number {
  const down = Math.max(
    0,
    Math.min(result.bottom - view.bottom, keep.top - view.top),
  );
  // Never past the result's own top: up to it when it lies above the view, which also caps the way down.
  return Math.min(result.top - view.top, down);
}

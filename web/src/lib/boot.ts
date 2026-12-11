/**
 * Opening the app without the flash of a page that then changes. layout.tsx's head script marks `<html data-booting>`
 * before the first paint, and globals.css keeps the content hidden while it is there; AppShell takes it off once the app
 * is in the reader's language with their saved data in, and the skin's faces have arrived.
 */
export const BOOT_ATTRIBUTE = 'data-booting';

/** Set when the app itself has shown the content: the opening fade (globals.css) starts from it. */
export const BOOTED_ATTRIBUTE = 'data-booted';

/** However the start goes, the content shows after this long (the head script's own timer). */
export const BOOT_LIMIT_MS = 3000;

/** How long the shown page waits for the skin's faces at most: a missing font must not hold it back. */
export const FONT_WAIT_MS = 400;

/**
 * Shows the content: takes `data-booting` off `root` and marks it `data-booted`, so it fades in. Content already shown,
 * by an earlier call or by the head script's timer, is left alone: a fade there would blink what is on screen.
 */
export function showPage(
  root: Pick<Element, 'hasAttribute' | 'removeAttribute' | 'setAttribute'>,
): void {
  if (!root.hasAttribute(BOOT_ATTRIBUTE)) return;
  root.removeAttribute(BOOT_ATTRIBUTE);
  root.setAttribute(BOOTED_ATTRIBUTE, '');
}

/** The blocking head script (layout.tsx): hides the content before the first paint, and shows it after BOOT_LIMIT_MS. */
export function bootScript(): string {
  return `(function(){var d=document.documentElement;d.setAttribute('${BOOT_ATTRIBUTE}','');setTimeout(function(){d.removeAttribute('${BOOT_ATTRIBUTE}');},${BOOT_LIMIT_MS});})();`;
}

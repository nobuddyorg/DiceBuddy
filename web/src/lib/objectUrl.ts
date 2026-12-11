'use client';

/**
 * One object URL per Blob, made the first time it is asked for: a skin's background image read from IndexedDB, shown
 * behind the page and in the editor's preview. Kept for the page's life rather than revoked on unmount, which a
 * component shown twice (or remounted in development) would otherwise break; a few images is all a visit ever has.
 */
const urls = new WeakMap<Blob, string>();

export function objectUrl(blob: Blob): string {
  let url = urls.get(blob);
  if (!url) {
    url = URL.createObjectURL(blob);
    urls.set(blob, url);
  }
  return url;
}

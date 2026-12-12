/**
 * The maths of a skin's background image: a photo straight off a phone is tens of megapixels, far more than a page
 * background shows, so it is drawn smaller on a canvas and stored compressed. Only the numbers live here; the canvas
 * work is the editor's (components/skins/image.ts).
 */

/** The longest side a stored background image keeps, in pixels: sharp on a large phone, small enough to store. */
export const MAX_IMAGE_SIDE = 1600;

/** The most a stored image may weigh once compressed. */
export const MAX_IMAGE_BYTES = 2_000_000;

/** The size an image of `width` × `height` is drawn at: scaled down to fit `max` on its longer side, never up. */
export function fitWithin(
  width: number,
  height: number,
  max: number = MAX_IMAGE_SIDE,
): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * The formats tried, in order: WebP where the browser can write it, else JPEG, at a quality that keeps a photo clean
 * at a fraction of the size. A browser that cannot write a type hands back PNG instead, which is then not taken.
 */
export const IMAGE_ENCODINGS = [
  { type: 'image/webp', quality: 0.8 },
  { type: 'image/jpeg', quality: 0.8 },
] as const;

/** Whether an encoded image is one to keep: the type asked for, and within the size stored. */
export function acceptEncoded(
  asked: string,
  blob: { readonly type: string; readonly size: number },
): boolean {
  return blob.type === asked && blob.size <= MAX_IMAGE_BYTES;
}

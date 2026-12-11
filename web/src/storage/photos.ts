// Photos of the dice collection in an export file: the image bytes as base64 in the JSON, and back. Pure but for
// reading a Blob's bytes.

import type { ExportedPhoto, PhotoRecord } from './schema';

/** Bytes per String.fromCharCode call: far below any engine's argument limit. */
export const CHUNK = 0x8000;

/** Bytes as base64. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // Stryker disable next-line EqualityOperator: a pass at the very end adds an empty string, which changes nothing.
  for (let start = 0; start < bytes.length; start += CHUNK)
    binary += String.fromCharCode(...bytes.subarray(start, start + CHUNK));
  return btoa(binary);
}

/** Base64 as bytes; undefined for text that is not base64. */
export function fromBase64(text: string): Uint8Array<ArrayBuffer> | undefined {
  let binary: string | undefined;
  try {
    binary = atob(text);
  } catch {
    // Not base64: nothing to decode.
  }
  return binary === undefined
    ? undefined
    : Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

/** A stored photo as it goes into an export. */
export async function exportPhoto(photo: PhotoRecord): Promise<ExportedPhoto> {
  return {
    id: photo.id,
    type: photo.blob.type,
    width: photo.width,
    height: photo.height,
    data: toBase64(new Uint8Array(await photo.blob.arrayBuffer())),
  };
}

const isSide = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) > 0;

/**
 * A photo from an export, ready to store; undefined for an entry that is not one (a hand-edited or broken file): an
 * owner id, an image type, whole positive sides and base64 that decodes to something.
 */
export function importPhoto(entry: unknown): PhotoRecord | undefined {
  // Anything but an object has none of the fields, and fails below.
  const { id, type, width, height, data } = (entry ?? {}) as Record<
    string,
    unknown
  >;
  if (
    typeof id !== 'string' ||
    typeof type !== 'string' ||
    !type.startsWith('image/') ||
    !isSide(width) ||
    !isSide(height) ||
    typeof data !== 'string'
  )
    return undefined;
  const bytes = fromBase64(data);
  if (!bytes || bytes.length === 0) return undefined;
  return { id, blob: new Blob([bytes], { type }), width, height };
}

// Bytes as text and back, and squeezed: base64 for the images and photos in an export file, base64url for the codes
// in a QR code or a pasted line (a shared session's offer, a skin), and raw deflate to keep those codes small.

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

/** Bytes as base64url without padding: safe in a URL, a QR code or a pasted line. */
export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=/g, '');
}

/**
 * Base64url, with or without its padding, as bytes; throws on anything else. atob decodes base64 without its padding
 * too (the HTML standard's forgiving-base64 decode).
 */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const bytes = fromBase64(text.replace(/-/g, '+').replace(/_/g, '/'));
  if (!bytes) throw new SyntaxError('not base64url');
  return bytes;
}

/** Bytes deflated (raw, no zlib header): what CompressionStream('deflate-raw') makes of them. */
export async function deflateRaw(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Thrown by inflateRaw when the output passes its limit. */
export class InflateLimitError extends Error {
  constructor() {
    super('inflated past its limit');
  }
}

/**
 * Raw deflate inflated, stopping as soon as the output passes `limit` bytes (a small code cannot unpack into
 * something huge); throws on bytes that are not raw deflate.
 */
export async function inflateRaw(
  bytes: Uint8Array,
  limit = Infinity,
): Promise<Uint8Array> {
  const reader = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      void reader.cancel().catch(() => undefined);
      throw new InflateLimitError();
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks as BlobPart[]).arrayBuffer());
}

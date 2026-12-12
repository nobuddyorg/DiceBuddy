/**
 * A skin of one's own, packed to hand to a friend without a server: as a small JSON file (with the background image,
 * if it has one, as a data URL), or as a code short enough for a QR code (the recipe deflated and base64url-encoded
 * behind a prefix, the image left out). Reading either is strict: sizes capped before anything is parsed, the recipe
 * through customSkin.ts's schema and checks, an image only as a JPEG, PNG or WebP data URL. A shared skin cannot bring
 * markup, CSS or script: only colours and references to what the app ships.
 */

import { fromBase64Url, toBase64Url } from '@/share/signal';

import {
  checkCustomSkin,
  parseCustomSkin,
  recipeOf,
  type CustomSkin,
  type CustomSkinIssue,
  type SkinRecipe,
} from './customSkin';
import type { CustomSkinId } from './worldSkins';

/** What a skin code starts with: DiceBuddy, sKin, format 1. */
export const SKIN_CODE_PREFIX = 'DBK1';

/** The longest code read: more than any skin needs, and within what a QR code can hold. */
export const MAX_CODE_LENGTH = 2500;

/** The most a code may inflate to: a recipe is about 1 kB of JSON, so a code that grows past this is not one. */
export const MAX_RECIPE_BYTES = 8192;

/** The longest image data URL read: about 2.2 MB of image, well over a downscaled one. */
export const MAX_IMAGE_LENGTH = 3_000_000;

/** The longest skin file read, image included. */
export const MAX_FILE_LENGTH = 3_100_000;

export type SkinReadError = 'size' | 'format' | 'invalid' | 'image';

export type SkinRead =
  | { readonly ok: true; readonly recipe: SkinRecipe; readonly image?: string }
  | {
      readonly ok: false;
      readonly error: SkinReadError;
      readonly issues?: readonly CustomSkinIssue[];
    };

/** Whether a value is a JPEG, PNG or WebP image as a base64 data URL, within the size read. Never SVG. */
export function isImageDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length <= MAX_IMAGE_LENGTH &&
    /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value)
  );
}

/** Bytes as standard base64. */
export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

/** An image's bytes as a data URL. */
export function imageDataUrl(type: string, bytes: Uint8Array): string {
  return `data:${type};base64,${toBase64(bytes)}`;
}

/** The type and bytes of an image data URL (isImageDataUrl's kind). */
export function imageBytes(url: string): { type: string; bytes: Uint8Array } {
  const comma = url.indexOf(',');
  const binary = atob(url.slice(comma + 1));
  return {
    type: url.slice('data:'.length, url.indexOf(';')),
    bytes: Uint8Array.from(binary, (char) => char.charCodeAt(0)),
  };
}

/** The id a recipe is checked under: any id of the right shape will do, each device gives it its own. */
const CHECK_ID: CustomSkinId = 'my-check';

/** A recipe from outside, through the schema and the checks. */
function judge(raw: unknown, image?: string): SkinRead {
  const recipe = parseCustomSkin(raw);
  if (!recipe) return { ok: false, error: 'invalid' };
  const issues = checkCustomSkin(
    { ...recipe, id: CHECK_ID },
    image !== undefined,
  );
  if (issues.length > 0) return { ok: false, error: 'invalid', issues };
  return image === undefined
    ? { ok: true, recipe }
    : { ok: true, recipe, image };
}

/** What a skin file holds, as far as it is read; anything else in it is ignored. */
interface SkinFileFields {
  readonly app?: unknown;
  readonly kind?: unknown;
  readonly version?: unknown;
  readonly skin?: unknown;
  readonly image?: unknown;
}

/** A skin as the text of a file: what it is, its recipe, and its background image if it has one. */
export function skinFile(skin: CustomSkin, image?: string): string {
  return JSON.stringify(
    {
      app: 'DiceBuddy',
      kind: 'skin',
      version: 1,
      skin: recipeOf(skin),
      // Left out of the text when there is none: JSON has no undefined.
      image,
    },
    null,
    2,
  );
}

/** A skin file's text read back: refused if too big, not a DiceBuddy skin, or a skin that fails its checks. */
export function readSkinFile(text: string): SkinRead {
  if (text.length > MAX_FILE_LENGTH) return { ok: false, error: 'size' };
  let file: SkinFileFields | null | undefined;
  try {
    file = JSON.parse(text) as SkinFileFields | null;
  } catch {
    // Not JSON: left undefined, and refused as not a skin file just below.
  }
  if (file?.app !== 'DiceBuddy' || file.kind !== 'skin' || file.version !== 1)
    return { ok: false, error: 'format' };
  if (file.image !== undefined && !isImageDataUrl(file.image))
    return { ok: false, error: 'image' };
  return judge(file.skin, file.image);
}

async function deflate(text: string): Promise<Uint8Array> {
  const stream = new Blob([text])
    .stream()
    .pipeThrough(new CompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

class TooLarge extends Error {}

/** Inflates, but stops as soon as the output passes `limit` bytes: a small code cannot unpack into something huge. */
async function inflate(bytes: Uint8Array, limit: number): Promise<string> {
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
      throw new TooLarge();
    }
    chunks.push(value);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(
    await new Blob(chunks as BlobPart[]).arrayBuffer(),
  );
}

/** A skin as a code for a QR code or to paste: its recipe, without the image. */
export async function encodeSkinCode(skin: CustomSkin): Promise<string> {
  return `${SKIN_CODE_PREFIX}${toBase64Url(await deflate(JSON.stringify(recipeOf(skin))))}`;
}

/** A skin code read back, scanned or pasted: refused if too long, not a skin code, or a skin that fails its checks. */
export async function readSkinCode(code: string): Promise<SkinRead> {
  const text = code.trim();
  if (text.length > MAX_CODE_LENGTH) return { ok: false, error: 'size' };
  if (!text.startsWith(SKIN_CODE_PREFIX)) return { ok: false, error: 'format' };
  let raw: unknown;
  try {
    raw = JSON.parse(
      await inflate(
        fromBase64Url(text.slice(SKIN_CODE_PREFIX.length)),
        MAX_RECIPE_BYTES,
      ),
    );
  } catch (error) {
    return { ok: false, error: error instanceof TooLarge ? 'size' : 'format' };
  }
  return judge(raw);
}

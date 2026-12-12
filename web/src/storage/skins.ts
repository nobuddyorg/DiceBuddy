import { checkCustomSkin, parseCustomSkin } from '@/appearance/customSkin';
import {
  imageBytes,
  imageDataUrl,
  isImageDataUrl,
} from '@/appearance/skinCodec';
import type { CustomSkinId } from '@/appearance/worldSkins';

import type { ExportedSkin, SkinRecord } from './schema';

/**
 * A stored skin as the full export carries it: the image, a Blob in IndexedDB, as a data URL when `images` is asked
 * for, else left out (the skin then comes back without it).
 */
export async function exportSkin(
  record: SkinRecord,
  images: boolean,
): Promise<ExportedSkin> {
  const { image, ...skin } = record;
  if (!images || !image) return skin;
  return {
    ...skin,
    image: imageDataUrl(image.type, new Uint8Array(await image.arrayBuffer())),
  };
}

/**
 * A skin from an import, held to the same rules as one from a skin file (appearance/skinCodec.ts): the schema, an id of a
 * skin made on a device, a raster image if any, and the checks; undefined if it fails any, so one bad skin is left
 * out rather than the whole import refused.
 */
export function importSkin(raw: unknown): SkinRecord | undefined {
  const recipe = parseCustomSkin(raw);
  if (!recipe) return undefined;
  // A recipe was read from it, so it is an object.
  const { id, createdAt, image } = raw as Record<string, unknown>;
  if (image !== undefined && !isImageDataUrl(image)) return undefined;
  // The id's shape is among what checkCustomSkin checks.
  const skin = { ...recipe, id: id as CustomSkinId };
  if (checkCustomSkin(skin, image !== undefined).length > 0) return undefined;
  const created = Number.isFinite(createdAt) ? (createdAt as number) : 0;
  if (image === undefined) return { ...skin, createdAt: created };
  const { type, bytes } = imageBytes(image);
  return {
    ...skin,
    createdAt: created,
    image: new Blob([bytes as BlobPart], { type }),
  };
}

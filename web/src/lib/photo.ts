import { photoSize } from '@/state/collection';

/** JPEG at this quality: a 512 px photo of a die in a few dozen kilobytes, without visible blocks. */
const QUALITY = 0.85;

/**
 * A photo taken or chosen on the device, downscaled there to fit the collection's size (state/collection.ts) and
 * re-encoded as JPEG, which drops whatever metadata the original carried (location included). Nothing is uploaded.
 * The bitmap follows the photo's EXIF orientation, so a portrait shot stays upright.
 */
export async function downscalePhoto(
  file: Blob,
): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  const { width, height } = photoSize(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('no 2D canvas');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', QUALITY),
  );
  if (!blob) throw new Error('the photo could not be encoded');
  return { blob, width, height };
}

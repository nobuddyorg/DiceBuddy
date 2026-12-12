import {
  acceptEncoded,
  fitWithin,
  IMAGE_ENCODINGS,
} from '@/appearance/imageFit';

/** The image types read from a file: photos and screenshots. Never SVG, which can carry script. */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;

export class ImageError extends Error {}

/**
 * A picked image redrawn smaller on a canvas and compressed (appearance/imageFit.ts): what a skin's background keeps. Drawn
 * on the device, never uploaded; redrawing also means only pixels are kept, whatever else the file held.
 */
export async function downscaleImage(file: Blob): Promise<Blob> {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type))
    throw new ImageError('type');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageError('decode');
  }
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new ImageError('canvas');
  context.imageSmoothingQuality = 'high';
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  for (const { type, quality } of IMAGE_ENCODINGS) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, type, quality),
    );
    if (blob && acceptEncoded(type, blob)) return blob;
  }
  throw new ImageError('encode');
}

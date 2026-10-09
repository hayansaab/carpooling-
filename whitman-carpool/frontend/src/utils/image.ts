/** Side length of stored profile photos; plenty for the largest avatar on a retina screen. */
const AVATAR_SIZE = 512;

/**
 * Crops a photo to a centered square and shrinks it to AVATAR_SIZE, so an
 * upload is tens of KB however big the original was. WebP where the browser
 * can encode it, JPEG otherwise.
 */
export async function prepareAvatar(file: File): Promise<Blob> {
  const bitmap = await readPhoto(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(AVATAR_SIZE, side);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser couldn’t process the photo.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  return encode(canvas);
}

/** Longest side of stored item photos; sharp on a phone, a few hundred KB. */
const ITEM_PHOTO_SIZE = 1600;

/** Shrinks an item photo to ITEM_PHOTO_SIZE on its long side, keeping its shape. */
export async function prepareItemPhoto(file: File): Promise<Blob> {
  const bitmap = await readPhoto(file);
  const scale = Math.min(1, ITEM_PHOTO_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser couldn’t process the photo.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return encode(canvas, 0.82);
}

async function readPhoto(file: File): Promise<ImageBitmap> {
  try {
    // Respect EXIF rotation, so phone photos aren't sideways.
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('That file couldn’t be read as a photo. Try a JPEG or PNG.');
  }
}

/** WebP where the browser can encode it, JPEG otherwise. */
async function encode(canvas: HTMLCanvasElement, quality = 0.85): Promise<Blob> {
  const toBlob = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  // Browsers that can't encode WebP quietly return PNG instead.
  const webp = await toBlob('image/webp');
  const blob = webp?.type === 'image/webp' ? webp : await toBlob('image/jpeg');
  if (!blob) throw new Error('Your browser couldn’t process the photo.');
  return blob;
}

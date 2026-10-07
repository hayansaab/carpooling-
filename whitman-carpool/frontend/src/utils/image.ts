/** Side length of stored profile photos; plenty for the largest avatar on a retina screen. */
const AVATAR_SIZE = 512;

/**
 * Crops a photo to a centered square and shrinks it to AVATAR_SIZE, so an
 * upload is tens of KB however big the original was. WebP where the browser
 * can encode it, JPEG otherwise.
 */
export async function prepareAvatar(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    // Respect EXIF rotation, so phone photos aren't sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('That file couldn’t be read as a photo. Try a JPEG or PNG.');
  }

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

  const encode = (type: string) =>
    new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.85));
  // Browsers that can't encode WebP quietly return PNG instead.
  const webp = await encode('image/webp');
  const blob = webp?.type === 'image/webp' ? webp : await encode('image/jpeg');
  if (!blob) throw new Error('Your browser couldn’t process the photo.');
  return blob;
}

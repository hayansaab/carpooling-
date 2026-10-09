// Image types the app accepts for uploads. The bytes are checked too, so a
// mislabeled file can't be stored as an image.
export const IMAGE_TYPES: Record<string, { ext: string; matches: (b: Buffer) => boolean }> = {
  'image/webp': { ext: 'webp', matches: (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  'image/jpeg': { ext: 'jpg', matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/png': { ext: 'png', matches: (b) => b.toString('hex', 0, 8) === '89504e470d0a1a0a' },
};

export function imageTypeOf(contentType: string | undefined, body: unknown) {
  const type = IMAGE_TYPES[contentType ?? ''];
  if (!type || !Buffer.isBuffer(body) || body.length === 0 || !type.matches(body)) return null;
  return type;
}

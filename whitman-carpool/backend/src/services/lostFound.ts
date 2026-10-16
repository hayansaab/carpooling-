// Shared helpers for the lost & found routes. Posts reuse Marketplace's photo
// limits and 60-day expiry, but keep their own Blob prefix.

import { isOwnBlobUrl } from './blob.js';

export { ownerSelect as posterSelect } from './housing.js';
export { MAX_PHOTOS, MAX_PHOTO_BYTES, isStale, staleCutoff } from './marketplace.js';

export const PHOTO_PREFIX = '/lostfound/';

// Only photos this app uploaded can be attached to a post.
export function isLostFoundPhotoUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com') && u.pathname.startsWith(PHOTO_PREFIX);
  } catch {
    return false;
  }
}

// Uploads are named after the uploader, so a post can't borrow someone else's photos.
export function isUploadedBy(url: string, userId: string): boolean {
  return isOwnBlobUrl(url, `${PHOTO_PREFIX}${userId}`);
}

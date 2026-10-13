// Shared helpers for the marketplace routes. Kept apart from housing and
// carpool so Marketplace can move into its own service later.

import { isOwnBlobUrl } from './blob.js';

export { ownerSelect as sellerSelect, contactSelect } from './housing.js';

export const MAX_PHOTOS = 6;

// Photos arrive shrunk by the browser (1600px, a few hundred KB). Vercel caps
// request bodies at 4.5 MB anyway.
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

// Items drop out of browse this long after they were posted or last renewed.
export const STALE_DAYS = 60;

export function staleCutoff(): Date {
  return new Date(Date.now() - STALE_DAYS * 24 * 60 * 60 * 1000);
}

export function isStale(item: { renewedAt: Date }): boolean {
  return item.renewedAt < staleCutoff();
}

// Only photos this app uploaded can be attached to an item, so listings can't
// hotlink arbitrary images.
export function isMarketPhotoUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com') && u.pathname.startsWith('/market/');
  } catch {
    return false;
  }
}

// Uploads are named after the uploader, so a listing can't borrow someone
// else's photos. Also pins our own Blob store, which the check above can't.
export function isUploadedBy(url: string, userId: string): boolean {
  return isOwnBlobUrl(url, `/market/${userId}`);
}

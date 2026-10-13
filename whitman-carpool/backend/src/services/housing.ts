// Shared helpers for the housing routes. Kept apart from carpool so Housing
// can move into its own service later.

import { isOwnBlobUrl } from './blob.js';

export const MAX_PHOTOS = 8;

// Photos arrive shrunk by the browser (1600px, a few hundred KB). Vercel caps
// request bodies at 4.5 MB anyway.
export const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

// Only photos this app uploaded can be attached to a listing, so listings
// can't hotlink arbitrary images.
export function isHousingPhotoUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname.endsWith('.public.blob.vercel-storage.com') && u.pathname.startsWith('/housing/');
  } catch {
    return false;
  }
}

// Uploads are named after the uploader, so a listing can't borrow someone
// else's photos. Also pins our own Blob store, which the check above can't.
export function isUploadedBy(url: string, userId: string): boolean {
  return isOwnBlobUrl(url, `/housing/${userId}`);
}

// Memorial Building, the same point the frontend uses for campus.
const WHITMAN_CAMPUS = { lat: 46.0708, lng: -118.3297 };

// Straight-line miles to campus, rounded to a tenth.
export function milesToCampus(lat: number, lng: number): number {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat - WHITMAN_CAMPUS.lat);
  const dLng = toRad(lng - WHITMAN_CAMPUS.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(WHITMAN_CAMPUS.lat)) * Math.cos(toRad(lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(h)) * 10) / 10;
}

export const ownerSelect = {
  id: true,
  name: true,
  classYear: true,
  major: true,
  pronouns: true,
  isVerified: true,
  avatarUrl: true,
};

export const contactSelect = { ...ownerSelect, phone: true, email: true };

// Midnight today, server time. Listings whose end date is before this have
// expired and drop out of browse.
export function startOfToday(): Date {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return today;
}

export function isExpired(listing: { availableTo: Date | null }): boolean {
  return listing.availableTo != null && listing.availableTo < startOfToday();
}

// The exact address and coordinates go only to the owner and to people the
// owner has accepted. Everyone else sees the neighborhood and distance.
export function hidePrivate<T extends { address: string | null; lat: number | null; lng: number | null }>(
  listing: T,
  canSeePrivate: boolean
): T {
  if (canSeePrivate) return listing;
  return { ...listing, address: null, lat: null, lng: null };
}

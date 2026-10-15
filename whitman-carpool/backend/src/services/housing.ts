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

// About 330 m by 310 m at Walla Walla's latitude: enough to place a listing
// on the map by neighborhood without pointing at the house.
const AREA_LAT_STEP = 0.003;
const AREA_LNG_STEP = 0.004;

// The center of the grid cell the listing falls in. Snapping, not random
// jitter, so repeated requests can't be averaged back to the real spot.
export function approximateArea(lat: number | null, lng: number | null): { lat: number; lng: number } | null {
  if (lat == null || lng == null) return null;
  const snap = (v: number, step: number) => Number(((Math.floor(v / step) + 0.5) * step).toFixed(6));
  return { lat: snap(lat, AREA_LAT_STEP), lng: snap(lng, AREA_LNG_STEP) };
}

// The exact address and coordinates go only to the owner and to people the
// owner has accepted. Everyone else sees the neighborhood, the distance, and
// the approximate area for the map.
export function hidePrivate<T extends { address: string | null; lat: number | null; lng: number | null }>(
  listing: T,
  canSeePrivate: boolean
): T & { area: { lat: number; lng: number } | null } {
  const area = approximateArea(listing.lat, listing.lng);
  if (canSeePrivate) return { ...listing, area };
  return { ...listing, address: null, lat: null, lng: null, area };
}

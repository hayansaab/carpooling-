// Shared helpers for the housing routes. Kept apart from carpool so Housing
// can move into its own service later.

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

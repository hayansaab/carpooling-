// Contribution math for riding part of a route. Mirrors backend/src/services/segments.ts.

/** A place on a ride's route, as returned with ride details. */
export interface RoutePoint {
  stopId: string | null;
  name: string;
  miles: number;
  /** Contribution from the origin to here, or null when the ride has none. */
  price: number | null;
  /** Seats open on the stretch leaving this point (null at the destination). */
  seatsOnward?: number | null;
}

/** Share of the full contribution for the first `miles` of the trip, to the nearest dollar. */
export function proportionalPrice(full: number, miles: number, totalMiles: number): number {
  if (totalMiles <= 0) return full;
  return Math.round((full * Math.min(miles, totalMiles)) / totalMiles);
}

/** Contribution for riding from point `from` to point `to`, never below the driver's minimum. */
export function segmentPrice(points: RoutePoint[], from: number, to: number, minimum?: number | null): number | null {
  const start = points[from]?.price;
  const end = points[to]?.price;
  if (start == null || end == null) return null;
  return Math.max(minimum ?? 0, Math.round((end - start) * 100) / 100);
}

/** Seats open on every stretch between two points. */
export function segmentSeats(points: RoutePoint[], from: number, to: number): number {
  let open = Infinity;
  for (let i = from; i < to; i++) open = Math.min(open, points[i].seatsOnward ?? 0);
  return open === Infinity ? 0 : open;
}

export function formatMoney(amount: number): string {
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

/** Parses a dollar amount; null for blank, NaN for junk. */
export function parseMoney(raw: string): number | null {
  const text = raw.trim();
  if (text === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(text) ? Number(text) : NaN;
}

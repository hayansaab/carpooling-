/**
 * Route segments: a ride runs origin → stops → destination, and a passenger
 * can ride any stretch of it. Seats are shared per stretch, so someone
 * dropped off in Pasco frees their seat for someone picked up there.
 */

export interface StopLike {
  id: string;
  name: string;
  milesFromOrigin: number;
  priceFromOrigin: number | null;
}

export interface RideLike {
  origin: string;
  destination: string;
  totalSeats: number;
  contributionAmount: number | null;
  minContribution: number | null;
  estimatedMiles: number | null;
}

export interface ParticipantLike {
  seatsRequested: number;
  pickupStopId: string | null;
  dropoffStopId: string | null;
}

/** A place on the route. `stopId` is null for the origin and destination. */
export interface RoutePoint {
  stopId: string | null;
  name: string;
  miles: number;
  price: number | null;
}

/** Origin, stops in driving order, then destination. */
export function routePoints(ride: RideLike, stops: StopLike[]): RoutePoint[] {
  const sorted = [...stops].sort((a, b) => a.milesFromOrigin - b.milesFromOrigin);
  const last = sorted[sorted.length - 1];
  const totalMiles = ride.estimatedMiles ?? (last ? last.milesFromOrigin : 0);
  return [
    { stopId: null, name: ride.origin, miles: 0, price: ride.contributionAmount == null ? null : 0 },
    ...sorted.map((s) => ({
      stopId: s.id,
      name: s.name,
      miles: s.milesFromOrigin,
      price: ride.contributionAmount == null ? null : s.priceFromOrigin ?? proportionalPrice(ride.contributionAmount, s.milesFromOrigin, totalMiles),
    })),
    { stopId: null, name: ride.destination, miles: totalMiles, price: ride.contributionAmount },
  ];
}

/** Share of the full contribution for the first `miles` of the trip, to the nearest dollar. */
export function proportionalPrice(full: number, miles: number, totalMiles: number): number {
  if (totalMiles <= 0) return full;
  return Math.round((full * Math.min(miles, totalMiles)) / totalMiles);
}

/** Contribution for riding from point `from` to point `to` (indexes into routePoints). */
export function segmentPrice(ride: RideLike, points: RoutePoint[], from: number, to: number): number | null {
  const start = points[from].price;
  const end = points[to].price;
  if (start == null || end == null) return null;
  const price = Math.round((end - start) * 100) / 100;
  return Math.max(ride.minContribution ?? 0, price);
}

/** Index of a participant's pickup and dropoff in routePoints. */
export function participantRange(points: RoutePoint[], p: Pick<ParticipantLike, 'pickupStopId' | 'dropoffStopId'>): [number, number] {
  const from = p.pickupStopId ? points.findIndex((pt) => pt.stopId === p.pickupStopId) : 0;
  const to = p.dropoffStopId ? points.findIndex((pt) => pt.stopId === p.dropoffStopId) : points.length - 1;
  // A stop that no longer exists falls back to the full route.
  return [from < 0 ? 0 : from, to < 0 ? points.length - 1 : to];
}

/**
 * Seats free on every stretch between points `from` and `to`, given the
 * passengers already confirmed.
 */
export function seatsFree(
  totalSeats: number,
  points: RoutePoint[],
  confirmed: ParticipantLike[],
  from = 0,
  to = points.length - 1
): number {
  const ranges = confirmed.map((p) => ({ seats: p.seatsRequested, range: participantRange(points, p) }));
  let busiest = 0;
  // Stretch i runs from point i to point i + 1.
  for (let i = from; i < to; i++) {
    const onboard = ranges.reduce((sum, r) => (r.range[0] <= i && i < r.range[1] ? sum + r.seats : sum), 0);
    busiest = Math.max(busiest, onboard);
  }
  return Math.max(0, totalSeats - busiest);
}

/** Case-insensitive "does this place name match the search" check. */
export function placeMatches(name: string, query: string): boolean {
  return name.toLowerCase().includes(query.trim().toLowerCase());
}

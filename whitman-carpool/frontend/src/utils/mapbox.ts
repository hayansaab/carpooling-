// Mapbox place search, driving routes, and towns along a route.
// Everything here is optional: without VITE_MAPBOX_TOKEN the forms fall back
// to plain text and rides are posted without a route.

const TOKEN = import.meta.env.VITE_MAPBOX_TOKEN as string | undefined;
const API = 'https://api.mapbox.com';

export const mapsEnabled = Boolean(TOKEN);

export interface LatLng {
  lat: number;
  lng: number;
}

export interface Place extends LatLng {
  name: string;
}

export interface Route {
  /** [lng, lat] pairs, as Mapbox returns them. */
  coordinates: [number, number][];
  miles: number;
  minutes: number;
}

export interface TownStop extends Place {
  milesFromOrigin: number;
}

/** Whitman's campus, used to bias search results and as the default origin. */
export const WHITMAN: Place = { name: 'Whitman College', lat: 46.0708, lng: -118.3297 };

const METERS_PER_MILE = 1609.344;

interface MapboxFeature {
  text: string;
  place_type: string[];
  center: [number, number];
  address?: string;
  context?: { id: string; text: string; short_code?: string }[];
}

/** "Seattle, WA", "Seattle-Tacoma International Airport, SeaTac, WA", "345 Boyer Ave, Walla Walla, WA". */
function featureName(f: MapboxFeature): string {
  const ctx = (prefix: string) => f.context?.find((c) => c.id.startsWith(prefix));
  const region = ctx('region');
  const state = region?.short_code?.replace(/^US-/, '') ?? region?.text;
  const head = f.place_type.includes('address') && f.address ? `${f.address} ${f.text}` : f.text;
  const town = f.place_type.includes('place') ? null : ctx('place')?.text;
  return [head, town, state].filter(Boolean).join(', ');
}

function toPlace(f: MapboxFeature): Place {
  return { name: featureName(f), lng: f.center[0], lat: f.center[1] };
}

async function geocode(query: string, params: Record<string, string>, signal?: AbortSignal): Promise<MapboxFeature[]> {
  if (!TOKEN) return [];
  const search = new URLSearchParams({ access_token: TOKEN, country: 'us', ...params });
  const res = await fetch(`${API}/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?${search}`, { signal });
  if (!res.ok) throw new Error('Place search failed');
  const data = await res.json();
  return data.features ?? [];
}

// Mapbox's place search no longer returns airports, so the ones students fly
// out of are listed here. Names keep the "(CODE)" suffix the ride cards badge.
const AIRPORTS: (Place & { code: string; terms: string })[] = [
  { code: 'SEA', name: 'Seattle-Tacoma International Airport (SEA)', lat: 47.4502, lng: -122.3088, terms: 'seattle tacoma seatac sea-tac' },
  { code: 'PDX', name: 'Portland International Airport (PDX)', lat: 45.5898, lng: -122.5951, terms: 'portland oregon' },
  { code: 'GEG', name: 'Spokane International Airport (GEG)', lat: 47.6199, lng: -117.5338, terms: 'spokane' },
  { code: 'PSC', name: 'Tri-Cities Airport (PSC)', lat: 46.2647, lng: -119.119, terms: 'tri-cities tri cities pasco' },
  { code: 'ALW', name: 'Walla Walla Regional Airport (ALW)', lat: 46.0949, lng: -118.288, terms: 'walla walla' },
  { code: 'BOI', name: 'Boise Airport (BOI)', lat: 43.5644, lng: -116.2228, terms: 'boise idaho' },
  { code: 'PUW', name: 'Pullman-Moscow Regional Airport (PUW)', lat: 46.7439, lng: -117.1096, terms: 'pullman moscow' },
];

/** Airports for "pdx", "sea-tac", "seattle airport", "spokane intl"…, but not for a bare city name. */
function matchAirports(query: string): Place[] {
  const q = query.trim().toLowerCase();
  const tokens = q.split(/[\s,]+/).filter((t) => t && !['airport', 'international', 'intl', 'regional'].includes(t));
  const asksForAirport = /air|intl|sea-?tac/.test(q);
  return AIRPORTS.filter((a) => {
    if (q === a.code.toLowerCase()) return true;
    if (!asksForAirport) return false;
    const haystack = `${a.name} ${a.terms}`.toLowerCase();
    return tokens.every((t) => haystack.includes(t));
  }).map(({ name, lat, lng }) => ({ name, lat, lng }));
}

/** Autocomplete suggestions for a typed place, nearest to Walla Walla first. */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<Place[]> {
  if (query.trim().length < 2) return [];
  const airports = matchAirports(query);
  const features = await geocode(
    query,
    {
      autocomplete: 'true',
      limit: '5',
      types: 'place,locality,poi,address',
      proximity: `${WHITMAN.lng},${WHITMAN.lat}`,
    },
    signal
  ).catch((err) => {
    if (airports.length > 0 && err?.name !== 'AbortError') return [];
    throw err;
  });
  return [...airports, ...features.map(toPlace)].slice(0, 6);
}

/** The place at a point: a building or address for the locator, a town for route stops. */
export async function placeAt(point: LatLng, kind: 'exact' | 'town' = 'exact'): Promise<Place | null> {
  const [feature] = await geocode(`${point.lng},${point.lat}`, {
    types: kind === 'town' ? 'place' : 'poi,address,place',
    limit: '1',
  });
  if (!feature) return null;
  // Keep the exact point the person chose, but name it after what's there.
  return kind === 'exact' ? { ...point, name: featureName(feature) } : toPlace(feature);
}

/** The fastest driving route between two places. */
export async function bestRoute(from: LatLng, to: LatLng): Promise<Route | null> {
  if (!TOKEN) return null;
  const search = new URLSearchParams({ access_token: TOKEN, geometries: 'geojson', overview: 'simplified' });
  const res = await fetch(
    `${API}/directions/v5/mapbox/driving/${from.lng},${from.lat};${to.lng},${to.lat}?${search}`
  );
  if (!res.ok) throw new Error('Route lookup failed');
  const data = await res.json();
  const route = data.routes?.[0];
  if (!route) return null;
  return {
    coordinates: route.geometry.coordinates.map(([lng, lat]: [number, number]) => [
      Math.round(lng * 1e5) / 1e5,
      Math.round(lat * 1e5) / 1e5,
    ]),
    miles: route.distance / METERS_PER_MILE,
    minutes: route.duration / 60,
  };
}

/** Straight-line distance in miles. */
export function milesBetween(a: LatLng, b: LatLng): number {
  const R = 3958.8;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Where a place sits relative to a route: how far it is from the road, and
 * how far along the drive the closest point is (scaled to driving miles).
 */
export function locateOnRoute(point: LatLng, route: Route): { milesOffRoute: number; milesFromOrigin: number } {
  const coords = route.coordinates.map(([lng, lat]) => ({ lng, lat }));
  if (coords.length === 0) return { milesOffRoute: Infinity, milesFromOrigin: 0 };
  if (coords.length === 1) return { milesOffRoute: milesBetween(point, coords[0]), milesFromOrigin: 0 };

  // Flat projection around the point is accurate enough over a road segment.
  const kx = Math.cos((point.lat * Math.PI) / 180);
  let best = { milesOffRoute: Infinity, along: 0 };
  let along = 0;
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const dx = (b.lng - a.lng) * kx;
    const dy = b.lat - a.lat;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, (((point.lng - a.lng) * kx) * dx + (point.lat - a.lat) * dy) / len2)) : 0;
    const closest = { lng: a.lng + (b.lng - a.lng) * t, lat: a.lat + (b.lat - a.lat) * t };
    const off = milesBetween(point, closest);
    const segment = milesBetween(a, b);
    if (off < best.milesOffRoute) best = { milesOffRoute: off, along: along + segment * t };
    along += segment;
  }
  const scale = along > 0 ? route.miles / along : 0;
  return { milesOffRoute: best.milesOffRoute, milesFromOrigin: best.along * scale };
}

/**
 * Towns the route passes through, in driving order. Samples points along the
 * route, asks Mapbox which town each falls in, and keeps towns whose center
 * is close to the road. Skips the start and end towns.
 */
export async function townsAlongRoute(route: Route): Promise<TownStop[]> {
  const coords = route.coordinates.map(([lng, lat]) => ({ lng, lat }));
  if (coords.length < 2) return [];

  // Distance along the simplified line, scaled to the real driving distance.
  const along = [0];
  for (let i = 1; i < coords.length; i++) along.push(along[i - 1] + milesBetween(coords[i - 1], coords[i]));
  const scale = route.miles / along[along.length - 1];

  const EDGE = 6; // Ignore the first and last few miles: that's the start and end town.
  const step = Math.max(8, route.miles / 40); // At most ~40 lookups per route.
  const samples: { point: LatLng; miles: number }[] = [];
  let seg = 1;
  for (let m = EDGE; m < route.miles - EDGE; m += step) {
    while (seg < coords.length - 1 && along[seg] * scale < m) seg++;
    const start = along[seg - 1] * scale;
    const end = along[seg] * scale;
    const t = end > start ? (m - start) / (end - start) : 0;
    const a = coords[seg - 1];
    const b = coords[seg];
    samples.push({ point: { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t }, miles: m });
  }

  const [startTown, endTown, ...found] = await Promise.all([
    placeAt(coords[0], 'town'),
    placeAt(coords[coords.length - 1], 'town'),
    ...samples.map((s) => placeAt(s.point, 'town').catch(() => null)),
  ]);

  const seen = new Set([startTown?.name, endTown?.name]);
  const stops: TownStop[] = [];
  found.forEach((town, i) => {
    if (!town || seen.has(town.name)) return;
    if (milesBetween(town, samples[i].point) > 10) return;
    seen.add(town.name);
    stops.push({ ...town, milesFromOrigin: Math.round(samples[i].miles) });
  });
  return stops;
}

/** Leaflet tile URL for Mapbox's street map, or its dark style. */
export const tileUrl = (dark = false) =>
  `${API}/styles/v1/mapbox/${dark ? 'dark-v11' : 'streets-v12'}/tiles/512/{z}/{x}/{y}@2x?access_token=${TOKEN ?? ''}`;
export const TILE_ATTRIBUTION =
  '© <a href="https://www.mapbox.com/about/maps/">Mapbox</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

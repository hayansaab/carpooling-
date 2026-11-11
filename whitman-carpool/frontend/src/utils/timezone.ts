// Time zone helpers. Rides store a date and a clock time ("14:30") plus the
// IANA zone that clock time is in; events store exact instants. Everything is
// shown in a named zone so nobody has to guess whose 9 AM it is.

/** Campus time, used when nothing better is known. */
export const CAMPUS_TIME_ZONE = 'America/Los_Angeles';

/** The zone this device is set to. */
export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || CAMPUS_TIME_ZONE;
  } catch {
    return CAMPUS_TIME_ZONE;
  }
}

/** The member's confirmed zone, else this device's. */
export function userTimeZone(user: { timeZone?: string | null } | null | undefined): string {
  return user?.timeZone || deviceTimeZone();
}

function zonePart(tz: string, style: 'shortGeneric' | 'longGeneric' | 'short' | 'long', at = new Date()): string | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: style as Intl.DateTimeFormatOptions['timeZoneName'] }).formatToParts(at);
    return parts.find((p) => p.type === 'timeZoneName')?.value ?? null;
  } catch {
    return null;
  }
}

/** The city part of a zone id: "America/New_York" → "New York". */
export function zoneCity(tz: string): string {
  return (tz.split('/').pop() ?? tz).replace(/_/g, ' ');
}

/** "Pacific Time", falling back to "Pacific Standard Time" or the zone id. */
export function zoneLongName(tz: string): string {
  return zonePart(tz, 'longGeneric') ?? zonePart(tz, 'long') ?? zoneCity(tz);
}

/** "PT", "ET", or "GMT+2" where there's no common abbreviation. */
export function zoneShortName(tz: string, at = new Date()): string {
  const generic = zonePart(tz, 'shortGeneric', at);
  if (generic && generic.length <= 5) return generic;
  return zonePart(tz, 'short', at) ?? generic ?? zoneCity(tz);
}

/** "Pacific Time (Los Angeles)" — the label used in pickers and prompts. */
export function zoneLabel(tz: string): string {
  return `${zoneLongName(tz)} (${zoneCity(tz)})`;
}

/** Offset of `tz` from UTC at `at`, in minutes. */
function offsetMinutes(tz: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(at);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - at.getTime()) / 60_000);
}

/**
 * The instant a wall-clock time happens in a zone, e.g. 2027-01-05 at 09:00 in
 * America/New_York. `date` is "YYYY-MM-DD" or an ISO string whose date part is used.
 */
export function zonedTime(date: string, time: string, tz: string): Date {
  const [y, m, d] = date.slice(0, 10).split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  // Two passes settle the offset across a daylight-saving change.
  let at = new Date(guess - offsetMinutes(tz, new Date(guess)) * 60_000);
  at = new Date(guess - offsetMinutes(tz, at) * 60_000);
  return at;
}

/** "9:00 AM" for an instant, as seen in `tz`. */
export function clockIn(at: Date, tz: string): string {
  return at.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' });
}

/** "YYYY-MM-DD" for an instant, as seen in `tz`. */
function dayIn(at: Date, tz: string): string {
  return at.toLocaleDateString('en-CA', { timeZone: tz });
}

/**
 * A ride's departure in its own zone ("9:00 AM PT"), plus the viewer's local
 * equivalent when they're somewhere else ("12:00 PM ET your time").
 */
export function rideTime(
  ride: { departureDate: string; departureTime: string; timeZone?: string | null },
  viewerZone: string
): { label: string; local: string | null } {
  const rideZone = ride.timeZone || CAMPUS_TIME_ZONE;
  const at = zonedTime(ride.departureDate, ride.departureTime, rideZone);
  const label = `${clockIn(at, rideZone)} ${zoneShortName(rideZone, at)}`;
  if (offsetMinutes(rideZone, at) === offsetMinutes(viewerZone, at)) return { label, local: null };
  const otherDay = dayIn(at, rideZone) !== dayIn(at, viewerZone);
  const day = otherDay ? `${at.toLocaleDateString('en-US', { timeZone: viewerZone, weekday: 'short' })} ` : '';
  return { label, local: `${day}${clockIn(at, viewerZone)} ${zoneShortName(viewerZone, at)} your time` };
}

/** The zone choices for pickers: US zones first, then every other zone. */
export function timeZoneOptions(include: string[] = []): { value: string; label: string }[] {
  const common = [
    'America/Los_Angeles', 'America/Denver', 'America/Phoenix', 'America/Chicago', 'America/New_York',
    'America/Anchorage', 'Pacific/Honolulu',
  ];
  let all: string[] = [];
  try {
    all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
  } catch {
    all = [];
  }
  const rest = [...new Set([...include, ...all])].filter((tz) => !common.includes(tz)).sort();
  return [...common, ...rest].map((tz) => ({ value: tz, label: zoneLabel(tz) }));
}

/** "9:00 AM PT (12:00 PM ET your time)" as one string, for compact lines. */
export function rideTimeText(
  ride: { departureDate: string; departureTime: string; timeZone?: string | null },
  viewerZone: string
): string {
  const { label, local } = rideTime(ride, viewerZone);
  return local ? `${label} (${local})` : label;
}

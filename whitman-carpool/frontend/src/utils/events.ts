// Time and place helpers for Events: which part of the day an event falls in,
// how to say when it is, and how far it is from campus.
import { CampusEvent, EventVenue } from '../types';
import { WHITMAN, milesBetween } from './mapbox';
import { plural } from './format';
import { deviceTimeZone, zoneShortName } from './timezone';

export type When = 'now' | 'tonight' | 'week' | 'later';

export const WHENS: { key: When; label: string; hint: string }[] = [
  { key: 'now', label: 'Now', hint: 'Happening right now' },
  { key: 'tonight', label: 'Tonight', hint: 'Later today' },
  { key: 'week', label: 'This week', hint: 'The next seven days' },
  { key: 'later', label: 'Later', hint: 'Further out' },
];

const HOUR = 3_600_000;
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** The next 4 AM after `now`: "tonight" runs until then, so a 1 AM show still counts. */
function tonightEnds(now: Date): number {
  const fourAm = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 4);
  if (fourAm.getTime() <= now.getTime()) fourAm.setDate(fourAm.getDate() + 1);
  return fourAm.getTime();
}

/** Which slice of time an event belongs to, or 'past' once it's over. */
export function whenOf(event: CampusEvent, now: Date): When | 'past' {
  const start = new Date(event.startsAt).getTime();
  const end = new Date(event.endsAt).getTime();
  const t = now.getTime();
  if (end <= t) return 'past';
  if (start <= t) return 'now';
  if (start < tonightEnds(now)) return 'tonight';
  if (start < startOfDay(now).getTime() + 7 * 24 * HOUR) return 'week';
  return 'later';
}

export const isLive = (event: CampusEvent, now: Date) => whenOf(event, now) === 'now';

const clock = (d: Date) =>
  d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }).replace(':00', '');

/** The zone event times are shown in (this device's), e.g. "PT". */
export const eventZone = (at: Date = new Date()) => zoneShortName(deviceTimeZone(), at);

/** "7 – 9:30 PM PT", or "11 PM – 1 AM PT" when the halves differ. */
export function timeRange(event: CampusEvent): string {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const s = clock(start);
  const e = clock(end);
  const sameHalf = (start.getHours() < 12) === (end.getHours() < 12);
  return `${sameHalf ? `${s.replace(/\s?[AP]M$/, '')} – ${e}` : `${s} – ${e}`} ${eventZone(start)}`;
}

function minutesText(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : plural(h, 'hour');
}

/**
 * The short, live line under an event: "Ends 9:30 PM", "Starts in 40 min",
 * "8 PM", "Thu · 7 PM", or "Sat, Oct 24 · 7 PM".
 */
export function whenLine(event: CampusEvent, now: Date): string {
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const when = whenOf(event, now);
  if (when === 'past') return 'Ended';
  if (when === 'now') {
    const left = Math.round((end.getTime() - now.getTime()) / 60_000);
    return left <= 45 ? `Wrapping up · ${left} min left` : `Until ${clock(end)} ${eventZone(end)}`;
  }
  const until = Math.round((start.getTime() - now.getTime()) / 60_000);
  if (until <= 90 || when === 'tonight') return `Starts in ${minutesText(Math.max(until, 1))}`;
  const day =
    when === 'week'
      ? start.toLocaleDateString('en-US', { weekday: 'short' })
      : start.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const tomorrow = startOfDay(start).getTime() - startOfDay(now).getTime() === 24 * HOUR;
  return `${tomorrow ? 'Tomorrow' : day} · ${clock(start)} ${eventZone(start)}`;
}

/** "Friday, October 16" */
export function longDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

/** Local calendar day as YYYY-MM-DD, for date inputs and the ride handoff. */
export function isoDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/* ------------------------------------------------------------------ */
/* Place                                                               */
/* ------------------------------------------------------------------ */

export const milesFromCampus = (venue: Pick<EventVenue, 'lat' | 'lng'>) => milesBetween(WHITMAN, venue);

/** Far enough that most people would want a car. */
export const RIDE_MILES = 1.5;
export const needsRide = (venue: EventVenue) => !venue.virtual && !venue.onCampus && milesFromCampus(venue) >= RIDE_MILES;

/** "On campus", "12 min walk", or "23 mi away". Straight-line, so a little generous. */
export function distanceLabel(venue: EventVenue): string {
  if (venue.virtual) return 'Online';
  if (venue.onCampus) return 'On campus';
  const miles = milesFromCampus(venue);
  if (miles < RIDE_MILES) return `${Math.max(5, Math.round((miles * 1.25 * 60) / 3 / 5) * 5)} min walk`;
  return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi away`;
}

/** The place name a driver would type, e.g. "Bluewood Ski Area, Dayton, WA". */
export function rideDestination(venue: EventVenue): string {
  if (!venue.address) return venue.name;
  const town = venue.address.split(',').slice(-2).join(',').trim();
  return `${venue.name}, ${town}`;
}

/**
 * Carpool link for an event: Home opens filtered to rides heading there,
 * with a request ready to post if none fit.
 */
export function rideLink(event: CampusEvent): string {
  const params = new URLSearchParams({
    to: rideDestination(event.venue),
    date: isoDay(new Date(event.startsAt)),
    for: event.title,
  });
  return `/rides?${params}`;
}

export function venueLine(venue: EventVenue): string {
  return venue.room ? `${venue.name} · ${venue.room}` : venue.name;
}

/* ------------------------------------------------------------------ */
/* Maps and calendar links                                             */
/* ------------------------------------------------------------------ */

// Directions always go to Google Maps; on phones with the Google Maps app the
// link opens it. For calendars, a web page can't read which app someone uses,
// so Safari on iPhone and iPad gets Apple Calendar and everyone else Google.
const ua = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent);
// iPadOS reports itself as a Mac, so a touch screen is what gives it away.
const isIos = () => /iPhone|iPad|iPod/.test(ua()) || (/Macintosh/.test(ua()) && navigator.maxTouchPoints > 1);
// Chrome, Firefox, and Edge on iOS still say "Safari", so rule them out by name.
const isSafari = () => /Safari/.test(ua()) && !/Chrome|Chromium|CriOS|FxiOS|EdgiOS|EdgA?\/|OPR\//.test(ua());

/**
 * What to ask the maps app to route to. A name and address beats a raw pin,
 * which can land on the building next door; a dropped pin has nothing better.
 */
function destinationOf(venue: EventVenue): string {
  if (venue.address) return `${venue.name}, ${venue.address}`;
  if (venue.onCampus && venue.name !== 'Spot on campus') return `${venue.name}, Whitman College, Walla Walla, WA`;
  return `${venue.lat},${venue.lng}`;
}

/** Directions to the venue in Google Maps. */
export function directionsUrl(venue: EventVenue): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destinationOf(venue))}`;
}

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const placeOf = (event: CampusEvent) =>
  event.venue.virtual
    ? event.venue.link || event.venue.name
    : [event.venue.name, event.venue.room, event.venue.address].filter(Boolean).join(', ');

/** A Google Calendar "new event" page, filled in with this event. */
function googleCalendarUrl(event: CampusEvent): string {
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates: `${stamp(event.startsAt)}/${stamp(event.endsAt)}`,
    details: event.description,
    location: placeOf(event),
  });
  return `https://calendar.google.com/calendar/render?${params}`;
}

/** The event as an .ics document; Safari on iOS opens this in the Calendar app's add sheet. */
function icsDataUrl(event: CampusEvent): string {
  const esc = (text: string) => text.replace(/[\\,;]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Quack Events//EN',
    'BEGIN:VEVENT',
    `UID:${event.id}@events.whitman`,
    `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(event.startsAt)}`,
    `DTEND:${stamp(event.endsAt)}`,
    `SUMMARY:${esc(event.title)}`,
    `LOCATION:${esc(placeOf(event))}`,
    `DESCRIPTION:${esc(event.description)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

/**
 * Open the event in the device's calendar without downloading a file: Apple
 * Calendar's add sheet in Safari on iPhone and iPad, Google Calendar everywhere
 * else (a Mac's Safari would save an .ics file, so it gets Google too).
 */
export function addToCalendar(event: CampusEvent) {
  if (isIos() && isSafari()) {
    window.location.href = icsDataUrl(event);
  } else {
    window.open(googleCalendarUrl(event), '_blank', 'noopener');
  }
}

/** Common Whitman venues, offered as one-tap choices when posting. */
export const CAMPUS_VENUES: EventVenue[] = [
  { name: 'Reid Campus Center', lat: 46.0712, lng: -118.3293, onCampus: true },
  { name: 'Ankeny Field', lat: 46.0718, lng: -118.3307, onCampus: true },
  { name: 'Penrose Library', lat: 46.0705, lng: -118.3282, onCampus: true },
  { name: 'Cordiner Hall', lat: 46.0697, lng: -118.3314, onCampus: true },
  { name: 'Harper Joy Theatre', lat: 46.0693, lng: -118.3327, onCampus: true },
  { name: 'Hunter Conservatory', lat: 46.0701, lng: -118.3319, onCampus: true },
  { name: 'Olin Hall', lat: 46.0702, lng: -118.3298, onCampus: true },
  { name: 'Maxey Hall', lat: 46.0722, lng: -118.3279, onCampus: true },
  { name: 'Sherwood Center', lat: 46.069, lng: -118.327, onCampus: true },
  { name: 'Memorial Building', lat: 46.0709, lng: -118.3303, onCampus: true },
];

/** The venue for an online event; it sits at Whitman so distance math stays sane, but is never pinned. */
export function virtualVenue(name: string, link: string | null): EventVenue {
  return { name: name || 'Online', link, lat: WHITMAN.lat, lng: WHITMAN.lng, onCampus: false, virtual: true };
}

/** Rough campus boundary, used to decide whether a dropped pin is on campus. */
export function looksOnCampus(point: { lat: number; lng: number }): boolean {
  return milesBetween(WHITMAN, point) < 0.35;
}

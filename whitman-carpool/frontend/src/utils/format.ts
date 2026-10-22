// Display helpers shared by ride lists, details, and forms.

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Latest date a post can use, as YYYY-MM-DD: the end of next year. */
export const latestPostDate = () => `${new Date().getFullYear() + 1}-12-31`;
export const TOO_FAR_AHEAD = 'Pick a date no later than next year.';

/** "14:00" → "2:00 PM". Returns the input unchanged if it isn't HH:MM. */
export function formatTime(time: string): string {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  if (!match) return time;
  const hours = parseInt(match[1], 10);
  const minutes = match[2];
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${h12}:${minutes} ${suffix}`;
}

/** "Fri, Nov 21" */
export function formatShortDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** "Friday, November 21, 2026" */
export function formatLongDate(dateStr: string): string {
  return new Date(dateStr).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Local calendar-day key used to group rides by departure day. */
export function dayKey(dateStr: string): string {
  const d = new Date(dateStr);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

/** "Today", "Tomorrow", or "Friday, November 21" for list group headings. */
export function formatDayHeading(dateStr: string): string {
  const day = startOfDay(new Date(dateStr)).getTime();
  const today = startOfDay(new Date()).getTime();
  const diff = Math.round((day - today) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  return new Date(dateStr).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

/**
 * Splits an airport-style destination into a place name and code:
 * "Portland International Airport (PDX)" → { name: "Portland International Airport", code: "PDX" }.
 */
export function splitPlace(place: string): { name: string; code: string | null } {
  const match = /^(.*?)\s*\(([A-Z]{3})\)\s*$/.exec(place);
  return match ? { name: match[1], code: match[2] } : { name: place, code: null };
}

/**
 * A date-only value ("2027-01-05" or its UTC-midnight ISO form) as a local
 * date, so it doesn't show as the day before west of UTC.
 */
export function localDate(dateStr: string): Date {
  return new Date(`${dateStr.slice(0, 10)}T00:00`);
}

/** "Jan 5 – May 20, 2027", or "From Jan 5, 2027" when open-ended. */
export function formatDateRange(from: string, to?: string | null): string {
  const start = localDate(from);
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' };
  if (!to) return `From ${start.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`;
  const end = localDate(to);
  const startText = start.toLocaleDateString('en-US', start.getFullYear() === end.getFullYear() ? opts : { ...opts, year: 'numeric' });
  return `${startText} – ${end.toLocaleDateString('en-US', { ...opts, year: 'numeric' })}`;
}

/** "Available now", or "January 2027" for listings grouped by move-in month. */
export function formatMoveInHeading(dateStr: string): string {
  const d = localDate(dateStr);
  if (d <= startOfDay(new Date())) return 'Available now';
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

/** "just now", "3 hours ago", "2 days ago" */
export function formatRelative(dateStr: string): string {
  const minutes = Math.round((Date.now() - new Date(dateStr).getTime()) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${plural(hours, 'hour')} ago`;
  return `${plural(Math.round(hours / 24), 'day')} ago`;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Class years students can pick on their profile. */
export const CLASS_YEARS = [2025, 2026, 2027, 2028, 2029, 2030];

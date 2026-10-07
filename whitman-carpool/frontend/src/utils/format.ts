// Display helpers shared by ride lists, details, and forms.

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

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

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/** Class years students can pick on their profile. */
export const CLASS_YEARS = [2025, 2026, 2027, 2028, 2029, 2030];

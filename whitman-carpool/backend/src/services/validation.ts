import { z } from 'zod';

// A date sent in a request body; rejects strings that don't parse instead of storing Invalid Date
export const dateString = z
  .string()
  .max(40)
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date')
  .transform((s) => new Date(s));

// Posts can be dated at most through the end of next year. A day of slack
// covers dates sent from time zones already past midnight on Jan 1.
export const TOO_FAR_AHEAD = 'Pick a date no later than next year';
export function withinPostingWindow(date: Date): boolean {
  return date.getTime() < Date.UTC(new Date().getUTCFullYear() + 2, 0, 2);
}

// A date on a ride, request or listing
export const postDate = dateString.refine(withinPostingWindow, TOO_FAR_AHEAD);

// A date from the query string: undefined when absent, null when it doesn't parse
export function dateQuery(value: unknown): Date | undefined | null {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

// An IANA time zone name the runtime knows, e.g. "America/New_York".
export const timeZone = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Unknown time zone');

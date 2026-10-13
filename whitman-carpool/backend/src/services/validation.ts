import { z } from 'zod';

// A date sent in a request body; rejects strings that don't parse instead of storing Invalid Date
export const dateString = z
  .string()
  .max(40)
  .refine((s) => !Number.isNaN(Date.parse(s)), 'Invalid date')
  .transform((s) => new Date(s));

// A date from the query string: undefined when absent, null when it doesn't parse
export function dateQuery(value: unknown): Date | undefined | null {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string') return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

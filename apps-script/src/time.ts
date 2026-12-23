import { TIMEZONE } from '../../shared/schema';

/** Current time as ISO 8601 with Vancouver offset and milliseconds, e.g. 2026-12-14T07:30:00.123-07:00. */
export function nowIso(): string {
  return Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd'T'HH:mm:ss.SSSXXX");
}

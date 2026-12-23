/** Today's date and time as the phone shows them. Timestamps come from the server, never from here. */
const two = (n: number) => String(n).padStart(2, '0');

export function today(d = new Date()): string {
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

export function timeNow(d = new Date()): string {
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** Format a YYYY-MM-DD date. Works in UTC, so no time zone can shift the day. */
export function showDate(date: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-CA', { ...options, timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`));
}

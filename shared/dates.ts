/** Calendar math on YYYY-MM-DD text. Uses UTC only, so no time zone can shift a day. */

function toUtc(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

export function addDays(date: string, days: number): string {
  const d = toUtc(date);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The Monday of the week that holds this date. */
export function mondayOf(date: string): string {
  return addDays(date, -((toUtc(date).getUTCDay() + 6) % 7));
}

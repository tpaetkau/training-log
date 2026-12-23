/** Pure helpers for lists of rows. */
import type { AnyRow } from '../../../shared/api';
import { headersOf, type Row, type TabName } from '../../../shared/schema';

/** A row with every column present and blank, so nothing has to guess about missing ones. */
export function blankRow<N extends TabName>(tab: N): Row<N> {
  return Object.fromEntries(headersOf(tab).map((c) => [c, null])) as unknown as Row<N>;
}

/** Without blanks and server columns, to save space on the phone. fillRow undoes it. */
export function slimRow(row: AnyRow): AnyRow {
  return Object.fromEntries(Object.entries(row).filter(([k, v]) => v !== null && k !== 'created_at' && k !== 'updated_at' && k !== 'deleted'));
}

export function fillRow(tab: TabName, slim: AnyRow): AnyRow {
  return { ...blankRow(tab), ...slim } as AnyRow;
}

/** A save takes a few seconds, so a read that started around the same time may have missed it. */
const OVERLAP_MS = 60000;

/** True when this version was saved so close to a read that the read may not show it. */
export function savedAround(stamp: unknown, readAt: string): boolean {
  return Date.parse(String(stamp ?? '')) > Date.parse(readAt) - OVERLAP_MS;
}

/**
 * The fresh read wins, except over a newer version this phone saved while the read was running. Older
 * leftovers never win, so the phone follows along when Tyler restores the Sheet from version history.
 */
export function mergeRows<T extends AnyRow>(known: readonly T[], fetched: readonly T[], readAt: string): T[] {
  const byId = new Map(fetched.map((r) => [r.id, r]));
  for (const row of known) {
    const other = byId.get(row.id!);
    if (savedAround(row.updated_at, readAt) && (!other || Date.parse(String(row.updated_at)) > Date.parse(String(other.updated_at ?? '')))) byId.set(row.id!, row);
  }
  return [...byId.values()];
}

/** Replace the row with the same id, or add it. */
export function upsertRow<T extends AnyRow>(rows: readonly T[], row: T): T[] {
  const i = rows.findIndex((r) => r.id === row.id);
  return i === -1 ? [...rows, row] : rows.map((r, j) => (j === i ? row : r));
}

/** Newest first: by date, then start time, then when it was logged. */
export function newestFirst(a: AnyRow, b: AnyRow): number {
  const key = (r: AnyRow) => `${r.date ?? ''} ${r.start_time ?? ''} ${r.created_at ?? '9'}`;
  return key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0;
}

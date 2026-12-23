/** Pure helpers for lists of rows. */
import type { AnyRow } from '../../../shared/api';

/**
 * A fresh read, unless we already know better. A save that finished while the read was running has a
 * later updated_at than what the read saw.
 */
export function mergeRows<T extends AnyRow>(known: readonly T[], fetched: readonly T[], readAt: string): T[] {
  const byId = new Map(fetched.map((r) => [r.id, r]));
  for (const row of known) {
    const stamp = String(row.updated_at ?? '');
    const other = byId.get(row.id!);
    if (other ? stamp > String(other.updated_at ?? '') : stamp > readAt) byId.set(row.id!, row);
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

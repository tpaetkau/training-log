/**
 * Rows on top of a store. Reads each tab at most once per request and queues writes, so a request
 * that fails its checks writes nothing.
 */
import { cellsToRow, rowToCells, type Cell } from '../../../shared/cells';
import { getTab, headersOf } from '../../../shared/schema';
import { compareHeaders } from '../setup-plan';
import type { AnyRow } from '../../../shared/api';
import { ApiError } from './errors';

/** The few Sheet operations the API needs. gas-store.ts is the real one; tests use a fake. */
export interface Store {
  /** Every used row, header first. May be empty when the tab has no data rows. */
  read(tab: string): unknown[][];
  /** Overwrite cells in one row, starting at a column. Row and column count from 1. */
  write(tab: string, rowNumber: number, column: number, cells: Cell[]): void;
  /** Add rows below the last used row. */
  append(tab: string, rows: Cell[][]): void;
  formatDate(d: Date, type: 'date' | 'time' | 'timestamp'): string;
}

export interface StoredRow {
  /** Row number in the Sheet, counting from 1. */
  n: number;
  row: AnyRow;
}

export function assertHeaders(tab: string, header: readonly unknown[]): void {
  const expected = headersOf(tab);
  const cmp = compareHeaders(header.slice(0, expected.length).map(String), expected);
  const problem = cmp.ok ? (cmp.missing.length ? `is missing the column "${cmp.missing[0]}"` : null) : cmp.error;
  if (problem) throw new ApiError('schema_mismatch', `The Sheet's columns don't match the app: ${tab} ${problem}.`);
}

export class Db {
  private readonly cache = new Map<string, StoredRow[]>();
  private readonly queue: Array<() => void> = [];

  constructor(private readonly store: Store) {}

  /** Every row with an id (or key), deleted ones included. */
  all(tab: string): StoredRow[] {
    let rows = this.cache.get(tab);
    if (!rows) {
      const cells = this.store.read(tab);
      if (cells.length) assertHeaders(tab, cells[0]!);
      const idColumn = getTab(tab).columns[0]!.name;
      rows = cells
        .slice(1)
        .map((c, i) => ({ n: i + 2, row: cellsToRow(tab, c, (d, type) => this.store.formatDate(d, type)) }))
        .filter((r) => r.row[idColumn] !== null);
      this.cache.set(tab, rows);
    }
    return rows;
  }

  /** Rows not deleted. Blank means live: the coach may leave it empty. */
  live(tab: string): AnyRow[] {
    return this.all(tab)
      .map((r) => r.row)
      .filter((r) => r.deleted !== true);
  }

  find(tab: string, id: string): StoredRow | undefined {
    return this.all(tab).find((r) => r.row.id === id);
  }

  replace(tab: string, n: number, row: AnyRow): void {
    this.queue.push(() => this.store.write(tab, n, 1, rowToCells(tab, row)));
  }

  /** Change only the named columns, so nothing else in the row can be overwritten. */
  patch(tab: string, n: number, row: AnyRow, columns: readonly string[]): void {
    const headers = headersOf(tab);
    const cells = rowToCells(tab, row);
    this.queue.push(() => {
      for (const c of columns) {
        const i = headers.indexOf(c);
        this.store.write(tab, n, i + 1, [cells[i]!]);
      }
    });
  }

  append(tab: string, rows: AnyRow[]): void {
    if (rows.length) this.queue.push(() => this.store.append(tab, rows.map((r) => rowToCells(tab, r))));
  }

  /** Run the queued writes in order. */
  commit(): void {
    for (const write of this.queue.splice(0)) write();
  }
}

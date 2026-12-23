/**
 * Conversion between app rows (objects, null = blank) and Sheet cells (arrays in header order).
 */
import { getTab } from './schema';

export type Cell = string | number | boolean;

/** Row object -> cell array in the tab's column order. Blank -> ''. */
export function rowToCells(tabName: string, row: Record<string, unknown>): Cell[] {
  return getTab(tabName).columns.map((c) => {
    const v = row[c.name];
    if (v === null || v === undefined) return '';
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
    throw new Error(`${tabName}.${c.name}: cannot store a value of type ${typeof v}`);
  });
}

/**
 * Text that starts with = runs as a formula when a script writes it, even in a plain-text cell, and
 * a leading apostrophe disappears. One extra apostrophe in front makes Sheets keep the text as is.
 */
export function escapeCell(v: Cell): Cell {
  return typeof v === 'string' && /^[=']/.test(v) ? `'${v}` : v;
}

/**
 * Cell array -> row object. Tolerates what a human or the coach might leave in the Sheet:
 * "TRUE"/"FALSE" text in bool columns, numbers typed as text, and Date objects
 * (formatted with formatDate, which the caller supplies for the right time zone).
 */
export function cellsToRow(
  tabName: string,
  cells: readonly unknown[],
  formatDate?: (d: Date, type: 'date' | 'time' | 'timestamp') => string,
): Record<string, Cell | null> {
  const out: Record<string, Cell | null> = {};
  getTab(tabName).columns.forEach((c, i) => {
    let v = cells[i];
    if (v === undefined || v === null || v === '') {
      out[c.name] = null;
      return;
    }
    if (v instanceof Date) {
      const kind = c.type === 'date' || c.type === 'time' || c.type === 'timestamp' ? c.type : 'timestamp';
      v = formatDate ? formatDate(v, kind) : v.toISOString();
    }
    if (c.type === 'bool') {
      if (typeof v === 'boolean') out[c.name] = v;
      else if (String(v).trim().toUpperCase() === 'TRUE') out[c.name] = true;
      else if (String(v).trim().toUpperCase() === 'FALSE') out[c.name] = false;
      else out[c.name] = String(v);
      return;
    }
    if (c.type === 'int' || c.type === 'number') {
      if (typeof v === 'number') out[c.name] = v;
      else {
        const n = Number(String(v).trim());
        out[c.name] = String(v).trim() !== '' && Number.isFinite(n) ? n : String(v);
      }
      return;
    }
    out[c.name] = typeof v === 'string' ? v : String(v);
  });
  return out;
}

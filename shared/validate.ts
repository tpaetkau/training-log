/**
 * Row validation generated from the schema. The server runs this on every write
 * (SPEC.md 3.1); the app can run it too before saving.
 */
import { getTab, type ColumnDef } from './schema';

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** ISO 8601 with a numeric offset, optional milliseconds: 2026-12-14T07:30:00.000-07:00 */
const TIMESTAMP_RE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,3})?[+-]\d{2}:\d{2}$/;

/** Sheets refuses more than 50,000 characters in one cell. */
const MAX_TEXT = 49000;

export function isDate(s: string): boolean {
  const m = DATE_RE.exec(s);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isTime(s: string): boolean {
  return TIME_RE.test(s);
}

export function isTimestamp(s: string): boolean {
  const m = TIMESTAMP_RE.exec(s);
  return !!m && isDate(m[1]!);
}

export function isBlank(v: unknown): boolean {
  return v === null || v === undefined || v === '';
}

/** Equal as the Sheet sees it: blanks are alike, and numbers may differ by a rounding error. */
export function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  return (isBlank(a) ? null : a) === (isBlank(b) ? null : b);
}

/** Returns a list of problems in plain words; empty means valid. */
export function validateValue(tabName: string, col: ColumnDef, v: unknown): string[] {
  const where = `${tabName}.${col.name}`;
  if (isBlank(v)) return col.required ? [`${where} is required`] : [];

  switch (col.type) {
    case 'int':
    case 'number': {
      if (typeof v !== 'number' || !Number.isFinite(v)) return [`${where} must be a number`];
      if (col.type === 'int' && !Number.isInteger(v)) return [`${where} must be a whole number`];
      if (col.min !== undefined && v < col.min) return [`${where} must be at least ${col.min}`];
      if (col.max !== undefined && v > col.max) return [`${where} must be at most ${col.max}`];
      return [];
    }
    case 'bool':
      return typeof v === 'boolean' ? [] : [`${where} must be TRUE or FALSE`];
    default: {
      if (typeof v !== 'string') return [`${where} must be text`];
      if (v.length > MAX_TEXT) return [`${where} is too long (${v.length} characters; the limit is ${MAX_TEXT})`];
      if (col.type === 'enum' && !col.values!.includes(v)) {
        return [`${where} must be one of ${col.values!.join(', ')} (got "${v}")`];
      }
      if (col.type === 'date' && !isDate(v)) return [`${where} must be a date as YYYY-MM-DD (got "${v}")`];
      if (col.type === 'time' && !isTime(v)) return [`${where} must be a time as HH:MM (got "${v}")`];
      if (col.type === 'timestamp' && !isTimestamp(v)) {
        return [`${where} must be an ISO 8601 timestamp with offset (got "${v}")`];
      }
      if ((col.type === 'id' || col.type === 'ref') && /\s/.test(v)) return [`${where} must not contain spaces`];
      return [];
    }
  }
}

/** Validate a whole row. Unknown keys are errors, so typos never vanish silently. */
export function validateRow(tabName: string, row: Record<string, unknown>): string[] {
  const tab = getTab(tabName);
  const errors: string[] = [];
  const known = new Set(tab.columns.map((c) => c.name));
  for (const key of Object.keys(row)) {
    if (!known.has(key)) errors.push(`${tabName} has no column "${key}"`);
  }
  for (const col of tab.columns) errors.push(...validateValue(tabName, col, row[col.name]));
  return errors;
}

/**
 * Pure description of what setup must build, derived from the schema.
 * setup.ts applies it with SpreadsheetApp; tests check it without Google.
 */
import { rowToCells, type Cell } from '../../shared/cells';
import { META_KEYS, SETTINGS, TABS, TEXT_TYPES, type ColumnDef, type TabDef } from '../../shared/schema';
import { SEED_EXERCISES } from '../../shared/seed';
import { SEED_HANG_ITEMS, SEED_HANG_WORKOUTS } from '../../shared/seed-hangs';

export type Validation =
  | { kind: 'list'; values: string[] }
  | { kind: 'bool' }
  | { kind: 'number'; min?: number; max?: number };

export interface ColumnPlan {
  /** 1-based column number. */
  index: number;
  name: string;
  /** Format the column as plain text ("@") so Sheets never turns it into a date or number. */
  plainText: boolean;
  validation: Validation | null;
  /** Shown as a note on the header cell. */
  note: string;
}

export interface TabPlan {
  name: string;
  kind: TabDef['kind'];
  writer: TabDef['writer'];
  headers: string[];
  columns: ColumnPlan[];
  /** Rows to write when the tab is empty (tables), or per missing key (key/value), or always (README). */
  seedRows: Cell[][];
  /** Empty rows to keep formatted below the data, so rows the coach appends land in formatted cells. */
  spareRows: number;
  tabColor: string;
  /** Add a warning-only protection, so a hand edit asks "are you sure?". Scripts and the API are not affected. */
  warnOnEdit: boolean;
}

const TAB_COLORS: Record<TabDef['writer'], string> = {
  setup: '#999999',
  app: '#4a86e8',
  coach: '#6aa84f',
  both: '#e69138',
};

export const TABLE_SPARE_ROWS = 1000;

function validationFor(col: ColumnDef): Validation | null {
  if (col.type === 'enum') return { kind: 'list', values: [...col.values!] };
  if (col.type === 'bool') return { kind: 'bool' };
  if ((col.type === 'int' || col.type === 'number') && (col.min !== undefined || col.max !== undefined)) {
    const v: Validation = { kind: 'number' };
    if (col.min !== undefined) v.min = col.min;
    if (col.max !== undefined) v.max = col.max;
    return v;
  }
  return null;
}

function noteFor(col: ColumnDef): string {
  const bits = [col.type + (col.unit ? `, ${col.unit}` : '')];
  if (col.type === 'enum') bits.push(col.values!.join(' | '));
  if (col.min !== undefined || col.max !== undefined) bits.push(`${col.min ?? ''} to ${col.max ?? ''}`.trim());
  return `${col.description}\n(${bits.join('; ')})`;
}

function seedRowsFor(tab: TabDef, now: string, readmeRows: string[][]): Cell[][] {
  const stamp = { created_at: now, updated_at: now };
  switch (tab.name) {
    case 'README':
      return readmeRows;
    case 'Meta':
      return META_KEYS.map((k) => rowToCells('Meta', { key: k.key, value: k.default, ...stamp }));
    case 'Settings':
      return SETTINGS.map((k) => rowToCells('Settings', { key: k.key, value: k.default, ...stamp }));
    case 'Exercises':
      return SEED_EXERCISES.map((e) =>
        rowToCells('Exercises', { ...e, source: 'seed', archived: false, deleted: false, ...stamp }),
      );
    case 'HangWorkouts':
      return SEED_HANG_WORKOUTS.map((w) => rowToCells('HangWorkouts', { ...w, source: 'seed', coach_status: 'ok', archived: false, deleted: false, ...stamp }));
    case 'HangWorkoutItems':
      return SEED_HANG_ITEMS.map((i) => rowToCells('HangWorkoutItems', { ...i, deleted: false, ...stamp }));
    default:
      return [];
  }
}

export function buildSetupPlan(now: string, readmeRows: string[][]): TabPlan[] {
  return (TABS as readonly TabDef[]).map((tab) => {
    const seedRows = seedRowsFor(tab, now, readmeRows);
    return {
      name: tab.name,
      kind: tab.kind,
      writer: tab.writer,
      headers: tab.columns.map((c) => c.name),
      columns: tab.columns.map((col, i) => ({
        index: i + 1,
        name: col.name,
        plainText: TEXT_TYPES.has(col.type),
        validation: tab.kind === 'readme' ? null : validationFor(col),
        note: noteFor(col),
      })),
      seedRows,
      spareRows: tab.kind === 'table' ? TABLE_SPARE_ROWS : 20,
      tabColor: TAB_COLORS[tab.writer],
      warnOnEdit: tab.writer === 'app' || tab.writer === 'setup',
    };
  });
}

/**
 * Compare a tab's existing header row with the schema. Setup never overwrites data:
 * it may only fill an empty header row or append missing columns at the right.
 */
export function compareHeaders(
  existing: readonly string[],
  expected: readonly string[],
): { ok: true; missing: string[] } | { ok: false; error: string } {
  const trimmed = [...existing];
  while (trimmed.length && String(trimmed[trimmed.length - 1]).trim() === '') trimmed.pop();
  for (let i = 0; i < trimmed.length; i++) {
    if (i >= expected.length) return { ok: false, error: `has an extra column "${trimmed[i]}" at position ${i + 1}` };
    if (trimmed[i] !== expected[i]) {
      return { ok: false, error: `column ${i + 1} is "${trimmed[i]}" but the schema expects "${expected[i]}"` };
    }
  }
  return { ok: true, missing: expected.slice(trimmed.length) };
}

/** 1 -> A, 26 -> Z, 27 -> AA. */
export function colLetter(n: number): string {
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

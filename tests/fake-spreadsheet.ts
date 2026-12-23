/** Enough of Google's SpreadsheetApp, in memory, to run the real setup code (apps-script/src/setup.ts). */
import { vi } from 'vitest';

type Cell = string | number | boolean;

/** Formatting calls don't matter here: any method we don't model returns the object itself. */
function lenient<T extends object>(target: T): any {
  const proxy: any = new Proxy(target, {
    get: (t, key) => (key in t ? (t as any)[key] : typeof key === 'string' && key !== 'then' ? () => proxy : undefined),
  });
  return proxy;
}

export class FakeTab {
  cells: Cell[][] = [];
  maxRows = 1000;
  maxColumns = 26;
  constructor(public name: string) {}

  private last(test: (row: Cell[]) => number): number {
    return this.cells.reduce((n, row, i) => Math.max(n, test(row) ? (test === byRow ? i + 1 : test(row)) : 0), 0);
  }
  getName = () => this.name;
  getLastRow = () => this.last(byRow);
  getLastColumn = () => this.last(byColumn);
  getMaxRows = () => this.maxRows;
  getMaxColumns = () => this.maxColumns;
  insertRowsAfter = (_: number, n: number) => void (this.maxRows += n);
  insertColumnsAfter = (_: number, n: number) => void (this.maxColumns += n);
  deleteColumns = (_: number, n: number) => void (this.maxColumns -= n);
  clear = () => void (this.cells = []);
  getProtections = () => [];
  getRange = (row: number, column: number, rows = 1, columns = 1) => {
    if (row + rows - 1 > this.maxRows || column + columns - 1 > this.maxColumns) throw new Error(`Range is outside ${this.name}`);
    const read = () => Array.from({ length: rows }, (_, i) => Array.from({ length: columns }, (_, j) => this.cells[row - 1 + i]?.[column - 1 + j] ?? ''));
    return lenient({
      getValues: read,
      getDisplayValues: () => read().map((r) => r.map((v) => (typeof v === 'boolean' ? String(v).toUpperCase() : String(v)))),
      setValues: (values: Cell[][]) => {
        if (values.length !== rows || values.some((r) => r.length !== columns)) throw new Error(`Wrong size for ${this.name}`);
        values.forEach((r, i) => r.forEach((v, j) => (((this.cells[row - 1 + i] ??= [])[column - 1 + j] = v))));
      },
    });
  };
}

const filled = (v: Cell | undefined) => v !== undefined && v !== '';
const byRow = (row: Cell[]) => (row?.some(filled) ? 1 : 0);
const byColumn = (row: Cell[]) => (row ?? []).reduce<number>((n, v, i) => (filled(v) ? i + 1 : n), 0);

export class FakeSpreadsheet {
  tabs: FakeTab[] = [];
  private active: FakeTab | null = null;
  tab = (name: string): FakeTab => this.tabs.find((t) => t.name === name)!;
  private wrap = (t: FakeTab | undefined) => (t ? lenient(Object.assign(t, { getIndex: () => this.tabs.indexOf(t) + 1 })) : null);
  getSheetByName = (name: string) => this.wrap(this.tab(name));
  getSheets = () => this.tabs.map((t) => this.wrap(t));
  insertSheet = (name: string, at = this.tabs.length) => {
    const t = new FakeTab(name);
    this.tabs.splice(at, 0, t);
    return this.wrap(t);
  };
  deleteSheet = (t: { getName(): string }) => void (this.tabs = this.tabs.filter((x) => x.name !== t.getName()));
  setActiveSheet = (t: { getName(): string }) => void (this.active = this.tab(t.getName()));
  moveActiveSheet = (position: number) => {
    this.tabs = this.tabs.filter((t) => t !== this.active);
    this.tabs.splice(position - 1, 0, this.active!);
  };
  setSpreadsheetTimeZone = () => {};
}

/** Google's globals, as far as setup needs them. */
export function stubGoogle(now: string): void {
  const properties = new Map([['API_TOKEN', 'x']]);
  vi.stubGlobal('SpreadsheetApp', lenient({ flush: () => {}, ProtectionType: { SHEET: 'SHEET' } }));
  vi.stubGlobal('Utilities', { formatDate: () => now });
  vi.stubGlobal('PropertiesService', { getScriptProperties: () => ({ getProperty: (k: string) => properties.get(k) ?? null, setProperty: (k: string, v: string) => properties.set(k, v) }) });
}

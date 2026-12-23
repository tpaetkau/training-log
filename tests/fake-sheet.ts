/** An in-memory Sheet and a client for it, so API tests run the real request path without Google. */
import README_ROWS from '../apps-script/src/generated/readme-rows.json' with { type: 'json' };
import type { Store } from '../apps-script/src/api/db';
import { handleRequest, type Deps } from '../apps-script/src/api/handle';
import { buildSetupPlan } from '../apps-script/src/setup-plan';
import type { ActionName, Actions, ApiErrorBody, ApiResponse } from '../shared/api';
import { cellsToRow, rowToCells, type Cell } from '../shared/cells';

export const TOKEN = 'test-token-test-token-test-token-test-token';
export const SEEDED_AT = '2026-12-14T06:00:00.000-07:00';

export class FakeSheet implements Store {
  tabs = new Map<string, unknown[][]>();
  reads: string[] = [];
  writes: string[] = [];
  /** Throw on this write, counting from 1. */
  failOnWrite = 0;

  constructor() {
    for (const t of buildSetupPlan(SEEDED_AT, README_ROWS as string[][])) this.tabs.set(t.name, [t.headers, ...t.seedRows]);
  }

  read(tab: string): unknown[][] {
    this.reads.push(tab);
    const rows = this.tabs.get(tab)!;
    return rows.length > 1 ? rows.map((r) => [...r]) : [];
  }

  private wrote(what: string): void {
    if (this.failOnWrite && this.writes.length + 1 === this.failOnWrite) throw new Error('Service Spreadsheets failed');
    this.writes.push(what);
  }

  write(tab: string, rowNumber: number, column: number, cells: Cell[]): void {
    this.wrote(`${tab}!${rowNumber}:${column}+${cells.length}`);
    cells.forEach((c, i) => (this.tabs.get(tab)![rowNumber - 1]![column - 1 + i] = c));
  }

  append(tab: string, rows: Cell[][]): void {
    this.wrote(`${tab}+${rows.length}`);
    this.tabs.get(tab)!.push(...rows.map((r) => [...r]));
  }

  formatDate(d: Date): string {
    return d.toISOString().slice(0, 10);
  }

  /** Put a row in directly, as the coach does through the Sheets connector. */
  put(tab: string, row: Record<string, unknown>): void {
    this.tabs.get(tab)!.push(rowToCells(tab, row));
  }

  rows(tab: string): Array<Record<string, any>> {
    return this.tabs.get(tab)!.slice(1).map((c) => cellsToRow(tab, c));
  }

  row(tab: string, id: string): Record<string, any> {
    const row = this.rows(tab).find((r) => (r.id ?? r.key) === id);
    if (!row) throw new Error(`No ${tab} row ${id}`);
    return row;
  }
}

export function makeApi(sheet = new FakeSheet()) {
  let tick = 0;
  const locks = { taken: 0, held: false };
  const errors: unknown[] = [];
  const deps: Deps = {
    token: () => TOKEN,
    store: () => sheet,
    sheetName: () => 'training-log-db-FAKE',
    now: () => new Date(Date.UTC(2026, 11, 14, 14, 0, 0, ++tick)).toISOString().replace('Z', '-07:00'),
    upgrade: () => ['Updated the Sheet'],
    withLock: (fn) => {
      locks.taken++;
      locks.held = true;
      try {
        return fn();
      } finally {
        locks.held = false;
      }
    },
    logError: (e) => errors.push(e),
  };
  const raw = (body: string, over: Partial<Deps> = {}) => JSON.parse(handleRequest(body, { ...deps, ...over }));
  const call = <A extends ActionName>(action: A, payload: Actions[A]['payload']): ApiResponse<Actions[A]['data']> =>
    raw(JSON.stringify({ token: TOKEN, action, payload }));
  const ok = <A extends ActionName>(action: A, payload: Actions[A]['payload']): Actions[A]['data'] => {
    const r = call(action, payload);
    if (!r.ok) throw new Error(`${action} failed: ${JSON.stringify(r.error)}`);
    return r.data;
  };
  const fail = <A extends ActionName>(action: A, payload: unknown): ApiErrorBody => {
    const r = call(action, payload as Actions[A]['payload']);
    if (r.ok) throw new Error(`${action} should have failed`);
    return r.error;
  };
  return { sheet, raw, call, ok, fail, locks, errors };
}

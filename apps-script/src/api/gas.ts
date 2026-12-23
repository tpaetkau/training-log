/** The Google side of the API: the web app entry point and the store that reads and writes the Sheet. */
import { escapeCell, type Cell } from '../../../shared/cells';
import { TIMEZONE, getTab } from '../../../shared/schema';
import { nowIso } from '../time';
import { TABLE_SPARE_ROWS } from '../setup-plan';
import { runSetup } from '../setup';
import { getToken } from '../token';
import { assertHeaders, type Store } from './db';
import { ApiError } from './errors';
import { handleRequest } from './handle';

const LOCK_WAIT_MS = 20000;
const DATE_PATTERN = { date: 'yyyy-MM-dd', time: 'HH:mm', timestamp: "yyyy-MM-dd'T'HH:mm:ss.SSSXXX" };

/** Each call to a Sheet costs 0.1 to 0.4 s, so this makes as few as it can. */
class SheetStore implements Store {
  private readonly ss = SpreadsheetApp.getActiveSpreadsheet();

  private sheet(tab: string): GoogleAppsScript.Spreadsheet.Sheet {
    const sh = this.ss.getSheetByName(tab);
    if (!sh) throw new ApiError('schema_mismatch', `The Sheet has no tab named ${tab}.`);
    return sh;
  }

  read(tab: string): unknown[][] {
    const sh = this.sheet(tab);
    const last = sh.getLastRow();
    return last > 1 ? sh.getRange(1, 1, last, getTab(tab).columns.length).getValues() : [];
  }

  write(tab: string, rowNumber: number, column: number, cells: Cell[]): void {
    this.sheet(tab).getRange(rowNumber, column, 1, cells.length).setValues([cells.map(escapeCell)]);
  }

  append(tab: string, rows: Cell[][]): void {
    const sh = this.sheet(tab);
    const width = rows[0]!.length;
    // Read the last row again rather than trust an earlier read: the coach may have added exercises.
    const last = sh.getLastRow();
    if (last <= 1) assertHeaders(tab, last === 1 ? sh.getRange(1, 1, 1, width).getValues()[0]! : []);
    // New rows copy the format and validation of the row above, so topping up early keeps every
    // future row, the coach's included, in plain-text cells.
    const max = sh.getMaxRows();
    if (max - last - rows.length < TABLE_SPARE_ROWS / 2) sh.insertRowsAfter(max, TABLE_SPARE_ROWS + rows.length);
    sh.getRange(last + 1, 1, rows.length, width).setValues(rows.map((r) => r.map(escapeCell)));
  }

  formatDate(d: Date, type: 'date' | 'time' | 'timestamp'): string {
    return Utilities.formatDate(d, TIMEZONE, DATE_PATTERN[type]);
  }
}

function withLock<T>(fn: () => T): T {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(LOCK_WAIT_MS)) throw new ApiError('busy', 'Another save is still running. Try again in a moment.');
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

export function doPost(e: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  const answer = handleRequest(e?.postData?.contents ?? '', {
    token: getToken,
    store: () => new SheetStore(),
    sheetName: () => SpreadsheetApp.getActiveSpreadsheet().getName(),
    now: nowIso,
    upgrade: () => runSetup(SpreadsheetApp.getActiveSpreadsheet()).log,
    withLock,
    logError: (err) => console.error(err instanceof Error ? err.stack : err),
  });
  return ContentService.createTextOutput(answer).setMimeType(ContentService.MimeType.JSON);
}

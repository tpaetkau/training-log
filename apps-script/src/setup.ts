/**
 * Builds or repairs the Sheet from the setup plan. Safe to re-run:
 *   - checks every existing header row first and stops, changing nothing, on any mismatch;
 *   - creates missing tabs and appends missing columns at the right;
 *   - re-applies plain-text formats, enum dropdowns and range checks;
 *   - brings an older Sheet up to this schema version (see migrations.ts);
 *   - seeds only empty tables and missing key/value keys;
 *   - rewrites the README tab from the schema;
 *   - creates the API token if there is none.
 * It never deletes or overwrites data rows.
 */
import README_ROWS from './generated/readme-rows.json';
import { SCHEMA_VERSION, TIMEZONE, headersOf } from '../../shared/schema';
import { missingSteps, stepsFrom } from './migrations';
import { buildSetupPlan, colLetter, compareHeaders, type TabPlan, type Validation } from './setup-plan';
import { nowIso } from './time';
import { ensureToken } from './token';

type Spreadsheet = GoogleAppsScript.Spreadsheet.Spreadsheet;
type Sheet = GoogleAppsScript.Spreadsheet.Sheet;

export interface SetupResult {
  log: string[];
  tokenCreated: boolean;
}

export function runSetup(ss: Spreadsheet): SetupResult {
  const plan = buildSetupPlan(nowIso(), README_ROWS as string[][]);

  const problems = preflight(ss, plan);
  if (problems.length) {
    throw new Error(`Setup stopped without changing anything:\n- ${problems.join('\n- ')}`);
  }

  const log: string[] = [];
  ss.setSpreadsheetTimeZone(TIMEZONE);

  plan.forEach((tab, i) => {
    let sh = ss.getSheetByName(tab.name);
    if (!sh) {
      sh = ss.insertSheet(tab.name, i);
      log.push(`Created tab ${tab.name}`);
    }
    if (tab.kind === 'readme') sh.clear();
    applyTab(sh, tab, log);
  });

  reorderTabs(ss, plan);
  removeEmptyDefaultTabs(ss, plan, log);

  // The version goes in last, so an update that stops halfway simply runs again.
  SpreadsheetApp.flush();
  upgradeData(ss, log);

  const { created } = ensureToken();
  if (created) log.push('Created API token');
  SpreadsheetApp.flush();
  return { log, tokenCreated: created };
}

/** Everything that would make setup unsafe, found before any change is made. */
function preflight(ss: Spreadsheet, plan: TabPlan[]): string[] {
  const problems: string[] = [];
  for (const tab of plan) {
    if (tab.kind === 'readme') continue;
    const sh = ss.getSheetByName(tab.name);
    if (!sh || sh.getLastColumn() === 0) continue;
    const existing = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0]!;
    const cmp = compareHeaders(existing, tab.headers);
    if (!cmp.ok) problems.push(`${tab.name} ${cmp.error}`);
  }
  const version = versionRow(ss);
  const problem = version && missingSteps(version.value);
  if (problem) problems.push(problem);
  return problems;
}

/** The schema_version row of Meta, or null in a new Sheet. */
function versionRow(ss: Spreadsheet): { n: number; value: string } | null {
  const meta = ss.getSheetByName('Meta');
  if (!meta || meta.getLastRow() < 2) return null;
  const rows = meta.getRange(2, 1, meta.getLastRow() - 1, 2).getDisplayValues();
  const i = rows.findIndex((r) => r[0] === 'schema_version');
  return i === -1 ? null : { n: i + 2, value: rows[i]![1]! };
}

function upgradeData(ss: Spreadsheet, log: string[]): void {
  const version = versionRow(ss)!;
  const steps = stepsFrom(version.value);
  if (!steps.length) return;
  for (const step of steps) step.run?.(ss);
  const meta = ss.getSheetByName('Meta')!;
  const at = headersOf('Meta').indexOf('updated_at') + 1;
  meta.getRange(version.n, 2).setValues([[String(SCHEMA_VERSION)]]);
  meta.getRange(version.n, at).setValues([[nowIso()]]);
  log.push(`Updated the Sheet from version ${version.value} to ${SCHEMA_VERSION}: ${steps.map((s) => s.what).join(' ')}`);
}

function applyTab(sh: Sheet, tab: TabPlan, log: string[]): void {
  const width = tab.headers.length;
  const dataRows = Math.max(sh.getLastRow() - 1, 0);
  const willHold = Math.max(dataRows, tab.kind === 'keyvalue' ? dataRows + tab.seedRows.length : tab.seedRows.length);
  ensureRows(sh, 1 + willHold + tab.spareRows);
  ensureColumns(sh, width);
  const maxRows = sh.getMaxRows();

  // Header row. Preflight confirmed any existing headers are a prefix of the schema's.
  const hadColumns = headerCount(sh);
  sh.getRange(1, 1, 1, width).setValues([tab.headers]);
  if (hadColumns > 0 && hadColumns < width) {
    log.push(`Added columns to ${tab.name}: ${tab.headers.slice(hadColumns).join(', ')}`);
  }
  const header = sh.getRange(1, 1, 1, width);
  header.setFontWeight('bold').setBackground('#efefef').setNotes([tab.columns.map((c) => c.note)]);
  sh.setFrozenRows(1);
  sh.setTabColor(tab.tabColor);

  // Formats before values, so text that looks like a date or number stays text.
  const textRanges = tab.columns
    .filter((c) => c.plainText)
    .map((c) => `${colLetter(c.index)}2:${colLetter(c.index)}${maxRows}`);
  if (textRanges.length) sh.getRangeList(textRanges).setNumberFormat('@');

  for (const c of tab.columns) {
    const range = sh.getRange(2, c.index, maxRows - 1, 1);
    const rule = buildRule(c.validation, colLetter(c.index));
    if (rule) range.setDataValidation(rule);
    else range.clearDataValidations();
  }

  seed(sh, tab, dataRows, log);

  if (tab.kind === 'readme') {
    sh.setColumnWidths(1, width - 1, 110);
    sh.setColumnWidth(width, 640);
    sh.getRange(1, width, maxRows, 1).setWrap(true);
  } else {
    sh.autoResizeColumns(1, width);
  }

  if (tab.warnOnEdit) {
    const existing = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET)[0];
    (existing ?? sh.protect())
      .setDescription(`${tab.name} is written by the training log ${tab.writer}.`)
      .setWarningOnly(true);
  }
}

function seed(sh: Sheet, tab: TabPlan, dataRows: number, log: string[]): void {
  const width = tab.headers.length;
  if (!tab.seedRows.length) return;
  if (tab.kind === 'readme') {
    sh.getRange(2, 1, tab.seedRows.length, width).setValues(tab.seedRows);
    return;
  }
  if (tab.kind === 'keyvalue') {
    const keys = dataRows ? sh.getRange(2, 1, dataRows, 1).getDisplayValues().map((r) => r[0]) : [];
    const missing = tab.seedRows.filter((r) => keys.indexOf(String(r[0])) === -1);
    if (missing.length) {
      sh.getRange(2 + dataRows, 1, missing.length, width).setValues(missing);
      log.push(`Added ${tab.name} keys: ${missing.map((r) => r[0]).join(', ')}`);
    }
    return;
  }
  if (dataRows === 0) {
    sh.getRange(2, 1, tab.seedRows.length, width).setValues(tab.seedRows);
    log.push(`Seeded ${tab.name} with ${tab.seedRows.length} rows`);
  }
}

function buildRule(v: Validation | null, letter: string): GoogleAppsScript.Spreadsheet.DataValidation | null {
  if (!v) return null;
  const b = SpreadsheetApp.newDataValidation().setAllowInvalid(false);
  switch (v.kind) {
    case 'list':
      return b.requireValueInList(v.values, true).setHelpText(`One of: ${v.values.join(', ')}`).build();
    case 'bool':
      return b
        .requireFormulaSatisfied(`=OR(ISBLANK(${letter}2),ISLOGICAL(${letter}2))`)
        .setHelpText('TRUE or FALSE')
        .build();
    case 'number':
      if (v.min !== undefined && v.max !== undefined) {
        return b.requireNumberBetween(v.min, v.max).setHelpText(`A number from ${v.min} to ${v.max}`).build();
      }
      if (v.min !== undefined) {
        return b.requireNumberGreaterThanOrEqualTo(v.min).setHelpText(`A number, ${v.min} or more`).build();
      }
      return b.requireNumberLessThanOrEqualTo(v.max!).setHelpText(`A number, ${v.max} or less`).build();
  }
}

function headerCount(sh: Sheet): number {
  if (sh.getLastColumn() === 0) return 0;
  const row = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0]!;
  let n = row.length;
  while (n > 0 && row[n - 1] === '') n--;
  return n;
}

function ensureRows(sh: Sheet, needed: number): void {
  const max = sh.getMaxRows();
  if (max < needed) sh.insertRowsAfter(max, needed - max);
}

function ensureColumns(sh: Sheet, width: number): void {
  const max = sh.getMaxColumns();
  if (max < width) sh.insertColumnsAfter(max, width - max);
  else if (max > width && sh.getLastColumn() <= width) sh.deleteColumns(width + 1, max - width);
}

function reorderTabs(ss: Spreadsheet, plan: TabPlan[]): void {
  plan.forEach((tab, i) => {
    const sh = ss.getSheetByName(tab.name)!;
    if (sh.getIndex() !== i + 1) {
      ss.setActiveSheet(sh);
      ss.moveActiveSheet(i + 1);
    }
  });
  ss.setActiveSheet(ss.getSheetByName(plan[0]!.name)!);
}

/** Remove the blank "Sheet1" a new spreadsheet starts with. Never touches a tab with content. */
function removeEmptyDefaultTabs(ss: Spreadsheet, plan: TabPlan[], log: string[]): void {
  const names = new Set(plan.map((t) => t.name));
  for (const sh of ss.getSheets()) {
    const name = sh.getName();
    if (!names.has(name) && /^Sheet\d+$/.test(name) && sh.getLastRow() === 0 && sh.getLastColumn() === 0) {
      ss.deleteSheet(sh);
      log.push(`Removed empty tab ${name}`);
    }
  }
}

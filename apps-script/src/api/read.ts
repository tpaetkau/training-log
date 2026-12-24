import { PARENT_OF, type Actions, type AnyRow, type ChildTab } from '../../../shared/api';
import { mondayOf } from '../../../shared/dates';
import { SCHEMA_VERSION, TABS, getTab, headersOf, type TabDef } from '../../../shared/schema';
import { isBlank, isDate, validateValue } from '../../../shared/validate';
import type { Db } from './db';
import { ApiError } from './errors';

const DATE_COLUMN: Record<string, string> = { PlanSessions: 'date', Sessions: 'date', Checkins: 'date', Mindfulness: 'date', WeekNotes: 'week_start' };
const MANAGED = ['created_at', 'updated_at', 'deleted'];
const LIBRARY = ['Exercises', 'Locations', 'Templates', 'TemplateItems', 'HangWorkouts', 'HangWorkoutItems'];

/** Refuse to work on a Sheet that a different version of the code set up. */
export function checkVersion(db: Db): void {
  const row = db.all('Meta').find((r) => r.row.key === 'schema_version');
  const found = row ? String(row.row.value) : 'none';
  if (found !== String(SCHEMA_VERSION)) {
    throw new ApiError('schema_mismatch', `The Sheet has schema version ${found}, but the API expects ${SCHEMA_VERSION}.`);
  }
}

/** Slips in rows the coach writes. Blank created_at, updated_at and deleted are fine. */
function coachProblems(tab: string, rows: AnyRow[]): string[] {
  const def = getTab(tab);
  if (def.writer !== 'coach' && def.writer !== 'both') return [];
  const out: string[] = [];
  for (const row of rows) {
    for (const c of def.columns) {
      if (MANAGED.indexOf(c.name) === -1) for (const p of validateValue(tab, c, row[c.name])) out.push(`${p} in ${row.id}`);
    }
  }
  return out;
}

function select(db: Db, tab: string, from: string | undefined, to: string | undefined): { rows: AnyRow[]; undated: AnyRow[] } {
  const parent = tab in PARENT_OF ? PARENT_OF[tab as ChildTab] : null;
  if (parent) {
    const ids = new Set(select(db, parent.tab, from, to).rows.map((r) => r.id));
    return { rows: db.live(tab).filter((r) => ids.has(r[parent.column]!)), undated: [] };
  }
  const column = DATE_COLUMN[tab];
  const rows = db.live(tab);
  if (!column || !from || !to) return { rows, undated: [] };
  const start = column === 'week_start' ? mondayOf(from) : from;
  return {
    rows: rows.filter((r) => String(r[column]) >= start && String(r[column]) <= to && isDate(String(r[column]))),
    // A mistyped date would drop a row out of every range without a trace, so report it instead.
    undated: rows.filter((r) => !isDate(String(r[column]))),
  };
}

export function read(db: Db, now: string, payload: Actions['read']['payload']) {
  const { tabs, from, to } = payload;
  if (!Array.isArray(tabs) || !tabs.length) throw new ApiError('bad_request', 'tabs must be a list with at least one tab.');
  for (const t of tabs) {
    if (!(TABS as readonly TabDef[]).some((d) => d.name === t && d.kind === 'table')) throw new ApiError('bad_request', `Unknown tab: ${String(t)}.`);
  }
  if (isBlank(from) !== isBlank(to)) throw new ApiError('bad_request', 'Send both from and to, or neither.');
  if (!isBlank(from) && (typeof from !== 'string' || typeof to !== 'string' || !isDate(from) || !isDate(to) || from > to)) {
    throw new ApiError('bad_request', 'from and to must be dates as YYYY-MM-DD, with from first.');
  }
  const out: Record<string, AnyRow[]> = {};
  const problems: string[] = [];
  for (const t of tabs) {
    const { rows, undated } = select(db, t, from || undefined, to || undefined);
    out[t] = rows;
    problems.push(...coachProblems(t, [...rows, ...undated]));
  }
  return { now, tabs: out, problems };
}

export function bootstrap(db: Db, now: string) {
  checkVersion(db);
  const { tabs, problems } = read(db, now, { tabs: LIBRARY } as Actions['read']['payload']);
  return { schema_version: SCHEMA_VERSION, now, settings: db.all('Settings').map((r) => r.row), tabs, problems };
}

export function exportAll(db: Db, now: string) {
  const tabs: Record<string, { columns: string[]; rows: Array<Array<AnyRow[string]>> }> = {};
  for (const def of TABS as readonly TabDef[]) {
    if (def.kind === 'readme') continue;
    const columns = headersOf(def.name);
    tabs[def.name] = { columns, rows: db.all(def.name).map((r) => columns.map((c) => r.row[c]!)) };
  }
  return { schema_version: SCHEMA_VERSION, exported_at: now, tabs };
}

/**
 * Saving rows: conflict checks, validation, and parent rows written with their children as one unit.
 * Everything is checked before anything is written. Child rows are written before their parent, so if
 * Google fails halfway, the parent keeps its old updated_at and the app can simply send the save again.
 */
import {
  CHILD_TABS,
  PARENT_OF,
  SAVE_TABS,
  type Actions,
  type AnyRow,
  type Children,
  type ChildTab,
  type SavedUnit,
  type SaveTab,
} from '../../../shared/api';
import { mondayOf } from '../../../shared/dates';
import { getTab } from '../../../shared/schema';
import { isBlank, isDate, sameValue, validateRow } from '../../../shared/validate';
import type { Db, StoredRow } from './db';
import { ApiError, invalid } from './errors';

/** Columns only the server sets. */
const MANAGED = ['created_at', 'updated_at', 'deleted'];

/** One live row per value of this column. */
const UNIQUE: Partial<Record<SaveTab, { column: string; what: string }>> = {
  Checkins: { column: 'date', what: 'check-in' },
  WeekNotes: { column: 'week_start', what: 'week note' },
};

/** Where rows of a library tab are used, and what to call those uses. */
const USED_IN: Partial<Record<SaveTab, Array<{ tab: string; column: string; what: string }>>> = {
  Exercises: [
    { tab: 'StrengthSets', column: 'exercise_id', what: 'logged set' },
    { tab: 'TemplateItems', column: 'exercise_id', what: 'saved workout line' },
    { tab: 'PlanItems', column: 'exercise_id', what: 'plan line' },
  ],
  HangWorkouts: [{ tab: 'PlanItems', column: 'hang_workout_id', what: 'plan line' }],
  Locations: [{ tab: 'Sessions', column: 'location_id', what: 'session' }],
};

interface Change {
  tab: string;
  before: StoredRow | undefined;
  after: AnyRow;
  changed: boolean;
}

export function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Blank -> null, and line breaks as Sheets keeps them. */
function clean(v: unknown): AnyRow[string] {
  if (isBlank(v)) return null;
  return (typeof v === 'string' ? v.replace(/\r\n?/g, '\n') : v) as AnyRow[string];
}

function requireId(tab: string, input: unknown): Record<string, unknown> {
  if (!isRecord(input)) throw new ApiError('bad_request', `A ${tab} row must be an object.`);
  if (typeof input.id !== 'string' || input.id === '') throw new ApiError('bad_request', `A ${tab} row needs an id.`);
  return input;
}

/** What the row will look like, and whether that differs from what the Sheet holds. */
function merge(tab: string, input: Record<string, unknown>, before: StoredRow | undefined, now: string): Change {
  const after: AnyRow = {};
  for (const c of getTab(tab).columns) after[c.name] = before ? before.row[c.name]! : null;
  for (const key of Object.keys(input)) if (MANAGED.indexOf(key) === -1) after[key] = clean(input[key]);
  const changed = !before || before.row.deleted === true || Object.keys(after).some((k) => !sameValue(after[k], before.row[k]));
  after.created_at = before?.row.created_at ?? now;
  after.updated_at = changed ? now : before.row.updated_at!;
  after.deleted = false;
  return { tab, before, after, changed };
}

function problemsWith(change: Change): string[] {
  const list = validateRow(change.tab, change.after);
  const order = change.after.order ?? change.after.set_no;
  return change.tab in PARENT_OF && order !== null ? list.map((p) => `${p} (row ${order})`) : list;
}

/** Child rows after the save: the ones sent, plus a soft-delete for each live row left out. */
function mergeChildren(db: Db, tab: ChildTab, parentId: string, inputs: unknown, now: string): Change[] {
  if (!Array.isArray(inputs)) throw new ApiError('bad_request', `children.${tab} must be a list.`);
  const { column } = PARENT_OF[tab];
  const sent = new Set<string>();
  const changes = inputs.map((raw) => {
    const input = requireId(tab, raw);
    const id = input.id as string;
    if (sent.has(id)) throw new ApiError('bad_request', `${tab} has the id ${id} twice.`);
    sent.add(id);
    const before = db.find(tab, id);
    if ((!isBlank(input[column]) && input[column] !== parentId) || (before && before.row[column] !== parentId)) {
      throw new ApiError('bad_request', `${tab} row ${id} belongs to a different parent.`);
    }
    return merge(tab, { ...input, [column]: parentId }, before, now);
  });
  for (const before of childrenOf(db, tab, parentId)) {
    if (before.row.deleted !== true && !sent.has(before.row.id as string)) changes.push(flagDeleted(tab, before, true, now));
  }
  return changes;
}

function childrenOf(db: Db, tab: ChildTab, parentId: string): StoredRow[] {
  return db.all(tab).filter((r) => r.row[PARENT_OF[tab].column] === parentId);
}

function flagDeleted(tab: string, before: StoredRow, deleted: boolean, now: string): Change {
  return { tab, before, after: { ...before.row, deleted, updated_at: now }, changed: true };
}

function childTabsOf(tab: SaveTab): readonly ChildTab[] {
  return tab in CHILD_TABS ? CHILD_TABS[tab as keyof typeof CHILD_TABS] : [];
}

/** The row as the Sheet holds it now, with all its live children. */
function currentUnit(db: Db, tab: SaveTab, row: AnyRow): SavedUnit {
  const tabs = childTabsOf(tab);
  if (!tabs.length) return { row };
  const children: Children = {};
  for (const t of tabs) {
    children[t] = childrenOf(db, t, row.id as string)
      .map((r) => r.row)
      .filter((r) => r.deleted !== true);
  }
  return { row, children };
}

function conflict(db: Db, tab: SaveTab, row: AnyRow, message: string): ApiError {
  return new ApiError('conflict', message, { current: currentUnit(db, tab, row) });
}

export function assertUnchanged(base: unknown, row: AnyRow, fail: (message: string) => ApiError): void {
  if (!sameValue(base, row.updated_at)) {
    throw fail(isBlank(base) ? 'This is already saved, with different content.' : 'This changed since you opened it.');
  }
}

/** Every new reference must point at a row that exists. References already in the Sheet are not rechecked. */
export function checkRefs(db: Db, changes: Array<Pick<Change, 'tab' | 'before' | 'after'>>, skip: readonly string[] = []): string[] {
  const problems: string[] = [];
  for (const { tab, before, after } of changes) {
    if (after.deleted === true) continue;
    for (const c of getTab(tab).columns) {
      const id = after[c.name];
      if (!c.ref || isBlank(id) || skip.indexOf(c.name) !== -1 || (before && before.row[c.name] === id)) continue;
      const target = db.find(c.ref, String(id));
      if (!target || target.row.deleted === true) problems.push(`${tab}.${c.name} points to ${id}, which is not in ${c.ref}`);
    }
  }
  return problems.filter((p, i) => problems.indexOf(p) === i);
}

/** Rules that go beyond single columns. */
function checkTabRules(db: Db, tab: SaveTab, change: Change): string[] {
  const { before, after } = change;
  if ((tab === 'Exercises' || tab === 'HangWorkouts') && !sameValue(after.source, before ? before.row.source : 'tyler')) {
    return [`${tab}.source is set when the row is made: tyler for rows from the app`];
  }
  const weekStart = after.week_start;
  if (tab === 'WeekNotes' && typeof weekStart === 'string' && isDate(weekStart) && mondayOf(weekStart) !== weekStart) {
    return [`WeekNotes.week_start must be a Monday (got ${weekStart})`];
  }
  return [];
}

function assertUnique(db: Db, tab: SaveTab, row: AnyRow): void {
  const rule = UNIQUE[tab];
  if (!rule) return;
  const other = db.live(tab).find((r) => r.id !== row.id && r[rule.column] === row[rule.column]);
  if (other) throw conflict(db, tab, other, `There is already a ${rule.what} for ${row[rule.column]}.`);
}

/** Deleting something that rows point to would leave the coach with ids that mean nothing. */
function assertUnused(db: Db, tab: SaveTab, row: AnyRow): void {
  const uses = (USED_IN[tab] ?? [])
    .map(({ tab: t, column, what }) => ({ what, n: db.live(t).filter((r) => r[column] === row.id).length }))
    .filter((u) => u.n > 0)
    .map((u) => `${u.n} ${u.what}${u.n === 1 ? '' : 's'}`);
  if (uses.length) throw invalid([`${row.name} is used by ${uses.join(' and ')}. Archive it instead, so its history stays readable`]);
}

function writeAll(db: Db, changes: Change[]): void {
  const added = new Map<string, AnyRow[]>();
  for (const c of changes) {
    if (!c.changed) continue;
    if (c.before) db.replace(c.tab, c.before.n, c.after);
    else added.set(c.tab, [...(added.get(c.tab) ?? []), c.after]);
  }
  added.forEach((rows, tab) => db.append(tab, rows));
}

function requireSaveTab(tab: unknown): SaveTab {
  if (SAVE_TABS.indexOf(tab as SaveTab) === -1) throw new ApiError('bad_request', `The app can't save to ${String(tab)}.`);
  return tab as SaveTab;
}

export function save(db: Db, now: string, payload: Actions['save']['payload']): SavedUnit {
  const tab = requireSaveTab(payload.tab);
  const input = { ...requireId(tab, payload.row) };
  const id = input.id as string;
  const before = db.find(tab, id);
  if (!before && !isBlank(input.updated_at)) {
    throw new ApiError('not_found', 'This is no longer in the Sheet. Someone may have removed the row by hand.');
  }
  if (!before && (tab === 'Exercises' || tab === 'HangWorkouts') && isBlank(input.source)) input.source = 'tyler';
  if (!before && tab === 'Sessions' && isBlank(input.source)) input.source = 'app';

  const parent = merge(tab, input, before, now);
  const sentChildren = payload.children ?? {};
  if (!isRecord(sentChildren)) throw new ApiError('bad_request', 'children must be an object of lists.');
  const allowed = childTabsOf(tab);
  const children: Change[] = [];
  for (const key of Object.keys(sentChildren) as ChildTab[]) {
    if (allowed.indexOf(key) === -1) throw new ApiError('bad_request', `${tab} rows have no ${key}.`);
    children.push(...mergeChildren(db, key, id, sentChildren[key], now));
  }

  if (before?.row.deleted === true) throw conflict(db, tab, before.row, 'This was deleted. Restore it before you change it.');
  const saved = (): SavedUnit => ({
    row: parent.after,
    ...(allowed.length ? { children: groupLive(Object.keys(sentChildren) as ChildTab[], children) } : {}),
  });
  if (!parent.changed && !children.some((c) => c.changed)) return saved();
  if (before) assertUnchanged(input.updated_at, before.row, (m) => conflict(db, tab, before.row, m));

  // A change to a child row counts as a change to the unit, so the parent's updated_at always moves.
  parent.changed = true;
  parent.after.updated_at = now;

  const all = [...children, parent];
  const problems = [
    ...all.filter((c) => c.changed && c.after.deleted !== true).reduce<string[]>((list, c) => list.concat(problemsWith(c)), []),
    ...checkTabRules(db, tab, parent),
  ];
  // References are only worth checking once the rows are well formed. The parent may be new, so skip links to it.
  if (!problems.length) {
    problems.push(...checkRefs(db, children, allowed.map((t) => PARENT_OF[t].column)), ...checkRefs(db, [parent]));
  }
  if (problems.length) throw invalid(problems);
  assertUnique(db, tab, parent.after);

  writeAll(db, all);
  return saved();
}

function groupLive(tabs: ChildTab[], changes: Change[]): Children {
  const out: Children = {};
  for (const t of tabs) out[t] = changes.filter((c) => c.tab === t && c.after.deleted !== true).map((c) => c.after);
  return out;
}

export function setDeleted(db: Db, now: string, payload: Actions['setDeleted']['payload']): SavedUnit {
  const tab = requireSaveTab(payload.tab);
  if (typeof payload.deleted !== 'boolean') throw new ApiError('bad_request', 'deleted must be true or false.');
  const before = typeof payload.id === 'string' ? db.find(tab, payload.id) : undefined;
  if (!before) throw new ApiError('not_found', 'This is no longer in the Sheet.');
  if ((before.row.deleted === true) === payload.deleted) return currentUnit(db, tab, before.row);
  assertUnchanged(payload.updated_at, before.row, (m) => conflict(db, tab, before.row, m));
  if (payload.deleted) assertUnused(db, tab, before.row);
  else assertUnique(db, tab, before.row);

  // Deleting stamps the row and its live children with the same time. Restoring brings back the
  // children with that stamp, and leaves alone the ones Tyler had removed earlier.
  const stamp = before.row.updated_at;
  const children = childTabsOf(tab).reduce<Change[]>((list, t) => {
    const rows = childrenOf(db, t, payload.id).filter((r) =>
      payload.deleted ? r.row.deleted !== true : r.row.deleted === true && r.row.updated_at === stamp,
    );
    return list.concat(rows.map((r) => flagDeleted(t, r, payload.deleted, now)));
  }, []);
  const parent = flagDeleted(tab, before, payload.deleted, now);
  writeAll(db, [...children, parent]);
  return {
    row: parent.after,
    ...(childTabsOf(tab).length ? { children: groupLive([...childTabsOf(tab)], children) } : {}),
  };
}

import type { Actions, AnyRow } from '../../../shared/api';
import { SETTINGS, type KeyDef } from '../../../shared/schema';
import type { Db } from './db';
import { ApiError, invalid } from './errors';
import { assertUnchanged, isRecord } from './save';

const TAB = 'Settings';

function problemWith(def: KeyDef, value: string): string | null {
  if (def.values && def.values.indexOf(value) === -1) return `${def.key} must be one of ${def.values.join(', ')} (got "${value}")`;
  if (def.numeric) {
    const { min, max, integer } = def.numeric;
    const n = Number(value);
    if (value.trim() === '' || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) {
      return `${def.key} must be a ${integer ? 'whole ' : ''}number from ${min} to ${max} (got "${value}")`;
    }
  }
  return null;
}

export function saveSettings(db: Db, now: string, payload: Actions['saveSettings']['payload']): { settings: AnyRow[] } {
  const { settings } = payload;
  if (!Array.isArray(settings) || !settings.length) throw new ApiError('bad_request', 'settings must be a list with at least one entry.');
  const problems: string[] = [];
  const seen = new Set<string>();
  const added: AnyRow[] = [];

  const rows = settings.map((s: unknown) => {
    const def = isRecord(s) ? (SETTINGS as readonly KeyDef[]).find((d) => d.key === s.key) : undefined;
    if (!isRecord(s) || !def) throw new ApiError('bad_request', `Unknown setting: ${isRecord(s) ? String(s.key) : String(s)}.`);
    if (seen.has(def.key)) throw new ApiError('bad_request', `settings has ${def.key} twice.`);
    seen.add(def.key);
    const value = String(s.value);
    const problem = problemWith(def, value);
    if (problem) problems.push(problem);

    const before = db.all(TAB).find((r) => r.row.key === def.key);
    if (!before) {
      const row: AnyRow = { key: def.key, value, created_at: now, updated_at: now };
      added.push(row);
      return row;
    }
    if (before.row.value === value) return before.row;
    assertUnchanged(s.updated_at, before.row, (m) => new ApiError('conflict', m, { current: { row: before.row } }));
    const after: AnyRow = { ...before.row, value, updated_at: now };
    db.replace(TAB, before.n, after);
    return after;
  });

  if (problems.length) throw invalid(problems);
  db.append(TAB, added);
  return { settings: rows };
}

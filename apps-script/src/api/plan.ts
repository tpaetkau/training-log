/** Plan status: the only part of the plan the app may write (SPEC.md 5.3). */
import type { Actions, AnyRow } from '../../../shared/api';
import { getTab } from '../../../shared/schema';
import { isBlank, validateValue } from '../../../shared/validate';
import type { Db, StoredRow } from './db';
import { ApiError, invalid } from './errors';
import { assertUnchanged, checkRefs, isRecord, sameValue } from './save';

const TAB = 'PlanSessions';

export function setPlanStatus(db: Db, now: string, payload: Actions['setPlanStatus']['payload']): { rows: AnyRow[] } {
  const { updates } = payload;
  if (!Array.isArray(updates) || !updates.length) throw new ApiError('bad_request', 'updates must be a list with at least one row.');
  const tab = getTab(TAB);
  const writable = tab.appWritable!;
  const seen = new Set<string>();
  const problems: string[] = [];

  const changes = updates.map((u: unknown) => {
    if (!isRecord(u) || typeof u.id !== 'string') throw new ApiError('bad_request', 'Each update needs a plan session id.');
    if (seen.has(u.id)) throw new ApiError('bad_request', `updates has ${u.id} twice.`);
    seen.add(u.id);
    const refused = Object.keys(u).filter((k) => k !== 'id' && writable.indexOf(k) === -1);
    if (refused.length) throw new ApiError('bad_request', `The app can't change ${TAB}.${refused[0]}; the coach writes it.`);

    const before = db.find(TAB, u.id);
    const fail = (message: string) => new ApiError('conflict', message, { current: { row: before!.row } });
    if (!before) throw new ApiError('not_found', `The plan has no session ${u.id}.`);
    if (before.row.deleted === true) throw fail('The coach removed this from the plan.');

    const after: AnyRow = { ...before.row };
    for (const c of writable) if (c !== 'updated_at' && c in u) after[c] = isBlank(u[c]) ? null : (u[c] as string);
    const changed = writable.some((c) => !sameValue(after[c], before.row[c]));
    if (changed) {
      assertUnchanged(u.updated_at, before.row, fail);
      after.updated_at = now;
      // Only the app's own columns: a slip elsewhere in the coach's row must not block Tyler.
      for (const c of tab.columns) if (writable.indexOf(c.name) !== -1) problems.push(...validateValue(TAB, c, after[c.name]));
    }
    return { tab: TAB, before: before as StoredRow, after, changed };
  });

  if (!problems.length) problems.push(...checkRefs(db, changes));
  if (problems.length) throw invalid(problems);
  for (const c of changes) if (c.changed) db.patch(TAB, c.before.n, c.after, writable);
  return { rows: changes.map((c) => c.after) };
}

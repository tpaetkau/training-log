import { beforeEach, describe, expect, it } from 'vitest';
import type { AnyRow } from '../shared/api';
import { makeApi } from './fake-sheet';

let api: ReturnType<typeof makeApi>;
beforeEach(() => (api = makeApi()));

const session = (over: AnyRow = {}): AnyRow => ({ id: 's1', date: '2026-12-14', session_type: 'strength', updated_at: null, ...over });
const set = (id: string, set_no: number, over: AnyRow = {}): AnyRow => ({
  id,
  exercise_id: 'ex-back-squat',
  exercise_order: 1,
  set_no,
  set_type: 'work',
  reps: 5,
  load_kg: 80,
  ...over,
});
const newSession = (sets: AnyRow[] = [set('a', 1), set('b', 2)]) =>
  api.ok('save', { tab: 'Sessions', row: session(), children: { StrengthSets: sets } });

describe('save a session', () => {
  it('writes the session and its sets, and fills the columns the server owns', () => {
    const saved = newSession();
    expect(saved.row).toMatchObject({ id: 's1', source: 'app', deleted: false, title: null });
    expect(saved.row.created_at).toBe(saved.row.updated_at);
    expect(saved.children!.StrengthSets).toHaveLength(2);
    expect(api.sheet.row('Sessions', 's1')).toEqual(saved.row);
    expect(api.sheet.row('StrengthSets', 'b')).toMatchObject({ session_id: 's1', set_no: 2, load_kg: 80, deleted: false });
  });

  it('ignores created_at, updated_at and deleted from the caller', () => {
    const saved = api.ok('save', { tab: 'Sessions', row: session({ created_at: 'x', deleted: true }) });
    expect(saved.row.deleted).toBe(false);
    expect(saved.row.created_at).not.toBe('x');
  });

  it('soft-deletes sets left out, keeps the rest untouched, and adds new ones', () => {
    const first = newSession();
    const next = api.ok('save', { tab: 'Sessions', row: first.row, children: { StrengthSets: [set('a', 1), set('c', 2, { reps: 3 })] } });
    expect(api.sheet.row('StrengthSets', 'b')).toMatchObject({ deleted: true, updated_at: next.row.updated_at });
    expect(api.sheet.row('StrengthSets', 'a').updated_at).toBe(first.row.updated_at);
    expect(api.sheet.rows('StrengthSets')).toHaveLength(3);
    expect(next.children!.StrengthSets!.map((r) => r.id)).toEqual(['a', 'c']);
  });

  it('brings back a removed set when it is sent again', () => {
    const first = newSession();
    const second = api.ok('save', { tab: 'Sessions', row: first.row, children: { StrengthSets: [set('a', 1)] } });
    api.ok('save', { tab: 'Sessions', row: second.row, children: { StrengthSets: [set('a', 1), set('b', 2)] } });
    expect(api.sheet.row('StrengthSets', 'b').deleted).toBe(false);
    expect(api.sheet.rows('StrengthSets')).toHaveLength(2);
  });

  it('moves the session updated_at when only a set changed', () => {
    const first = newSession();
    const next = api.ok('save', { tab: 'Sessions', row: first.row, children: { StrengthSets: [set('a', 1), set('b', 2, { reps: 6 })] } });
    expect(next.row.updated_at).not.toBe(first.row.updated_at);
    expect(next.row.created_at).toBe(first.row.created_at);
  });

  it('leaves child tabs alone when they are not sent, and empties them when sent empty', () => {
    const first = newSession();
    const second = api.ok('save', { tab: 'Sessions', row: { ...first.row, notes: 'Good' } });
    expect(api.sheet.rows('StrengthSets').every((r) => r.deleted === false)).toBe(true);
    api.ok('save', { tab: 'Sessions', row: second.row, children: { StrengthSets: [] } });
    expect(api.sheet.rows('StrengthSets').every((r) => r.deleted === true)).toBe(true);
  });

  it('keeps columns the caller left out, and clears the ones sent as null', () => {
    const first = api.ok('save', { tab: 'Sessions', row: session({ rpe: 7, notes: 'Windy' }) });
    const next = api.ok('save', { tab: 'Sessions', row: { id: 's1', updated_at: first.row.updated_at!, notes: null } });
    expect(next.row).toMatchObject({ rpe: 7, notes: null, date: '2026-12-14' });
  });
});

describe('conflicts and retries', () => {
  it('refuses a stale save, writes nothing, and returns what the Sheet holds', () => {
    const first = newSession();
    const second = api.ok('save', { tab: 'Sessions', row: { ...first.row, notes: 'From the phone' } });
    const writes = api.sheet.writes.length;
    const error = api.fail('save', { tab: 'Sessions', row: { ...first.row, notes: 'From a stale tab' }, children: { StrengthSets: [] } });
    expect(error.code).toBe('conflict');
    expect(error.current!.row).toEqual(second.row);
    expect(error.current!.children!.StrengthSets).toHaveLength(2);
    expect(api.sheet.writes).toHaveLength(writes);
  });

  it('treats a repeat of a save whose answer got lost as done', () => {
    const first = newSession();
    const writes = api.sheet.writes.length;
    expect(newSession()).toEqual(first);
    const edit = { tab: 'Sessions' as const, row: { ...first.row, rpe: 8 }, children: { StrengthSets: [set('a', 1)] } };
    const second = api.ok('save', edit);
    expect(api.ok('save', edit).row).toEqual(second.row);
    expect(api.sheet.writes.length - writes).toBe(2); // set b deleted and the session; the repeat writes nothing
  });

  it('refuses a new row whose id is taken by different content', () => {
    newSession();
    expect(api.fail('save', { tab: 'Sessions', row: session({ rpe: 3 }) }).code).toBe('conflict');
  });

  it('refuses to change a deleted session, or one missing from the Sheet', () => {
    const { row } = newSession();
    api.ok('setDeleted', { tab: 'Sessions', id: 's1', updated_at: row.updated_at as string, deleted: true });
    expect(api.fail('save', { tab: 'Sessions', row: { ...row, rpe: 5 } }).code).toBe('conflict');
    expect(api.fail('save', { tab: 'Sessions', row: session({ id: 'gone', updated_at: row.updated_at! }) }).code).toBe('not_found');
  });

  it('writes sets before the session, so a failure halfway can be retried', () => {
    const first = newSession();
    const edit = { tab: 'Sessions' as const, row: { ...first.row, rpe: 9 }, children: { StrengthSets: [set('a', 1, { reps: 8 }), set('c', 2)] } };
    api.sheet.failOnWrite = api.sheet.writes.length + 3; // set a, set b, then fail
    expect(api.fail('save', edit).code).toBe('server_error');
    expect(api.sheet.row('Sessions', 's1').updated_at).toBe(first.row.updated_at);
    api.sheet.failOnWrite = 0;
    expect(api.ok('save', edit).row.rpe).toBe(9);
    expect(api.sheet.rows('StrengthSets').filter((r) => !r.deleted).map((r) => [r.id, r.reps])).toEqual([['a', 8], ['c', 5]]);
  });
});

describe('validation', () => {
  it('lists every problem and writes nothing', () => {
    const error = api.fail('save', {
      tab: 'Sessions',
      row: session({ date: '2026-13-01', rpe: 11, colour: 'red' }),
      children: { StrengthSets: [set('a', 1, { set_type: 'warm-up' })] },
    });
    expect(error.code).toBe('invalid');
    expect(error.details).toHaveLength(4);
    expect(error.details!.join()).toMatch(/warm-up.*\(row 1\).*no column "colour".*2026-13-01.*at most 10/s);
    expect(api.sheet.writes).toEqual([]);
  });

  it('refuses links to rows that do not exist, but accepts old links to rows deleted since', () => {
    expect(api.fail('save', { tab: 'Sessions', row: session({ location_id: 'nope' }) }).details).toEqual([
      'Sessions.location_id points to nope, which is not in Locations',
    ]);
    expect(
      api.fail('save', { tab: 'Sessions', row: session(), children: { StrengthSets: [set('a', 1, { exercise_id: 'ex-nope' })] } }).code,
    ).toBe('invalid');
    const { row } = newSession();
    const cells = api.sheet.tabs.get('Exercises')!;
    cells.find((r) => r[0] === 'ex-back-squat')![cells[0]!.indexOf('deleted')] = true; // by hand, in the Sheet
    api.ok('save', { tab: 'Sessions', row, children: { StrengthSets: [set('a', 1, { reps: 4 }), set('b', 2)] } });
  });

  it('refuses child rows that repeat an id or belong to another session', () => {
    expect(api.fail('save', { tab: 'Sessions', row: session(), children: { StrengthSets: [set('a', 1), set('a', 2)] } }).code).toBe('bad_request');
    newSession();
    const other = session({ id: 's2' });
    expect(api.fail('save', { tab: 'Sessions', row: other, children: { StrengthSets: [set('a', 1)] } }).message).toMatch(/different parent/);
    expect(api.fail('save', { tab: 'Sessions', row: other, children: { TemplateItems: [] } }).code).toBe('bad_request');
  });

  it('never writes to the plan, Meta or README', () => {
    for (const tab of ['PlanSessions', 'PlanItems', 'Meta', 'README', 'StrengthSets', 'toString']) {
      expect(api.fail('save', { tab, row: { id: 'x' } }).code, tab).toBe('bad_request');
      expect(api.fail('setDeleted', { tab, id: 'x', updated_at: null, deleted: true }).code, tab).toBe('bad_request');
    }
  });
});

describe('schema version 2', () => {
  it('saves a hang workout with its blocks, and new columns on sessions', () => {
    const saved = api.ok('save', {
      tab: 'HangWorkouts',
      row: { id: 'w', name: 'Mine', protocol: 'low_load', updated_at: null },
      children: { HangWorkoutItems: [{ id: 'w-1', order: 1, hold_no: 19, fingers: 'front_three', feet_on: true, hang_s: 10, reps: 6, sets: 1 }] },
    });
    expect(saved.row).toMatchObject({ source: 'tyler', deleted: false });
    expect(saved.children!.HangWorkoutItems![0]).toMatchObject({ workout_id: 'w', feet_on: true });
    api.sheet.put('PlanItems', { id: 'p', plan_session_id: 'x', order: 1, item_type: 'hang', hang_workout_id: 'w' });
    expect(api.fail('setDeleted', { tab: 'HangWorkouts', id: 'w', updated_at: saved.row.updated_at as string, deleted: true }).message).toMatch(/1 plan line/);
    expect(api.ok('bootstrap', {}).tabs.HangWorkouts).toHaveLength(6);
  });
  it('upgrades the TEST Sheet only', () => {
    expect(api.fail('upgrade', {}).message).toMatch(/Only the TEST Sheet/);
    const body = JSON.stringify({ token: 'test-token-test-token-test-token-test-token', action: 'upgrade' });
    expect(api.raw(body, { sheetName: () => 'training-log-db-TEST' })).toEqual({ ok: true, data: { log: ['Updated the Sheet'] } });
  });
});

describe('delete and undo', () => {
  it('deletes the session with its sets, and restores only the sets deleted with it', () => {
    const first = newSession();
    const second = api.ok('save', { tab: 'Sessions', row: first.row, children: { StrengthSets: [set('a', 1)] } }); // b removed by hand
    const gone = api.ok('setDeleted', { tab: 'Sessions', id: 's1', updated_at: second.row.updated_at as string, deleted: true });
    expect(api.sheet.rows('StrengthSets').every((r) => r.deleted)).toBe(true);
    const back = api.ok('setDeleted', { tab: 'Sessions', id: 's1', updated_at: gone.row.updated_at as string, deleted: false });
    expect(back.row.deleted).toBe(false);
    expect(back.children!.StrengthSets!.map((r) => r.id)).toEqual(['a']);
    expect(api.sheet.row('StrengthSets', 'b').deleted).toBe(true);
  });

  it('is safe to repeat, and refuses a stale delete', () => {
    const { row } = newSession();
    const request = { tab: 'Sessions' as const, id: 's1', updated_at: row.updated_at as string, deleted: true };
    const edited = api.ok('save', { tab: 'Sessions', row: { ...row, rpe: 6 } });
    expect(api.fail('setDeleted', request).code).toBe('conflict');
    const gone = api.ok('setDeleted', { ...request, updated_at: edited.row.updated_at as string });
    expect(api.ok('setDeleted', request).row).toEqual(gone.row);
  });
});

describe('check-ins, week notes and the library', () => {
  it('keeps one check-in per date', () => {
    const first = api.ok('save', { tab: 'Checkins', row: { id: 'c1', date: '2026-12-14', energy: 4, updated_at: null } });
    const error = api.fail('save', { tab: 'Checkins', row: { id: 'c2', date: '2026-12-14', energy: 2, updated_at: null } });
    expect(error).toMatchObject({ code: 'conflict', current: { row: { id: 'c1', energy: 4 } } });
    const gone = api.ok('setDeleted', { tab: 'Checkins', id: 'c1', updated_at: first.row.updated_at as string, deleted: true });
    api.ok('save', { tab: 'Checkins', row: { id: 'c2', date: '2026-12-14', energy: 2, updated_at: null } });
    expect(api.fail('setDeleted', { tab: 'Checkins', id: 'c1', updated_at: gone.row.updated_at, deleted: false }).code).toBe('conflict');
  });

  it('wants week notes on a Monday', () => {
    api.ok('save', { tab: 'WeekNotes', row: { id: 'w1', week_start: '2026-12-14', note: 'Travel', updated_at: null } });
    expect(api.fail('save', { tab: 'WeekNotes', row: { id: 'w2', week_start: '2026-12-15', updated_at: null } }).message).toMatch(/Monday/);
  });

  it('marks new exercises as tyler, and lets him archive one the coach left half filled', () => {
    const mine = api.ok('save', { tab: 'Exercises', row: { id: 'x1', name: 'Sled push', measure: 'distance', updated_at: null } });
    expect(mine.row.source).toBe('tyler');
    expect(api.fail('save', { tab: 'Exercises', row: { ...mine.row, source: 'seed' } }).code).toBe('invalid');
    api.sheet.put('Exercises', { id: 'ex-sled', name: 'Sled pull', measure: 'distance', source: 'coach' });
    const row = api.ok('bootstrap', {}).tabs.Exercises.find((r) => r.id === 'ex-sled')!;
    const saved = api.ok('save', { tab: 'Exercises', row: { ...row, archived: true } });
    expect(saved.row).toMatchObject({ archived: true, source: 'coach', deleted: false });
    expect(saved.row.created_at).toBeTruthy();
  });

  it('deletes an unused exercise or place, and refuses one that is still in use', () => {
    const remove = (tab: 'Exercises' | 'Locations' | 'Sessions', id: string) => ({ tab, id, updated_at: api.sheet.row(tab, id).updated_at, deleted: true });
    api.ok('save', { tab: 'Locations', row: { id: 'gym', name: 'Test Walls', type: 'climbing_gym', updated_at: null } });
    api.ok('save', { tab: 'Sessions', row: session({ location_id: 'gym' }), children: { StrengthSets: [set('a', 1), set('b', 2)] } });
    api.sheet.put('PlanItems', { id: 'p', plan_session_id: 'x', order: 1, item_type: 'exercise', exercise_id: 'ex-back-squat' });
    expect(api.fail('setDeleted', remove('Exercises', 'ex-back-squat'))).toMatchObject({
      code: 'invalid',
      message: 'Back squat is used by 2 logged sets and 1 plan line. Archive it instead, so its history stays readable',
    });
    expect(api.fail('setDeleted', remove('Locations', 'gym')).message).toMatch(/^Test Walls is used by 1 session\./);
    api.ok('setDeleted', remove('Exercises', 'ex-front-squat'));
    api.ok('setDeleted', remove('Sessions', 's1')); // deleted rows don't count as use
    api.ok('setDeleted', remove('Locations', 'gym'));
  });

  it('saves a template with its items', () => {
    const items = [{ id: 'i1', order: 1, exercise_id: 'ex-deadlift', sets: 3, reps: 5 }];
    const saved = api.ok('save', {
      tab: 'Templates',
      row: { id: 't1', name: 'Pull day', session_type: 'strength', updated_at: null },
      children: { TemplateItems: items },
    });
    expect(saved.children!.TemplateItems![0]).toMatchObject({ template_id: 't1', sets: 3 });
  });
});

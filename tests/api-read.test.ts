import { beforeEach, describe, expect, it } from 'vitest';
import { headersOf, SCHEMA_VERSION, TABS } from '../shared/schema';
import { ApiError } from '../apps-script/src/api/errors';
import { FakeSheet, makeApi, SEEDED_AT, TOKEN } from './fake-sheet';
import { SEED_EXERCISES } from '../shared/seed';

let api: ReturnType<typeof makeApi>;
beforeEach(() => (api = makeApi()));

/** A plan week as the coach writes it. */
function coachWeek(sheet: FakeSheet): void {
  const base = { week_start: '2026-12-14', order: 1, status: 'planned', created_at: SEEDED_AT, updated_at: SEEDED_AT, deleted: false };
  sheet.put('PlanSessions', { ...base, id: 'plan-20261214-1', date: '2026-12-14', session_type: 'strength', title: 'Lower body', vo2max_rec: false });
  const sat = { ...base, date: '2026-12-19', option_group: 'sat-20261219' };
  sheet.put('PlanSessions', { ...sat, id: 'plan-20261214-2', session_type: 'trail_run', title: 'Long run', option_label: 'A' });
  sheet.put('PlanSessions', { ...sat, id: 'plan-20261214-3', session_type: 'alpine', title: 'Ski tour', option_label: 'B', deleted: null });
  sheet.put('PlanItems', { id: 'plan-20261214-1-1', plan_session_id: 'plan-20261214-1', order: 1, item_type: 'exercise', exercise_id: 'ex-back-squat', sets: 3, reps: 5, load_kg: 80 });
}

describe('the door', () => {
  it('answers unauthorized without touching the Sheet', () => {
    const over = { store: () => { throw new Error('touched the Sheet'); } };
    for (const body of ['{}', '[]', 'null', '{"action":"ping"}', '{"token":"","action":"ping"}', '{"token":5}', `{"token":"${TOKEN}x"}`]) {
      expect(api.raw(body, over).error.code, body).toBe('unauthorized');
    }
    expect(api.raw(JSON.stringify({ token: '', action: 'ping' }), { ...over, token: () => null }).error.code).toBe('unauthorized');
    expect(api.raw('not json', over).error.code).toBe('bad_request');
  });

  it('refuses unknown actions, including names every object has', () => {
    for (const action of ['drop', 'constructor', '__proto__', undefined]) {
      expect(api.raw(JSON.stringify({ token: TOKEN, action })).error.code).toBe('bad_request');
    }
  });

  it('locks writes and not reads', () => {
    api.ok('ping', {});
    api.ok('read', { tabs: ['Sessions'] });
    expect(api.locks.taken).toBe(0);
    api.ok('save', { tab: 'Locations', row: { id: 'l1', name: 'Test Walls', type: 'climbing_gym', updated_at: null } });
    expect(api.locks).toEqual({ taken: 1, held: false });
  });

  it('reports a busy lock and unexpected errors in plain words', () => {
    const body = JSON.stringify({ token: TOKEN, action: 'save', payload: {} });
    const busy = api.raw(body, { withLock: () => { throw new ApiError('busy', 'Another save is still running.'); } });
    expect(busy.error).toEqual({ code: 'busy', message: 'Another save is still running.' });
    expect(api.raw(body, { withLock: () => { throw new Error('boom'); } }).error.code).toBe('server_error');
    expect(api.errors).toHaveLength(1);
  });

  it('ping checks the schema version', () => {
    expect(api.ok('ping', {})).toMatchObject({ sheet: 'training-log-db-FAKE', schema_version: SCHEMA_VERSION });
    api.sheet.tabs.get('Meta')![1]![1] = '99';
    expect(api.fail('ping', {}).code).toBe('schema_mismatch');
  });

  it('stops when a column was moved or renamed in the Sheet', () => {
    api.sheet.tabs.get('Exercises')![0] = headersOf('Exercises').map((h) => (h === 'name' ? 'exercise' : h));
    expect(api.fail('bootstrap', {})).toMatchObject({ code: 'schema_mismatch', message: expect.stringContaining('exercise') });
  });
});

describe('reading', () => {
  it('bootstrap returns settings and the live library', () => {
    api.sheet.put('Exercises', { id: 'ex-old', name: 'Old', measure: 'reps', source: 'coach', deleted: true });
    const data = api.ok('bootstrap', {});
    expect(data.tabs.Exercises).toHaveLength(SEED_EXERCISES.length);
    expect(data.settings.find((s) => s.key === 'load_unit')!.value).toBe('lb');
    expect(data.problems).toEqual([]);
  });

  it('filters by date, with children following their parent', () => {
    coachWeek(api.sheet);
    const monday = api.ok('read', { tabs: ['PlanSessions', 'PlanItems'], from: '2026-12-14', to: '2026-12-14' });
    expect(monday.tabs.PlanSessions!.map((r) => r.id)).toEqual(['plan-20261214-1']);
    expect(monday.tabs.PlanItems).toHaveLength(1);
    const saturday = api.ok('read', { tabs: ['PlanItems', 'PlanSessions'], from: '2026-12-19', to: '2026-12-20' });
    expect(saturday.tabs.PlanSessions).toHaveLength(2); // blank deleted counts as live
    expect(saturday.tabs.PlanItems).toEqual([]);
    expect(api.ok('read', { tabs: ['PlanSessions'] }).tabs.PlanSessions).toHaveLength(3);
  });

  it('includes the note for a week the range only touches', () => {
    api.ok('save', { tab: 'WeekNotes', row: { id: 'w1', week_start: '2026-12-14', note: 'Travel', updated_at: null } });
    expect(api.ok('read', { tabs: ['WeekNotes'], from: '2026-12-17', to: '2026-12-18' }).tabs.WeekNotes).toHaveLength(1);
    expect(api.ok('read', { tabs: ['WeekNotes'], from: '2026-12-21', to: '2026-12-22' }).tabs.WeekNotes).toEqual([]);
  });

  it('reports a plan row whose mistyped date would hide it', () => {
    coachWeek(api.sheet);
    api.sheet.put('PlanSessions', { id: 'plan-20261214-4', week_start: '2026-12-14', date: 'Dec 15', order: 1, session_type: 'run', title: 'Easy', status: 'planned' });
    const { problems, tabs } = api.ok('read', { tabs: ['PlanSessions'], from: '2026-12-14', to: '2026-12-20' });
    expect(tabs.PlanSessions).toHaveLength(3);
    expect(problems).toEqual(['PlanSessions.date must be a date as YYYY-MM-DD (got "Dec 15") in plan-20261214-4']);
  });

  it('refuses bad ranges and tabs', () => {
    for (const payload of [
      { tabs: [] },
      { tabs: ['Meta'] },
      { tabs: ['Sessions'], from: '2026-12-14' },
      { tabs: ['Sessions'], from: '2026-12-15', to: '2026-12-14' },
      { tabs: ['Sessions'], from: 'today', to: 'tomorrow' },
    ]) {
      expect(api.fail('read', payload).code).toBe('bad_request');
    }
  });

  it('reads each tab once per request', () => {
    coachWeek(api.sheet);
    api.sheet.reads = [];
    api.ok('read', { tabs: ['PlanSessions', 'PlanItems'], from: '2026-12-14', to: '2026-12-20' });
    expect(api.sheet.reads.sort()).toEqual(['PlanItems', 'PlanSessions']);
  });

  it('exports every tab but README, deleted rows included', () => {
    api.sheet.put('Sessions', { id: 's1', date: '2026-12-14', session_type: 'run', source: 'app', deleted: true });
    const { tabs } = api.ok('export', {});
    expect(Object.keys(tabs)).toEqual(TABS.map((t) => t.name).filter((n) => n !== 'README'));
    expect(tabs.Sessions.rows).toHaveLength(1);
    expect(tabs.Sessions.rows[0]).toHaveLength(tabs.Sessions.columns.length);
  });
});

describe('plan status', () => {
  beforeEach(() => coachWeek(api.sheet));

  it('chooses option A and marks B not chosen, touching only the app columns', () => {
    const before = api.sheet.row('PlanSessions', 'plan-20261214-2');
    api.ok('save', { tab: 'Sessions', row: { id: 's1', date: '2026-12-19', session_type: 'trail_run', plan_session_id: before.id, updated_at: null } });
    api.sheet.writes = [];
    const { rows } = api.ok('setPlanStatus', {
      updates: [
        { id: 'plan-20261214-2', updated_at: SEEDED_AT, status: 'done', session_id: 's1' },
        { id: 'plan-20261214-3', updated_at: SEEDED_AT, status: 'not_chosen' },
      ],
    });
    expect(rows.map((r) => r.status)).toEqual(['done', 'not_chosen']);
    expect(api.sheet.row('PlanSessions', before.id)).toEqual({ ...before, status: 'done', session_id: 's1', updated_at: rows[0]!.updated_at });
    expect(api.sheet.writes.every((w) => /\+1$/.test(w))).toBe(true); // single cells
  });

  it('writes nothing when one of the rows is stale', () => {
    const error = api.fail('setPlanStatus', {
      updates: [
        { id: 'plan-20261214-2', updated_at: SEEDED_AT, status: 'done' },
        { id: 'plan-20261214-3', updated_at: '2026-12-01T00:00:00.000-07:00', status: 'not_chosen' },
      ],
    });
    expect(error).toMatchObject({ code: 'conflict', current: { row: { id: 'plan-20261214-3' } } });
    expect(api.sheet.writes).toEqual([]);
  });

  it("refuses the coach's columns, bad values, missing sessions and unknown rows", () => {
    const u = { id: 'plan-20261214-1', updated_at: SEEDED_AT };
    expect(api.fail('setPlanStatus', { updates: [{ ...u, title: 'Rest' }] }).message).toMatch(/coach writes it/);
    expect(api.fail('setPlanStatus', { updates: [{ ...u, deleted: true }] }).code).toBe('bad_request');
    expect(api.fail('setPlanStatus', { updates: [{ ...u, status: 'finished' }] }).code).toBe('invalid');
    expect(api.fail('setPlanStatus', { updates: [{ ...u, status: null }] }).code).toBe('invalid');
    expect(api.fail('setPlanStatus', { updates: [{ ...u, session_id: 'nope' }] }).code).toBe('invalid');
    expect(api.fail('setPlanStatus', { updates: [{ ...u, id: 'plan-x' }] }).code).toBe('not_found');
    expect(api.sheet.writes).toEqual([]);
  });

  it('is safe to repeat', () => {
    const request = { updates: [{ id: 'plan-20261214-1', updated_at: SEEDED_AT, status: 'skipped' as const, status_note: 'Sick' }] };
    expect(api.ok('setPlanStatus', request)).toEqual(api.ok('setPlanStatus', request));
  });
});

describe('settings', () => {
  it('saves valid values with the same conflict rule', () => {
    const { settings } = api.ok('saveSettings', { settings: [{ key: 'load_unit', value: 'kg', updated_at: SEEDED_AT }] });
    expect(settings[0]).toMatchObject({ value: 'kg', created_at: SEEDED_AT });
    expect(api.fail('saveSettings', { settings: [{ key: 'load_unit', value: 'lb', updated_at: SEEDED_AT }] }).code).toBe('conflict');
  });

  it('refuses unknown keys and values out of range', () => {
    expect(api.fail('saveSettings', { settings: [{ key: 'theme', value: 'dark', updated_at: null }] }).code).toBe('bad_request');
    for (const [key, value] of [['load_unit', 'stone'], ['default_rest_s', '90.5'], ['default_floor_height_m', ''], ['default_floor_height_m', '40']]) {
      expect(api.fail('saveSettings', { settings: [{ key, value, updated_at: SEEDED_AT }] }).code, `${key}=${value}`).toBe('invalid');
    }
    expect(api.sheet.writes).toEqual([]);
  });
});

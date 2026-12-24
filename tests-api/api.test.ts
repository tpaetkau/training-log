/**
 * Integration tests against training-log-db-TEST (npm run test:api). They cover what the unit tests
 * can't: the transport, the lock, and what Google Sheets really does to the values. Every row they
 * make is dated in 2020 and soft-deleted at the end.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AnyRow, SavedUnit, SaveTab } from '../shared/api';
import { SCHEMA_VERSION, TABS } from '../shared/schema';
import { call, fail, ok, post } from './client';
import { SEED_EXERCISES } from '../shared/seed';

const run = `it${Date.now().toString(36)}`;
/** A week of its own for each run, so runs never meet each other's check-ins. */
const day = new Date(Date.UTC(2020, 0, 6) + (Math.floor(Date.now() / 1000) % 50) * 7 * 86400000).toISOString().slice(0, 10);
const made = new Map<string, { tab: SaveTab; id: string }>();

function track(tab: SaveTab, unit: SavedUnit): SavedUnit {
  made.set(`${tab}/${unit.row.id}`, { tab, id: unit.row.id as string });
  return unit;
}
const save = async (tab: SaveTab, row: AnyRow, children?: SavedUnit['children']) =>
  track(tab, await ok('save', children ? { tab, row, children } : { tab, row }));

beforeAll(async () => {
  // Stop before the first write if this is not the TEST Sheet.
  const { sheet } = await ok('ping', {});
  if (!/-TEST$/.test(sheet)) throw new Error(`Refusing to test against ${sheet}`);
});

afterAll(async () => {
  const left = [...made.values()];
  if (!left.length) return;
  const { tabs } = await ok('read', { tabs: [...new Set(left.map((m) => m.tab))] });
  const remove = async ({ tab, id }: (typeof left)[number]) => {
    const row = (tabs[tab] as AnyRow[]).find((r) => r.id === id);
    if (row) await ok('setDeleted', { tab, id, updated_at: row.updated_at as string | null, deleted: true });
  };
  // A few at a time: every write waits its turn for one lock.
  // Sessions and workouts go first: an exercise or place still in use can't be deleted.
  const library = (m: (typeof left)[number]) => m.tab === 'Exercises' || m.tab === 'Locations';
  for (const phase of [left.filter((m) => !library(m)), left.filter(library)]) {
    while (phase.length) await Promise.all(phase.splice(0, 4).map(remove));
  }
});

describe('transport', () => {
  it('answers a cross-origin POST with readable JSON, and says no without a token', async () => {
    const { response, json } = await post(JSON.stringify({ token: 'wrong', action: 'ping' }));
    expect(response.status).toBe(200);
    expect(response.headers.get('access-control-allow-origin')).toBe('*');
    expect(json).toEqual({ ok: false, error: { code: 'unauthorized', message: expect.any(String) } });
    expect((await post('')).json.error.code).toBe('bad_request');
  });

  it('ping names the Sheet and the time in Vancouver', async () => {
    const data = await ok('ping', {});
    expect(data.schema_version).toBe(SCHEMA_VERSION);
    expect(data.now).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}-07:00$/);
    expect(Math.abs(Date.parse(data.now) - Date.now())).toBeLessThan(120000);
  });
});

describe('sessions', () => {
  it('keeps every value exactly, through save, edit, delete and undo', async () => {
    const notes = '=>felt good\n\'90s mix, +5 "quoted" 🧗 5.10';
    const row: AnyRow = { id: `${run}-s1`, date: day, start_time: '07:05', session_type: 'strength', title: '=1+1', no_watch: false, notes, updated_at: null };
    const load = 185 * 0.45359237; // 185 lb: a number with a long tail
    const sets: AnyRow[] = [
      { id: `${run}-a`, exercise_id: 'ex-back-squat', exercise_order: 1, set_no: 1, set_type: 'work', reps: 5, load_kg: load, rir: 1.5 },
      { id: `${run}-b`, exercise_id: 'ex-pull-up', exercise_order: 2, set_no: 1, set_type: 'work', reps: 0, load_kg: -20 },
    ];
    const first = await save('Sessions', row, { StrengthSets: sets });

    const readBack = async () => {
      const { tabs } = await ok('read', { tabs: ['Sessions', 'StrengthSets'], from: day, to: day });
      return {
        session: tabs.Sessions!.find((s) => s.id === row.id),
        sets: tabs.StrengthSets!.filter((s) => s.session_id === row.id),
      };
    };
    let now = await readBack();
    expect(now.session).toEqual(first.row);
    expect(now.session).toMatchObject({ title: '=1+1', notes, start_time: '07:05', no_watch: false, rpe: null });
    expect(now.sets).toEqual(first.children!.StrengthSets);
    expect(now.sets[0]!.load_kg).toBeCloseTo(load, 9);

    // The same save again, as if the answer got lost.
    expect((await ok('save', { tab: 'Sessions', row, children: { StrengthSets: sets } })).row).toEqual(first.row);

    const second = await save('Sessions', { ...first.row, rpe: 8 }, { StrengthSets: [sets[0]!] });
    const stale = await fail('save', { tab: 'Sessions', row: { ...first.row, rpe: 3 } });
    expect(stale.code).toBe('conflict');
    expect(stale.current!.row).toEqual(second.row);

    const gone = await ok('setDeleted', { tab: 'Sessions', id: row.id as string, updated_at: second.row.updated_at as string, deleted: true });
    now = await readBack();
    expect(now).toEqual({ session: undefined, sets: [] });
    await ok('setDeleted', { tab: 'Sessions', id: row.id as string, updated_at: gone.row.updated_at as string, deleted: false });
    now = await readBack();
    expect(now.session!.rpe).toBe(8);
    expect(now.sets.map((s) => s.id)).toEqual([sets[0]!.id]);
  });

  it('keeps grades, climbs, hangs and legs as typed', async () => {
    const saved = await save(
      'Sessions',
      { id: `${run}-s2`, date: day, session_type: 'climb_indoor', updated_at: null },
      {
        ClimbEntries: [{ id: `${run}-c`, order: 1, discipline: 'lead', grade: '5.10', grade_system: 'yds', grade_index: 10, attempts: 1, laps: 4, result: 'flash' }],
        HangSets: [{ id: `${run}-h`, order: 1, protocol: 'max_hang', edge_mm: 20, grip: 'half_crimp', hands: 'both', added_load_kg: -5.5, hang_s: 10 }],
        EnduranceLegs: [{ id: `${run}-l`, order: 1, mode: 'stairs', floors: 40, vert_m: 120, pack_kg: 9.07 }],
      },
    );
    const { tabs } = await ok('read', { tabs: ['ClimbEntries', 'HangSets', 'EnduranceLegs'], from: day, to: day });
    expect(tabs.ClimbEntries!.find((r) => r.id === `${run}-c`)).toEqual(saved.children!.ClimbEntries![0]);
    expect(tabs.ClimbEntries!.find((r) => r.id === `${run}-c`)!.grade).toBe('5.10');
    expect(tabs.HangSets!.find((r) => r.id === `${run}-h`)).toEqual(saved.children!.HangSets![0]);
    expect(tabs.EnduranceLegs!.find((r) => r.id === `${run}-l`)).toEqual(saved.children!.EnduranceLegs![0]);
  });

  it('lets only one of several saves of the same version through', async () => {
    const { row } = await save('Locations', { id: `${run}-loc`, name: 'Lock test', type: 'gym', updated_at: null });
    const answers = await Promise.all([1, 2, 3].map((floors) => call('save', { tab: 'Locations', row: { ...row, floors } })));
    expect(answers.filter((a) => a.ok)).toHaveLength(1);
    expect(answers.filter((a) => !a.ok && a.error.code === 'conflict')).toHaveLength(2);
  });

  it('gives parallel new rows a place each', async () => {
    const ids = [1, 2, 3].map((n) => `${run}-p${n}`);
    await Promise.all(ids.map((id) => save('Locations', { id, name: id, type: 'other', updated_at: null })));
    const { tabs } = await ok('read', { tabs: ['Locations'] });
    expect(tabs.Locations!.filter((r) => ids.includes(r.id!))).toHaveLength(3);
  });
});

describe('the rest', () => {
  it('refuses to delete an exercise that a logged set uses', async () => {
    const id = `${run}-ex`;
    const { row } = await save('Exercises', { id, name: 'Test lift', measure: 'reps', updated_at: null });
    await save('Sessions', { id: `${run}-s3`, date: day, session_type: 'strength', updated_at: null }, { StrengthSets: [{ id: `${run}-u`, exercise_id: id, exercise_order: 1, set_no: 1, reps: 1 }] });
    const refused = await fail('setDeleted', { tab: 'Exercises', id, updated_at: row.updated_at as string, deleted: true });
    expect(refused.message).toMatch(/^Test lift is used by 1 logged set\. Archive it instead/);
  });

  it('keeps one check-in per date', async () => {
    await save('Checkins', { id: `${run}-k1`, date: day, energy: 4, illness: false, alcohol_drinks: 0, updated_at: null });
    expect((await fail('save', { tab: 'Checkins', row: { id: `${run}-k2`, date: day, energy: 2, updated_at: null } })).code).toBe('conflict');
  });

  it('keeps a body scan as logged, and reads it back by date', async () => {
    const sent = { id: `${run}-b1`, date: day, start_time: '06:45', kind: 'body_scan', title: 'Morning body scan', program: 'scan-morning', planned_min: 10, done_min: 9.5, completed: true, calm_before: 2, calm_after: 4, notes: '=1+1' };
    await save('Mindfulness', { ...sent, updated_at: null });
    const { tabs } = await ok('read', { tabs: ['Mindfulness'], from: day, to: day });
    expect(tabs.Mindfulness!.find((r) => r.id === sent.id)).toMatchObject(sent);
    expect((await fail('save', { tab: 'Mindfulness', row: { ...sent, id: `${run}-b2`, calm_after: 6, updated_at: null } })).code).toBe('invalid');
  });

  it('bootstrap returns the seeded library, and export every tab', async () => {
    const [boot, all] = await Promise.all([ok('bootstrap', {}), ok('export', {})]);
    expect(boot.tabs.HangWorkouts.length).toBeGreaterThanOrEqual(5);
    const known = new Map(boot.tabs.Exercises.map((e) => [e.id, e]));
    for (const e of SEED_EXERCISES) expect(known.get(e.id), e.id).toMatchObject({ measure: e.measure, stretch_type: e.stretch_type, muscle_group: e.muscle_group, pattern: e.pattern });
    expect(boot.settings.map((s) => s.key)).toContain('load_unit');
    expect(boot.problems).toEqual([]);
    expect(Object.keys(all.tabs)).toEqual(TABS.map((t) => t.name).filter((n) => n !== 'README'));
  });

  it('saves a setting only when it is valid', async () => {
    const { settings } = await ok('bootstrap', {});
    const rest = settings.find((s) => s.key === 'default_rest_s')!;
    expect((await fail('saveSettings', { settings: [{ key: 'default_rest_s', value: 'soon', updated_at: rest.updated_at }] })).code).toBe('invalid');
    const changed = (await ok('saveSettings', { settings: [{ key: 'default_rest_s', value: '95', updated_at: rest.updated_at }] })).settings[0]!;
    expect(changed.value).toBe('95');
    await ok('saveSettings', { settings: [{ key: 'default_rest_s', value: rest.value!, updated_at: changed.updated_at }] });
  });
});


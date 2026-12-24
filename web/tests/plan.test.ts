import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeApi, SEEDED_AT } from '../../tests/fake-sheet';
import type { AnyRow } from '../../shared/api';
import { NoAnswer, Refused, restoreRow, saveDraft, type Call } from '../src/core/api';
import { Drafts, type Draft } from '../src/core/drafts';
import { blocks, choose, chosen, describeItem, earned, itemTabs, missingWork, onlyCoachChanged, plannedClimb, plannedHang, plannedSet, targets, unfinished, watchLine, type PlanItem, type PlanSession } from '../src/core/plan';
import { blankRow } from '../src/core/rows';

const plan = (over: Partial<PlanSession>): PlanSession => ({ ...blankRow('PlanSessions'), id: 'plan-20261214-1', date: '2026-12-14', order: 1, status: 'planned', title: 'Run', session_type: 'run', ...over });
const item = (over: Partial<PlanItem>): PlanItem => ({ ...blankRow('PlanItems'), id: 'i', order: 1, item_type: 'exercise', ...over });

describe('wording', () => {
  it('shows targets and how to record', () => {
    const p = plan({ target_duration_min: 60, target_distance_km: 12.5, target_vert_m: 600, intensity: 'Z2', hr_ceiling_bpm: 145, garmin_profile: 'TRAIL-noVO2', vo2max_rec: false });
    expect(targets(p)).toEqual(['60 min', '12.5 km', '600 m up', 'Z2', 'HR under 145']);
    expect(watchLine(p)).toBe('Record as TRAIL-noVO2, VO2 max off');
    expect(targets(plan({}))).toEqual([]);
    expect(watchLine(plan({}))).toBeNull();
  });

  it('describes every kind of item', () => {
    const squat = { ...blankRow('Exercises'), measure: 'reps' as const };
    const say = (i: Partial<PlanItem>, e = squat) => describeItem(item(i), e, 'kg');
    expect(say({ sets: 3, reps: 5, load_kg: 80, rir_target: 2, rest_s: 180 })).toBe('3 x 5 @ 80 kg, RIR 2, rest 3 min');
    expect(say({ sets: 3, reps: 8, load_kg: 10 }, { ...squat, bodyweight: true } as never)).toBe('3 x 8 @ +10 kg');
    expect(say({ sets: 2, duration_s: 45 })).toBe('2 x 45 s');
    expect(say({ sets: 1 })).toBe('1 set');
    expect(say({ item_type: 'hang', sets: 3, reps: 6, duration_s: 7, rest_s: 3, edge_mm: 20, grip: 'half_crimp', load_kg: -5 })).toBe('3 x 6 x 7 s @ -5 kg, 20 mm half crimp, rest 3 s');
    expect(say({ item_type: 'climb', grade_target: '5.10a', laps: 4 })).toBe('5.10a, 4 laps');
    expect(say({ item_type: 'interval', reps: 6, duration_s: 180, rest_s: 90 })).toBe('6 x 3 min, rest 90 s');
    expect(say({ item_type: 'note', text: 'Easy' })).toBe('');
    expect(say({ sets: 2, duration_s: 30 }, { ...squat, measure: 'time', unilateral: true, stretch_type: 'static' } as never)).toBe('2 x 30 s each side');
  });
});

describe('options', () => {
  const a = plan({ id: 'a', option_group: 'sat', option_label: 'A' });
  const b = plan({ id: 'b', option_group: 'sat', option_label: 'B', order: 2 });
  it('groups the options of a day and keeps the order', () => {
    const other = plan({ id: 'c', order: 3 });
    expect(blocks([other, b, a]).map((x) => x.map((p) => p.id))).toEqual([['a', 'b'], ['c']]);
  });
  it('choosing one marks the other, and switching swaps them', () => {
    expect(chosen([a, b])).toBeNull();
    expect(choose([a, b], 'a').map((c) => [c.row.id, c.status])).toEqual([['b', 'not_chosen']]);
    const picked = [a, { ...b, status: 'not_chosen' as const }];
    expect(chosen(picked)!.id).toBe('a');
    expect(choose(picked, 'b').map((c) => [c.row.id, c.status])).toEqual([['a', 'not_chosen'], ['b', 'planned']]);
    expect(choose([{ ...a, status: 'done' }, b], 'b')).toEqual([]);
  });
});

describe('stretches around a session', () => {
  it('never make it partly done, but unfinished main work does', () => {
    const items = [item({ id: 'w', part: 'warmup', exercise_id: 'leg-swings' }), item({ id: 'm', exercise_id: 'squat', sets: 2 }), item({ id: 'c', part: 'cooldown', exercise_id: 'couch' })];
    const squat = { ...blankRow('StrengthSets'), exercise_id: 'squat', set_type: 'work' };
    expect(missingWork(items, { StrengthSets: [squat, squat] })).toEqual([]);
    expect(missingWork(items, { StrengthSets: [squat] }).map((i) => i.id)).toEqual(['m']);
    expect(unfinished(items, { StrengthSets: [squat, squat] }).map((i) => i.id)).toEqual(['w', 'c']);
  });
});

describe('status', () => {
  const session = { ...blankRow('Sessions'), id: 's1', date: '2026-12-14' };
  it('is done, partial, or moved with a note', () => {
    expect(earned(plan({}), session, false)).toEqual({ status: 'done', session_id: 's1', status_note: null });
    expect(earned(plan({}), session, true).status).toBe('partial');
    expect(earned(plan({}), { ...session, date: '2026-12-16' }, false)).toEqual({ status: 'moved', session_id: 's1', status_note: 'Done on Wednesday, 2026-12-16' });
  });
});

describe('what is left', () => {
  const items = [
    item({ id: 'sq', exercise_id: 'squat', sets: 3 }),
    item({ id: 'pl', exercise_id: 'plank', sets: null }),
    item({ id: 'c1', item_type: 'climb' }),
    item({ id: 'c2', item_type: 'climb' }),
    item({ id: 'n', item_type: 'note', text: 'Easy' }),
  ];
  const sets = (n: number, exercise_id: string, set_type = 'work') => Array.from({ length: n }, () => ({ exercise_id, set_type }));
  const left = (children: object) => unfinished(items, children as never).map((i) => i.id);

  it('is everything that can be checked, then less, then nothing', () => {
    expect(left({})).toEqual(['sq', 'pl', 'c1', 'c2']);
    expect(left({ StrengthSets: [...sets(2, 'squat'), ...sets(3, 'squat', 'warmup'), ...sets(1, 'plank')], ClimbEntries: [{}] })).toEqual(['sq', 'c2']);
    expect(left({ StrengthSets: [...sets(5, 'squat'), ...sets(1, 'plank')], ClimbEntries: [{}, {}] })).toEqual([]);
  });
  it('counts sets once when the plan has an exercise twice', () => {
    const twice = [item({ id: 'top', exercise_id: 'squat', sets: 1 }), item({ id: 'back-off', exercise_id: 'squat', sets: 3 })];
    expect(unfinished(twice, { StrengthSets: sets(2, 'squat') }).map((i) => i.id)).toEqual(['back-off']);
    expect(unfinished(twice, { StrengthSets: sets(4, 'squat') })).toEqual([]);
  });
});

describe('prefill', () => {
  it('sets, hangs and climbs start from the plan', () => {
    const last = { ...blankRow('StrengthSets'), exercise_id: 'x', set_type: 'warmup' as const, reps: 8, load_kg: 60 };
    expect(plannedSet(last, item({ reps: 5 }))).toMatchObject({ exercise_id: 'x', set_type: 'work', reps: 5, load_kg: 60 });
    expect(plannedHang(item({ item_type: 'hang', reps: 6, sets: 3, duration_s: 7, rest_s: 3, edge_mm: 20, grip: 'half_crimp' }))).toMatchObject({ protocol: 'repeaters', hang_s: 7, sets: 3 });
    expect(plannedHang(item({ item_type: 'hang', reps: 1, sets: 5, duration_s: 10, rest_s: 180 })).protocol).toBe('max_hang');
    const climb = { ...blankRow('ClimbEntries'), discipline: 'lead' as const, laps: 1, height_m: 14 };
    expect(plannedClimb(climb, item({ grade_target: 'v3', laps: 2 }), 'yds', 'v')).toMatchObject({ discipline: 'boulder', grade: 'V3', grade_index: 3, laps: 2, height_m: null });
    expect(plannedClimb(climb, item({ grade_target: '5.10a-b', laps: 4 }), 'yds', 'v')).toMatchObject({ discipline: 'lead', grade: null, laps: 4 });
  });
  it('asks for a logger per kind of item', () => {
    expect(itemTabs([item({}), item({ item_type: 'hang' }), item({ item_type: 'note' })])).toEqual(['StrengthSets', 'HangSets']);
  });
});

describe('saving a status', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  function setup() {
    const api = makeApi();
    const data = new Map<string, string>();
    const net = { down: false, delay: 0, log: [] as string[] };
    const call = (async (action: never, payload: never) => {
      if (net.delay) await new Promise((r) => setTimeout(r, net.delay));
      if (net.down) throw new NoAnswer('down');
      net.log.push(action);
      const r = api.call(action, payload);
      if (!r.ok) throw new Refused(r.error);
      return r.data;
    }) as unknown as Call;
    api.sheet.put('PlanSessions', { ...plan({}), week_start: '2026-12-14', purpose: 'Base', created_at: SEEDED_AT, updated_at: SEEDED_AT, deleted: false });
    const base = { status: 'planned', session_id: null, status_note: null };
    const drafts = new Drafts({
      storage: { get: (k) => (data.has(k) ? JSON.parse(data.get(k)!) : null), set: (k, v) => (data.set(k, JSON.stringify(v)), true), remove: (k) => void data.delete(k), keys: (p) => [...data.keys()].filter((k) => k.startsWith(p)) },
      save: (p) => saveDraft(call, p),
      restore: (tab, id, at) => restoreRow(call, tab, id, at),
      onSaved: () => {},
      onChange: () => {},
      onConflict: (d: Draft, current) => (d.tab !== 'PlanSessions' ? 'ask' : !current || current.row.deleted ? 'drop' : onlyCoachChanged(base, current.row) ? 'rebase' : 'ask'),
    });
    const inSheet = () => api.sheet.row('PlanSessions', 'plan-20261214-1');
    const finish = () => {
      drafts.open('Sessions', { ...blankRow('Sessions'), id: 's1', date: '2026-12-14', session_type: 'run', source: 'app', plan_session_id: 'plan-20261214-1' } as AnyRow);
      drafts.edit('s1', { rpe: 5 });
      drafts.open('PlanSessions', inSheet() as AnyRow);
      drafts.edit('plan-20261214-1', { status: 'done', session_id: 's1' });
      drafts.close('plan-20261214-1');
      drafts.close('s1');
    };
    const coach = (change: AnyRow) => {
      const cells = api.sheet.tabs.get('PlanSessions')!;
      const head = cells[0] as string[];
      for (const [k, v] of Object.entries({ ...change, updated_at: '2026-12-14T09:00:00.000-07:00' })) cells[1]![head.indexOf(k)] = v ?? '';
    };
    return { api, net, drafts, inSheet, finish, coach };
  }

  it('saves the session first, and the two never wait for each other forever', async () => {
    const t = setup();
    t.net.delay = 1000;
    t.finish();
    await vi.advanceTimersByTimeAsync(10000);
    expect(t.net.log).toEqual(['save', 'setPlanStatus']);
    expect(t.inSheet()).toMatchObject({ status: 'done', session_id: 's1', purpose: 'Base' });
    expect(t.drafts.all()).toEqual([]);
  });

  it('survives a dead connection', async () => {
    const t = setup();
    t.net.down = true;
    t.finish();
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.drafts.unsaved()).toHaveLength(2);
    t.net.down = false;
    await vi.advanceTimersByTimeAsync(70000);
    expect(t.inSheet().status).toBe('done');
    expect(t.drafts.all()).toEqual([]);
  });

  it('goes through when the coach reworded the session meanwhile, and keeps the new words', async () => {
    const t = setup();
    t.drafts.open('PlanSessions', t.inSheet() as AnyRow);
    t.coach({ purpose: 'Recovery' });
    t.drafts.edit('plan-20261214-1', { status: 'skipped', status_note: 'Sick' });
    t.drafts.close('plan-20261214-1');
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.inSheet()).toMatchObject({ status: 'skipped', status_note: 'Sick', purpose: 'Recovery' });
  });

  it('asks when the status itself changed elsewhere, and lets go when the coach removed the row', async () => {
    const t = setup();
    t.drafts.open('PlanSessions', t.inSheet() as AnyRow);
    t.coach({ status: 'skipped' });
    t.drafts.edit('plan-20261214-1', { status: 'done' });
    t.drafts.close('plan-20261214-1');
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.drafts.problem('plan-20261214-1')!.kind).toBe('conflict');
    expect(t.inSheet().status).toBe('skipped');
    t.drafts.discard('plan-20261214-1');

    const u = setup();
    u.drafts.open('PlanSessions', u.inSheet() as AnyRow);
    u.coach({ deleted: true });
    u.drafts.edit('plan-20261214-1', { status: 'done' });
    u.drafts.close('plan-20261214-1');
    await vi.advanceTimersByTimeAsync(1000);
    expect(u.drafts.all()).toEqual([]);
  });
});

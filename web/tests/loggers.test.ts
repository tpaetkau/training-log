import { describe, expect, it } from 'vitest';
import { gradeIndex, gradesOf, systemFor } from '../../shared/grades';
import { GRADE_SYSTEMS } from '../../shared/schema';
import { showLoad, storeLoad } from '../../shared/units';
import { summarize, withGrade, type Climb } from '../src/core/climbs';
import { describeHang, presetHang } from '../src/core/hangs';
import { firstLegs, newLeg, stairVert, syncLegs } from '../src/core/legs';
import { blankRow, fillRow, slimRow } from '../src/core/rows';
import { asTargets, linesFrom } from '../src/core/workouts';
import { describeSet, describeSets, groupSets, nextSet, ungroup, type Exercise, type StrengthSet } from '../src/core/sets';

describe('loads', () => {
  it('shows back exactly what was entered, in either unit', () => {
    for (let n = -1000; n <= 10000; n++) expect(showLoad(storeLoad(n / 10, 'lb'), 'lb')).toBe(n / 10 + 0);
    for (let n = 0; n <= 4000; n++) expect(showLoad(storeLoad(n / 4, 'kg'), 'kg')).toBe(n / 4);
    expect(storeLoad(185, 'lb')).toBe(83.91);
    expect(showLoad(80, 'lb')).toBe(176.4);
  });
});

describe('grades', () => {
  it('indexes every listed grade, rising from easy to hard', () => {
    for (const system of GRADE_SYSTEMS) {
      const index = gradesOf(system).map((g) => gradeIndex(g, system)!);
      expect(index.every((n) => typeof n === 'number')).toBe(true);
      expect(index, system).toEqual([...index].sort((a, b) => a - b));
      expect(new Set(gradesOf(system)).size).toBe(index.length);
    }
  });
  it('puts equal grades of two systems together', () => {
    expect(gradeIndex('5.10a', 'yds')).toBe(gradeIndex('6a', 'french'));
    expect(gradeIndex('5.12a', 'yds')).toBe(gradeIndex('7a+', 'french'));
    expect(gradeIndex('V4', 'v')).toBe(gradeIndex('6B', 'font'));
    expect(gradeIndex('V11', 'v')).toBe(gradeIndex('8a', 'font'));
  });
  it('keeps 5.9 below 5.10, and a plain 5.10 among its letters', () => {
    const [nine, ten, a, d] = ['5.9', '5.10', '5.10a', '5.10d'].map((g) => gradeIndex(g, 'yds')!);
    expect(nine! < a! && a! < ten! && ten! < d!).toBe(true);
  });
  it('has no index for unknown grades', () => {
    expect(gradeIndex('hard', 'yds')).toBeNull();
    expect(gradeIndex('5.10a', 'other')).toBeNull();
    expect(gradeIndex(null, 'yds')).toBeNull();
  });
  it('picks the system from the discipline', () => {
    expect((['lead', 'boulder', 'ice', 'mixed', 'alpine'] as const).map((d) => systemFor(d, 'yds', 'v'))).toEqual(['yds', 'v', 'wi', 'm', 'yds']);
  });
});

const exercise = (over: Partial<Exercise> = {}): Exercise => ({ ...blankRow('Exercises'), id: 'ex', name: 'Squat', measure: 'reps', ...over });
const set = (over: Partial<StrengthSet>): StrengthSet => ({ ...blankRow('StrengthSets'), exercise_id: 'ex', exercise_order: 1, set_no: 1, set_type: 'work', ...over });

describe('strength sets', () => {
  const three = [1, 2, 3].map((n) => set({ id: `${n}`, set_no: n, reps: 5, load_kg: 80 }));

  it('words last time as in the spec', () => {
    const last = [...three.slice(0, 2), { ...three[2]!, rir: 2 }];
    expect(describeSets([set({ set_type: 'warmup', reps: 8, load_kg: 40 }), ...last], exercise(), 'kg')).toBe('3 x 5 @ 80 kg, RIR 2');
    expect(describeSets([set({ reps: 5, load_kg: 80 }), set({ reps: 4, load_kg: 80 })], exercise(), 'kg')).toBe('5, 4 @ 80 kg');
    expect(describeSets([set({ reps: 5, load_kg: 80 }), set({ reps: 3, load_kg: 85 })], exercise(), 'kg')).toBe('5 @ 80 kg, 3 @ 85 kg');
  });

  it('words body weight, holds, carries and sides', () => {
    const pullUp = exercise({ bodyweight: true });
    expect(describeSet(set({ reps: 8 }), pullUp, 'lb')).toBe('8 reps');
    expect(describeSet(set({ reps: 5, load_kg: storeLoad(25, 'lb') }), pullUp, 'lb')).toBe('5 @ +25 lb');
    expect(describeSet(set({ reps: 5, load_kg: storeLoad(-20, 'lb'), set_type: 'warmup' }), pullUp, 'lb')).toBe('5 @ -20 lb, warm-up');
    expect(describeSet(set({ duration_s: 45 }), exercise({ measure: 'time' }), 'kg')).toBe('45 s');
    expect(describeSet(set({ distance_m: 40, load_kg: 32, side: 'left' }), exercise({ measure: 'distance' }), 'kg')).toBe('40 m @ 32 kg, left');
    const sides = ['left', 'right', 'left', 'right'].map((side) => set({ reps: 8, load_kg: 20, side: side as 'left' }));
    expect(describeSets(sides, exercise({ unilateral: true }), 'kg')).toBe('2 x 8 @ 20 kg each side');
  });

  it('renumbers after a delete or a move, and leaves untouched rows alone', () => {
    const rows = [...three, set({ id: 'p', exercise_id: 'pull', exercise_order: 2 })];
    const groups = groupSets(rows);
    expect(ungroup(groups)).toEqual(rows);
    expect(ungroup(groups)[0]).toBe(rows[0]);
    groups[0]!.sets.splice(0, 1);
    expect(ungroup([groups[1]!, groups[0]!]).map((r) => [r.id, r.exercise_order, r.set_no])).toEqual([['p', 1, 1], ['2', 2, 1], ['3', 2, 2]]);
  });

  it('suggests the last set again, then last time, then nothing', () => {
    expect(nextSet(exercise(), 'ex', three, [])).toMatchObject({ id: null, reps: 5, load_kg: 80, rir: null, side: null });
    expect(nextSet(exercise(), 'ex', [], [set({ set_type: 'warmup', reps: 10 }), set({ reps: 6, load_kg: 70 })])).toMatchObject({ reps: 6, load_kg: 70, set_type: 'work' });
    expect(nextSet(undefined, 'ex', [], [])).toMatchObject({ reps: null, load_kg: null, set_type: 'work' });
    const lunge = exercise({ unilateral: true });
    expect(nextSet(lunge, 'ex', [], []).side).toBe('both');
    expect(nextSet(lunge, 'ex', [set({ side: 'left' })], []).side).toBe('right');
  });
});

describe('saved workouts', () => {
  it('turns a session into lines, and lines into targets', () => {
    const sets = [
      set({ set_type: 'warmup', reps: 10, load_kg: 40 }),
      ...[1, 2, 3].map((n) => set({ set_no: n + 1, reps: 5, load_kg: 80 })),
      ...(['left', 'right', 'left', 'right'] as const).map((side, i) => set({ exercise_id: 'plank', exercise_order: 2, set_no: i + 1, reps: null, duration_s: 45, side })),
    ];
    const lines = linesFrom(sets);
    expect(lines).toMatchObject([
      { exercise_id: 'ex', order: 1, sets: 3, reps: 5, load_kg: 80 },
      { exercise_id: 'plank', order: 2, sets: 2, reps: null, duration_s: 45 },
    ]);
    expect(asTargets([...lines].reverse())).toMatchObject([
      { item_type: 'exercise', exercise_id: 'ex', sets: 3, reps: 5, load_kg: 80, rir_target: null },
      { exercise_id: 'plank', sets: 2, duration_s: 45 },
    ]);
  });
});

describe('climbs', () => {
  const climb = (over: Partial<Climb>): Climb => ({ ...blankRow('ClimbEntries'), discipline: 'lead', laps: 1, ...over });
  it('sums up routes, laps, sends, hardest sends and vert', () => {
    const s = summarize([
      climb({ ...withGrade('5.10a', 'yds'), result: 'flash', laps: 4, height_m: 14 }),
      climb({ ...withGrade('5.9', 'yds'), result: 'send', height_m: 14 }),
      climb({ ...withGrade('5.12a', 'yds'), result: 'fall', height_m: 14 }),
      climb({ discipline: 'boulder', ...withGrade('V4', 'v'), result: 'send' }),
    ]);
    expect(s).toEqual({ climbs: 4, laps: 7, sends: 3, hardest: ['5.10a', 'V4'], vert: 84 });
    expect(summarize([])).toEqual({ climbs: 0, laps: 0, sends: 0, hardest: [], vert: null });
  });
});

describe('hangs', () => {
  it('starts from the preset, then from last time without its RPE and notes', () => {
    const first = presetHang('repeaters', undefined);
    expect(first).toMatchObject({ hang_s: 7, rest_s: 3, reps: 6, sets: 3, hold_no: 19, edge_mm: 23, hands: 'both' });
    const again = presetHang('repeaters', { ...first, id: 'x', edge_mm: 18, added_load_kg: -5, rpe: 8, notes: 'Hard' });
    expect(again).toMatchObject({ id: null, edge_mm: 18, added_load_kg: -5, rpe: null, notes: null });
    expect(describeHang(again, 'kg')).toBe('Repeaters: 3 x 6 x 7 s, 18 mm half crimp, -5 kg');
  });
});

describe('legs', () => {
  const session = (over: object) => ({ ...blankRow('Sessions'), id: 's', session_type: 'run' as const, ...over });
  it('one leg copies the session', () => {
    const r = syncLegs(session({ duration_min: 50, no_watch: true, distance_km: 9, vert_m: 100 }), firstLegs('run'));
    expect(r.session).toEqual({});
    expect(r.legs[0]).toMatchObject({ mode: 'run', duration_min: 50, distance_km: 9, vert_m: 100, order: 1 });
    expect(syncLegs(session({ session_type: 'bike' }), r.legs).legs[0]).toMatchObject({ mode: 'bike', distance_km: null });
  });
  it('several legs add up to the session, with distance only when there was no watch', () => {
    const legs = [newLeg('run', 1, { duration_min: 40, distance_km: 7.1 }), newLeg('bike', 2, { duration_min: 65, distance_km: 25.2 })];
    expect(syncLegs(session({ session_type: 'run_bike', no_watch: true }), legs).session).toEqual({ duration_min: 105, distance_km: 32.3, vert_m: null });
    const watched = syncLegs(session({ session_type: 'run_bike' }), legs);
    expect(watched.session).toEqual({ duration_min: 105, distance_km: null, vert_m: null });
    expect(watched.legs[1]!.distance_km).toBeNull();
  });
  it('works out stair vert from floors', () => {
    expect(stairVert(newLeg('stairs', 1, { floors: 40 }), 3.05)).toBe(122);
    expect(stairVert(newLeg('stairs', 1, { steps: 700, vert_m: 120 }), 3)).toBe(120);
  });
});

it('slim rows come back whole', () => {
  const row = { ...set({ id: 'a', reps: 0 }), created_at: 'x' };
  expect(slimRow(row as never)).not.toHaveProperty('rir');
  expect(fillRow('StrengthSets', slimRow(row as never))).toEqual({ ...row, created_at: null });
});

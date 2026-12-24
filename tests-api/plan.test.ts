/**
 * The sample week in the TEST Sheet, which was appended through the Sheets connector the way COACH.md
 * tells the coach to. Proves that dates and ids survive that route and that the app only touches its
 * own columns.
 */
import { expect, it } from 'vitest';
import { fail, ok } from './client';

const WEEK = { from: '2026-12-21', to: '2026-12-27' };

it('reads a week the coach wrote, exactly as written', async () => {
  const { tabs, problems } = await ok('read', { tabs: ['PlanSessions', 'PlanItems'], ...WEEK });
  expect(problems).toEqual([]);
  const plan = tabs.PlanSessions!;
  expect(plan.map((p) => [p.id, p.date])).toEqual([
    ['plan-20261221-1', '2026-12-21'],
    ['plan-20261221-2', '2026-12-22'],
    ['plan-20261221-3', '2026-12-23'],
    ['plan-20261221-4', '2026-12-23'],
    ['plan-20261221-5', '2026-12-24'],
    ['plan-20261221-6', '2026-12-25'],
    ['plan-20261221-7', '2026-12-26'],
    ['plan-20261221-8', '2026-12-26'],
    ['plan-20261221-9', '2026-12-27'],
  ]);
  expect(plan.filter((p) => p.option_group === 'sat-20261226').map((p) => p.option_label)).toEqual(['A', 'B']);
  expect(plan[1]).toMatchObject({ vo2max_rec: false, target_duration_min: 45, target_distance_km: 7, target_vert_m: null, hr_ceiling_bpm: 145 });
  expect(plan[2]!.details).toBe('Warm up 10 min on the bike.\nMain lifts first, then the plank.');
  const items = tabs.PlanItems!;
  expect(items).toHaveLength(10);
  expect(items.find((i) => i.id === 'plan-20261221-1-1')).toMatchObject({ grade_target: '5.10a', laps: 4, sets: null });
  expect(items.find((i) => i.id === 'plan-20261221-3-1')).toMatchObject({ exercise_id: 'ex-back-squat', sets: 3, reps: 5, load_kg: 83.91, rir_target: 2, rest_s: 180 });
});

it('changes the status and nothing else, and puts it back', async () => {
  const read = async () => (await ok('read', { tabs: ['PlanSessions'], ...WEEK })).tabs.PlanSessions!.find((p) => p.id === 'plan-20261221-9')!;
  const before = await read();
  const skip = { id: before.id!, updated_at: before.updated_at, status: 'skipped' as const, status_note: "=can't, travelling" };
  const [skipped] = (await ok('setPlanStatus', { updates: [skip] })).rows;
  const after = await read();
  expect(after).toEqual(skipped);
  expect(after).toEqual({ ...before, status: 'skipped', status_note: skip.status_note, updated_at: after.updated_at });
  expect((await fail('setPlanStatus', { updates: [{ ...skip, status: 'done' }] })).code).toBe('conflict');
  await ok('setPlanStatus', { updates: [{ id: before.id!, updated_at: after.updated_at, status: before.status, status_note: before.status_note }] });
});

it('reads the stretches a coach put before and after a run', async () => {
  const { tabs, problems } = await ok('read', { tabs: ['PlanSessions', 'PlanItems'], from: '2026-12-28', to: '2026-12-28' });
  expect(problems).toEqual([]);
  expect(tabs.PlanSessions!.map((p) => [p.id, p.session_type])).toEqual([['plan-20261228-1', 'run']]);
  expect(tabs.PlanItems!.map((i) => [i.exercise_id, i.part, i.sets, i.duration_s, i.text])).toEqual([
    ['ex-leg-swings', 'warmup', 1, 30, null],
    ['ex-soleus-stretch', 'cooldown', 2, 45, 'Heel down.'],
  ]);
});

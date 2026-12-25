import type { Page } from '@playwright/test';
import { addDays, mondayOf } from '../../shared/dates';
import type { FakeSheet } from '../../tests/fake-sheet';
import { connect, expect, phoneToday, test } from './fixtures';

const day = phoneToday();
const week = mondayOf(day);
const STAMP = '2026-12-01T08:00:00.000-07:00';
const base = { week_start: week, order: 1, status: 'planned', created_at: STAMP, updated_at: STAMP, deleted: false };

function coach(sheet: FakeSheet) {
  const session = (id: string, row: object) => sheet.put('PlanSessions', { ...base, id, date: day, ...row });
  const item = (id: string, plan_session_id: string, row: object) => sheet.put('PlanItems', { id, plan_session_id, order: 1, created_at: STAMP, updated_at: STAMP, deleted: false, ...row });
  return { session, item };
}
const status = (sheet: FakeSheet, id: string) => {
  const { status, session_id, status_note } = sheet.row('PlanSessions', id);
  return { status, session_id, status_note };
};
const card = (app: Page, title: string) => app.locator('.plan').filter({ has: app.getByRole('heading', { name: title }) });

test('log against the plan: sets filled in, a break halfway, and the plan says done', async ({ app, api }) => {
  const { session, item } = coach(api.sheet);
  session('p1', { session_type: 'strength', title: 'Lower body', purpose: 'Keep the legs strong', garmin_profile: 'STRENGTH', vo2max_rec: false });
  item('p1-1', 'p1', { item_type: 'exercise', exercise_id: 'ex-back-squat', sets: 2, reps: 5, load_kg: 83.91, rir_target: 2, rest_s: 180, text: 'Slow down' });
  item('p1-2', 'p1', { order: 2, item_type: 'exercise', exercise_id: 'ex-side-plank', sets: 1, duration_s: 45 });
  item('p1-3', 'p1', { order: 3, item_type: 'note', text: 'Warm up 10 min' });
  await connect(app);
  await expect(card(app, 'Lower body')).toContainText('Back squat 2 x 5 @ 185 lb, RIR 2, rest 3 min. Slow down');
  await expect(card(app, 'Lower body')).toContainText('Record as STRENGTH, VO2 max off');
  await app.getByRole('button', { name: 'Log this' }).click();
  await expect(app.getByText('Warm up 10 min')).toBeVisible();

  // It opens on the first exercise. Reps and load come from the plan, and so does the rest.
  await app.getByRole('button', { name: 'Log set 1 of 2' }).click();
  await expect(app.getByRole('timer')).toHaveText(/Rest (3:00|2:5\d)/);
  await app.getByRole('button', { name: 'Back', exact: true }).click();
  expect(status(api.sheet, 'p1').status).toBe('planned'); // not finished yet

  await app.getByRole('button', { name: 'Continue' }).click();
  await expect(app.getByRole('button', { name: /^Side plank/ })).toBeVisible(); // still waiting
  await app.getByRole('button', { name: 'Log set 2 of 2' }).click();
  await app.getByRole('button', { name: /^Side plank/ }).click();
  await app.getByRole('button', { name: 'Log set 1 of 1' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();

  await expect(card(app, 'Lower body')).toContainText('Done');
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('done');
  const logged = api.sheet.rows('Sessions');
  expect(logged).toHaveLength(1);
  expect(logged[0]).toMatchObject({ plan_session_id: 'p1', title: 'Lower body', session_type: 'strength', date: day });
  expect(status(api.sheet, 'p1').session_id).toBe(logged[0]!.id);
  expect(api.sheet.rows('StrengthSets')).toMatchObject([
    { exercise_id: 'ex-back-squat', exercise_order: 1, set_no: 1, reps: 5, load_kg: 83.91 },
    { exercise_id: 'ex-back-squat', exercise_order: 1, set_no: 2, reps: 5, load_kg: 83.91 },
    { exercise_id: 'ex-side-plank', exercise_order: 2, duration_s: 45 },
  ]);
  expect(api.sheet.row('PlanSessions', 'p1')).toMatchObject({ title: 'Lower body', purpose: 'Keep the legs strong', created_at: STAMP });
});

test('half a session is partly done, unless Tyler says it was all of it', async ({ app, api }) => {
  const { session, item } = coach(api.sheet);
  session('p1', { session_type: 'strength', title: 'Lower body' });
  item('p1-1', 'p1', { item_type: 'exercise', exercise_id: 'ex-back-squat', sets: 1, reps: 5 });
  item('p1-2', 'p1', { order: 2, item_type: 'exercise', exercise_id: 'ex-side-plank', sets: 2, duration_s: 45 });
  await connect(app);
  await app.getByRole('button', { name: 'Log this' }).click();
  await app.getByRole('button', { name: 'Log set 1 of 1' }).click();
  await expect(app.getByText('Not logged in full: Side plank')).toBeVisible();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect(card(app, 'Lower body')).toContainText('Partly done');
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('partial');
  await app.getByRole('button', { name: 'Open session' }).click();
  await app.getByRole('group', { name: 'Did you do what was planned?' }).getByRole('button', { name: 'All of it' }).click();
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('done');
});

test('finishing the rest of a partly done session makes it done', async ({ app, api }) => {
  const { session, item } = coach(api.sheet);
  session('p1', { session_type: 'strength', title: 'Lower body' });
  item('p1-1', 'p1', { item_type: 'exercise', exercise_id: 'ex-back-squat', sets: 1, reps: 5 });
  item('p1-2', 'p1', { order: 2, item_type: 'exercise', exercise_id: 'ex-side-plank', sets: 1, duration_s: 45 });
  await connect(app);
  await app.getByRole('button', { name: 'Log this' }).click();
  await app.getByRole('button', { name: 'Log set 1 of 1' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('partial');
  await app.getByRole('button', { name: 'Open session' }).click();
  await expect(app.getByRole('button', { name: /^Side plank/ })).toBeVisible(); // still waiting, and already open
  await app.getByRole('button', { name: 'Log set 1 of 1' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('done');
  expect(api.sheet.rows('StrengthSets')).toHaveLength(2);
});

test('Saturday options: side by side, choose one, change your mind', async ({ app, api }) => {
  const { session } = coach(api.sheet);
  session('a', { session_type: 'trail_run', title: 'Long run', option_group: 'sat', option_label: 'A', target_duration_min: 180 });
  session('b', { order: 2, session_type: 'alpine', title: 'Ski tour', option_group: 'sat', option_label: 'B' });
  await connect(app);
  const [a, b] = [await card(app, 'Long run').boundingBox(), await card(app, 'Ski tour').boundingBox()];
  expect(a!.y).toBe(b!.y);
  expect(a!.x + a!.width).toBeLessThanOrEqual(b!.x);
  await app.getByRole('button', { name: 'Choose A' }).click();
  await expect(card(app, 'Ski tour')).toBeHidden();
  await expect.poll(() => status(api.sheet, 'b').status).toBe('not_chosen');
  expect(status(api.sheet, 'a').status).toBe('planned');
  await app.getByRole('button', { name: 'Switch to B: Ski tour' }).click();
  await expect.poll(() => [status(api.sheet, 'a').status, status(api.sheet, 'b').status]).toEqual(['not_chosen', 'planned']);
  await app.getByRole('button', { name: 'Log this' }).click();
  await app.getByRole('group', { name: 'Did you do what was planned?' }).getByRole('button', { name: 'Part of it' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => status(api.sheet, 'b').status).toBe('partial');
  await expect(app.getByRole('button', { name: /Switch to/ })).toBeHidden();
});

test('skip with a reason, put it back, and undo a delete: the plan follows', async ({ app, api }) => {
  coach(api.sheet).session('p1', { session_type: 'mobility', title: 'Hips' });
  await connect(app);
  await app.getByRole('button', { name: 'Skip', exact: true }).click();
  await app.getByLabel('Why?').fill('Travel');
  await app.getByRole('button', { name: 'Skip it' }).click();
  await expect.poll(() => status(api.sheet, 'p1')).toEqual({ status: 'skipped', session_id: null, status_note: 'Travel' });
  await app.getByRole('button', { name: 'Put it back' }).click();
  await expect.poll(() => status(api.sheet, 'p1')).toEqual({ status: 'planned', session_id: null, status_note: null });

  await app.getByRole('button', { name: 'Log this' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('done');
  await app.getByRole('button', { name: 'Open session' }).click();
  await app.getByRole('button', { name: 'Delete session' }).click();
  await expect.poll(() => status(api.sheet, 'p1')).toEqual({ status: 'planned', session_id: null, status_note: null });
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('done');
  expect(api.sheet.rows('Sessions').filter((s) => !s.deleted)).toHaveLength(1);
});

test('week: statuses, a session moved to another day, and the note to the coach', async ({ app, api }) => {
  const { session } = coach(api.sheet);
  const other = addDays(week, day === week ? 1 : 0); // another day of this week
  session('p1', { date: other, session_type: 'run', title: 'Easy run', target_duration_min: 45 });
  session('p2', { date: 'Dec 15', session_type: 'run', title: 'Lost run' });
  await connect(app);
  await app.getByRole('button', { name: 'Week' }).click();
  await expect(app.getByText('The plan has a slip for the coach to fix')).toBeVisible();
  await app.getByRole('button', { name: /^Easy run/ }).click();
  await app.getByRole('button', { name: 'Log this' }).click();
  // A day that has passed is taken for the day he did it.
  if (other < day) await app.getByRole('button', { name: 'I did it today' }).click();
  await app.getByLabel('Duration (min)').fill('45');
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect(app.getByRole('button', { name: /^Easy run.*Moved$/ })).toBeVisible();
  await expect(app.getByRole('button', { name: /^Easy run.*Moved here/ })).toBeVisible();
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('moved');
  expect(status(api.sheet, 'p1').status_note).toContain(day);

  await app.getByLabel('Note to coach').fill('Travel on Friday');
  await app.getByRole('button', { name: 'Today' }).click(); // before the autosave
  await expect.poll(() => api.sheet.rows('WeekNotes')).toMatchObject([{ week_start: week, note: 'Travel on Friday' }]);
  await app.getByRole('button', { name: 'Week' }).click();
  await expect(app.getByLabel('Note to coach')).toHaveValue('Travel on Friday');
});

test('climbs and hangs in a plan open their loggers, filled in', async ({ app, api }) => {
  const { session, item } = coach(api.sheet);
  session('p1', { session_type: 'climb_indoor', title: 'Laps and hangs' });
  item('p1-1', 'p1', { item_type: 'climb', grade_target: '5.10a', laps: 4, text: 'Easy laps' });
  item('p1-2', 'p1', { order: 2, item_type: 'hang', sets: 3, reps: 6, duration_s: 7, rest_s: 3, edge_mm: 20, grip: 'half_crimp' });
  await connect(app);
  await app.getByRole('button', { name: 'Log this' }).click();
  // A gym session for today opens in the gym screen, with the coach's climbs on top.
  await app.getByRole('button', { name: '5.10a, 4 laps. Easy laps Tap to add' }).click();
  await expect(app.getByRole('heading', { name: 'From the plan' })).toBeHidden();
  await app.getByRole('button', { name: 'Send', exact: true }).click();
  for (let i = 0; i < 3; i++) await app.getByRole('button', { name: '+1 lap', exact: true }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await app.getByRole('button', { name: 'Save and finish' }).click();
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('partial'); // the hangs are still to do
  await app.getByRole('button', { name: 'Open session' }).click();
  await app.getByRole('button', { name: 'Log block 1 of 1' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => status(api.sheet, 'p1').status).toBe('done');
  expect(api.sheet.rows('ClimbEntries')).toMatchObject([{ grade: '5.10a', grade_index: 10, laps: 4, result: 'send' }]);
  expect(api.sheet.rows('HangSets')).toMatchObject([{ protocol: 'repeaters', hang_s: 7, reps: 6, sets: 3, edge_mm: 20, grip: 'half_crimp' }]);
});

test('a planned session he forgot to log goes on its own day, and is done, not moved', async ({ app, api }) => {
  const yesterday = addDays(day, -1);
  coach(api.sheet).session('p1', { date: yesterday, week_start: mondayOf(yesterday), session_type: 'run', title: 'Easy run' });
  await connect(app);
  await app.getByRole('button', { name: 'Week' }).click();
  if (yesterday < week) await app.getByRole('button', { name: 'Earlier week' }).click();
  await app.getByRole('button', { name: /^Easy run/ }).click();
  await app.getByRole('button', { name: 'Log this' }).click();
  await expect(app.getByLabel('Date')).toHaveValue(yesterday);
  await expect(app.getByText('the day it was planned')).toBeVisible();
  await app.getByLabel('Duration (min)').fill('45');
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => status(api.sheet, 'p1')).toMatchObject({ status: 'done', status_note: null });
  expect(api.sheet.rows('Sessions')).toMatchObject([{ date: yesterday, session_type: 'run', duration_min: 45, plan_session_id: 'p1' }]);
});

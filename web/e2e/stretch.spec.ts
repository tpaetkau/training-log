import type { Page } from '@playwright/test';
import { mondayOf } from '../../shared/dates';
import type { FakeSheet } from '../../tests/fake-sheet';
import { connect, expect, pass, phoneToday, startSession, test, type Line } from './fixtures';

const day = phoneToday();
const STAMP = '2026-12-01T08:00:00.000-07:00';
const live = (rows: Array<Record<string, any>>) => rows.filter((r) => !r.deleted);
const tap = (app: Page, name: string | RegExp) => app.getByRole('button', { name, exact: typeof name === 'string' }).click();
const digits = (app: Page) => app.getByRole('timer');
/** The first group of numbers a row holds, in the order he did them. */
const stretched = (sheet: FakeSheet) =>
  live(sheet.rows('StrengthSets')).sort((a, b) => a.exercise_order - b.exercise_order || a.set_no - b.set_no).map((s) => [s.exercise_id, s.duration_s ?? `${s.reps} reps`, s.side]);
/** Saves wait for a pause in typing, and the test's clock stands still. */
const saved = (app: Page, line: Line, what: () => unknown) => expect.poll(async () => { await pass(app, line, 1000); return what(); });

function plan(sheet: FakeSheet, session_type: string, title: string, items: Array<Record<string, unknown>>) {
  sheet.put('PlanSessions', { id: 'p1', week_start: mondayOf(day), date: day, order: 1, session_type, title, status: 'planned', created_at: STAMP, updated_at: STAMP, deleted: false });
  items.forEach((i, n) => sheet.put('PlanItems', { id: `p1-${n + 1}`, plan_session_id: 'p1', order: n + 1, item_type: 'exercise', created_at: STAMP, updated_at: STAMP, deleted: false, ...i }));
}
const swings = { exercise_id: 'ex-leg-swings', part: 'warmup', sets: 1, duration_s: 20 };
const couch = { exercise_id: 'ex-couch-stretch', part: 'cooldown', sets: 1, duration_s: 45, text: 'Easy on the knee' };

test('pick stretches one by one, and the timer leads through them to a saved session', async ({ app, api, line }) => {
  await app.clock.install();
  await connect(app);
  await tap(app, 'Stretch');
  await expect(app.getByRole('button', { name: 'Pick a stretch' })).toBeDisabled();
  await app.getByLabel('Muscle group').selectOption('Glutes');
  await tap(app, 'Held');
  await expect(app.locator('.stretch-row')).toHaveCount(2);
  await tap(app, 'Show Pigeon stretch');
  await expect(app.getByRole('dialog', { name: 'Pigeon stretch' }).getByRole('link', { name: 'Watch video' })).toHaveAttribute('href', /youtube\.com\/watch/);
  await tap(app, 'Close');
  await tap(app, /^Pigeon stretch/);
  await app.getByLabel('Muscle group').selectOption('All');
  await tap(app, 'All');
  await tap(app, /^Cat-cow/);
  await tap(app, /^Cobra stretch/);
  await tap(app, /^Next: 3 stretches/);

  await tap(app, '20');
  await tap(app, /^Pigeon stretch/);
  await expect(app.locator('.demo')).toHaveCount(1);
  await expect(app.getByText('Hips level.')).toBeVisible();
  await tap(app, 'Start');
  await expect(app.getByText('Stretch 1 of 3')).toBeVisible();
  await expect(app.getByText('Left side')).toBeVisible();
  await expect(digits(app)).toHaveText('10');
  await pass(app, line, 10_100);
  await expect(app.locator('.stretch-run.work')).toBeVisible();
  await expect(app.locator('.stretch-picture img').first()).toBeVisible();
  expect((await digits(app).boundingBox())!.height).toBeGreaterThan(80);
  await pass(app, line, 20_000);
  await expect(app.getByText('Right side')).toBeVisible();
  await pass(app, line, 30_000);

  // Counted in reps: the clock waits for him.
  await expect(app.getByText('Cat-cow', { exact: true })).toBeVisible();
  await tap(app, 'Start now');
  await pass(app, line, 60_000);
  await expect(digits(app)).toHaveText('10');
  await tap(app, 'Done');
  await pass(app, line, 30_100);

  await expect(app.getByRole('heading', { name: 'Mobility' })).toBeVisible();
  await expect(app.getByRole('heading', { name: 'Stretches' })).toBeVisible();
  await expect(app.getByLabel('Duration (min)')).toHaveValue('3');
  await tap(app, 'Finish');
  await saved(app, line, () => stretched(api.sheet)).toEqual([['ex-pigeon', 20, 'both'], ['ex-cat-cow', '10 reps', null], ['ex-cobra', 20, null]]);
  expect(live(api.sheet.rows('Sessions'))).toMatchObject([{ session_type: 'mobility', title: 'Stretching', duration_min: 3, date: day }]);
  expect(live(api.sheet.rows('Sessions'))[0]!.start_time).toMatch(/^\d\d:\d\d$/);

  // Next time it starts from what he used last.
  await tap(app, 'Stretch');
  await tap(app, /^Cobra stretch/);
  await tap(app, /^Next: 1 stretch,/);
  await expect(app.getByRole('group', { name: 'Seconds for each' }).getByRole('button', { name: '20' })).toHaveAttribute('aria-pressed', 'true');
});

test('ending before the first stretch leaves no session behind', async ({ app, api }) => {
  await connect(app);
  await tap(app, 'Stretch');
  await tap(app, /^Cobra stretch/);
  await tap(app, /^Next/);
  await tap(app, 'Start');
  await tap(app, 'End');
  await expect(app.getByRole('button', { name: 'Log a session' })).toBeVisible();
  await expect(app.getByText('Nothing logged yet.')).toBeVisible();
  expect(api.sheet.rows('Sessions')).toEqual([]);
});

test('a planned run: warm-up before, the run, and the cool-down, all in one session', async ({ app, api, line }) => {
  plan(api.sheet, 'run', 'Easy run', [swings, couch]);
  await app.clock.install();
  await connect(app);
  const card = app.locator('.plan');
  await expect(card).toContainText('Warm-upLeg swings, front to back 1 x 20 s each side');
  await tap(app, /^Warm-up stretches/);
  await expect(app.getByRole('heading', { name: 'Warm-up stretches: Easy run' })).toBeVisible();
  await tap(app, 'Start');
  await pass(app, line, 60_500);
  await expect(app.getByText('1 stretch logged with Easy run.')).toBeVisible();
  await expect(card.getByRole('button', { name: /^Warm-up/ })).toHaveCount(0);

  // The run itself goes into the session the warm-up started, and is done without the cool-down.
  await tap(app, 'Continue');
  await expect(app.getByRole('heading', { name: 'Run', exact: true })).toBeVisible();
  await app.getByLabel('Duration (min)').fill('40');
  await expect(app.getByRole('group', { name: 'Did you do what was planned?' }).getByRole('button', { name: 'All of it' })).toHaveAttribute('aria-pressed', 'true');
  await tap(app, 'Finish');
  await saved(app, line, () => api.sheet.row('PlanSessions', 'p1').status).toBe('done');

  await tap(app, /^Cool-down stretches/);
  await tap(app, /^Couch stretch/);
  await expect(app.getByText('Easy on the knee')).toBeVisible();
  await tap(app, 'Start');
  await pass(app, line, 110_500);
  await saved(app, line, () => stretched(api.sheet)).toEqual([['ex-leg-swings', 20, 'both'], ['ex-couch-stretch', 45, 'both']]);
  const sessions = live(api.sheet.rows('Sessions'));
  expect(sessions).toMatchObject([{ session_type: 'run', duration_min: 40, plan_session_id: 'p1' }]);
  expect(api.sheet.row('PlanSessions', 'p1')).toMatchObject({ status: 'done', session_id: sessions[0]!.id });
});

test('warming up first still opens the live gym screen, which offers the cool-down', async ({ app, api, line }) => {
  plan(api.sheet, 'climb_indoor', 'Lead laps', [swings, { item_type: 'climb', exercise_id: null, grade_target: '5.10a', laps: 1 }, couch]);
  await app.clock.install();
  await connect(app);
  await tap(app, /^Warm-up stretches/);
  await tap(app, 'Start');
  await pass(app, line, 60_500);
  await tap(app, 'Continue');
  await expect(app).toHaveURL(/#\/gym\//);
  await tap(app, /^5\.10a, 1 lap/);
  await expect(app.getByText('The plan also has other work')).toHaveCount(0);
  await tap(app, /^Cool-down stretches/);
  await tap(app, 'Start');
  await pass(app, line, 110_500);
  await expect(app.getByText('1 stretch logged.')).toBeVisible();
  await expect(app.getByRole('heading', { name: 'Lead laps' })).toBeVisible(); // still at the gym
  await tap(app, 'Finish');
  await tap(app, 'Save and finish');
  await saved(app, line, () => [stretched(api.sheet).length, live(api.sheet.rows('ClimbEntries')).length, live(api.sheet.rows('Sessions')).length, api.sheet.row('PlanSessions', 'p1').status]).toEqual([2, 1, 1, 'done']);
});

test('warming up first still opens the hangboard timer, in the same session', async ({ app, api, line }) => {
  plan(api.sheet, 'hangboard', 'Max hangs', [{ exercise_id: 'ex-wrist-flexor-stretch', part: 'warmup', duration_s: 15 }, { item_type: 'hang', exercise_id: null, hold_no: 19, sets: 1, reps: 1, duration_s: 2 }]);
  await app.clock.install();
  await connect(app);
  await tap(app, /^Warm-up stretches/);
  await tap(app, 'Start');
  await pass(app, line, 50_500);
  await tap(app, 'Continue');
  await expect(app).toHaveURL(/#\/hang-plan\//);
  await tap(app, 'Start');
  await pass(app, line, 12_500);
  await tap(app, 'Save and finish');
  await saved(app, line, () => [live(api.sheet.rows('Sessions')).length, live(api.sheet.rows('HangSets')).length, stretched(api.sheet).length, api.sheet.row('PlanSessions', 'p1').status]).toEqual([1, 1, 1, 'done']);
});

test('a planned stretching session runs on the timer, or by hand', async ({ app, api, line }) => {
  plan(api.sheet, 'mobility', 'Hips', [{ exercise_id: 'ex-lizard-stretch', sets: 1, duration_s: 20 }, { exercise_id: 'ex-pigeon', sets: 1, duration_s: 20 }]);
  await app.clock.install();
  await connect(app);
  await tap(app, 'Log this');
  await expect(app.getByRole('heading', { name: 'Hips' })).toBeVisible();
  await tap(app, 'Start');
  await pass(app, line, 60_200);
  await tap(app, 'Skip this one');
  await expect(app.getByText('Not logged in full: Pigeon stretch')).toBeVisible();
  // The rest by hand: each stretch has its card, its picture and its own timer.
  await expect(app.getByRole('button', { name: 'Start 20 s timer' })).toBeVisible();
  await tap(app, 'Log set 1 of 1');
  await expect(app.getByText('Not logged in full')).toHaveCount(0);
  await expect(app.getByRole('timer')).toHaveCount(0); // no two-minute rest after a stretch
  await tap(app, 'Finish');
  await saved(app, line, () => [stretched(api.sheet), api.sheet.row('PlanSessions', 'p1').status]).toEqual([[['ex-lizard-stretch', 20, 'both'], ['ex-pigeon', 20, 'both']], 'done']);
});

test('add stretches to a session in progress, keep its sets, and save the routine', async ({ app, api, line }) => {
  await app.clock.install();
  await connect(app);
  await startSession(app, 'Strength');
  await tap(app, 'Add exercise');
  await app.getByLabel('Search').fill('back squat');
  await app.getByRole('dialog').getByRole('button', { name: /^Back squat/ }).click();
  await app.getByLabel('Reps', { exact: true }).fill('5');
  await tap(app, 'Log set 1');
  await tap(app, 'Add stretches');
  await tap(app, /^Standing quad stretch/);
  await tap(app, /^Butterfly stretch/);
  await tap(app, /^Next: 2/);
  await tap(app, 'Save as a routine');
  await app.getByLabel('Name of the routine').fill('After squats');
  await tap(app, 'Save routine');
  await tap(app, 'Start');
  await pass(app, line, 50_000);
  // Out of sight the clock waits, because no beep could reach him.
  await app.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await pass(app, line, 100_000);
  await app.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(app.getByText('Paused')).toBeVisible();
  await tap(app, 'Go on');
  await pass(app, line, 31_000);
  await tap(app, 'End');
  await expect(app.getByRole('heading', { name: 'Strength' })).toBeVisible();
  await tap(app, 'Finish');
  await saved(app, line, () => stretched(api.sheet)).toEqual([['ex-back-squat', '5 reps', null], ['ex-quad-stretch', 30, 'both']]);
  await tap(app, 'Stretch');
  await tap(app, /^After squats/);
  await expect(app.getByRole('button', { name: /^Butterfly stretch/ })).toBeVisible();
  expect(live(api.sheet.rows('TemplateItems')).map((t) => [t.exercise_id, t.sets, t.duration_s])).toEqual([['ex-quad-stretch', 1, 30], ['ex-butterfly-stretch', 1, 30]]);
});

test('his own stretch: marked in the library, it can be picked', async ({ app }) => {
  await connect(app);
  await tap(app, 'Library');
  await app.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Exercises' }).click();
  await app.getByLabel('Search').fill('hamstrings');
  await expect(app.getByRole('button', { name: /^Inchworm/ })).toBeVisible();
  await app.getByLabel('Search').fill('Rope hamstring');
  await tap(app, 'New exercise');
  await app.getByRole('group', { name: 'A set counts' }).getByRole('button', { name: 'Time' }).click();
  await tap(app, 'Add exercise');
  await app.getByRole('group', { name: 'Is it a stretch?' }).getByRole('button', { name: 'Held' }).click();
  await app.getByLabel('Muscle group').selectOption('Hamstrings');
  await app.goto('/#/stretch');
  await app.getByLabel('Muscle group').selectOption('Hamstrings');
  await expect(app.getByRole('button', { name: /^Rope hamstring/ })).toBeVisible();
});

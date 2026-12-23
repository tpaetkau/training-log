import type { Page } from '@playwright/test';
import { mondayOf } from '../../shared/dates';
import { connect, expect, phoneToday, test } from './fixtures';

const live = (rows: Array<Record<string, any>>) => rows.filter((r) => !r.deleted);
const digits = (app: Page) => app.getByRole('timer');
const tap = (app: Page, name: string | RegExp) => app.getByRole('button', { name, exact: typeof name === 'string' }).click();

/** What iOS does when the phone is locked, or another app comes to the front. */
const setHidden = (app: Page, hidden: boolean) =>
  app.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

/** Max hangs, cut down to 2 s hangs and short rests. */
async function shortWorkout(app: Page, sets: number) {
  await tap(app, 'Hangboard');
  await tap(app, /^Max hangs/);
  await tap(app, /^3 x 10 s/);
  await app.getByLabel('Hang (s)', { exact: true }).fill('2');
  await app.getByLabel('Hangs per set', { exact: true }).fill('2');
  await app.getByLabel('Rest (s)', { exact: true }).fill('3');
  await app.getByLabel('Sets', { exact: true }).fill(String(sets));
  await app.getByLabel('Between sets (s)', { exact: true }).fill('20');
  await tap(app, 'Start');
}

test('a hang workout from start to saved session, without touching the phone', async ({ app, api }) => {
  await app.clock.install();
  await connect(app);
  await shortWorkout(app, 2);
  await expect(app.getByText('Set 1 of 2 · Hang 1 of 2')).toBeVisible();
  await expect(app.getByText('Get ready')).toBeVisible();
  await expect(digits(app)).toHaveText('10');
  await app.clock.runFor(10_100);
  await expect(app.locator('.hang-run.work')).toBeVisible();
  expect((await digits(app).boundingBox())!.height).toBeGreaterThan(150);
  await app.clock.runFor(2_000);
  await expect(app.locator('.hang-run.rest')).toBeVisible();
  await app.clock.runFor(5_000); // the first set is over, and on its way to the Sheet
  await expect.poll(() => api.sheet.rows('HangSets').length).toBe(1);
  expect((await digits(app).boundingBox())!.height).toBeGreaterThan(110); // room for the load and the board
  await app.clock.runFor(27_100);
  await expect(app.getByRole('list')).toHaveText(/2 hangs of 2 s.*2 hangs of 2 s/s);
  await app.getByRole('group', { name: 'Effort (RPE)' }).getByRole('button', { name: '8' }).click();
  await app.getByRole('group', { name: 'Finger pain?' }).getByRole('button', { name: 'Yes' }).click();
  await expect(app.getByText('Skip hanging until it settles, and tell your coach.')).toBeVisible();
  await app.getByLabel('Where').fill('left ring finger');
  await tap(app, 'Save and finish');
  await app.clock.runFor(3000);
  await expect.poll(() => api.sheet.rows('Sessions')[0]?.pain_area).toBe('left ring finger');
  expect(api.sheet.rows('Sessions')).toMatchObject([{ session_type: 'hangboard', title: 'Max hangs', duration_min: 1, rpe: 8, start_time: expect.stringMatching(/^\d\d:\d\d$/) }]);
  expect(live(api.sheet.rows('HangSets'))).toMatchObject([1, 2].map((order) => ({ order, protocol: 'max_hang', hold_no: 19, edge_mm: 23, fingers: 'four', grip: 'half_crimp', hang_s: 2, rest_s: 3, reps: 2, sets: 1, fail_s: null, feet_on: false })));
});

test('came off, corrected, a new load, a skipped set', async ({ app, api }) => {
  await app.clock.install();
  await connect(app);
  await tap(app, 'Hangboard');
  await tap(app, /^Interval hangs 10\/5/);
  await tap(app, 'Start');
  await app.clock.runFor(10_100 + 3 * 15_000 + 6_000); // six seconds into the fourth hang
  await tap(app, 'Came off');
  await expect(app.getByText('Last hang: 6 of 10 s')).toBeVisible();
  await tap(app, 'Last hang: a second less');
  await expect(app.getByText('Last hang: 5 of 10 s')).toBeVisible();
  await tap(app, 'Last hang: a second more');
  await tap(app, 'Last hang: a second less');
  await tap(app, 'More: Load for the next set (lb)');
  await tap(app, 'Skip the next set');
  await expect(app.getByText('Set 3 of 3 · Hang 1 of 4')).toBeVisible();
  await expect(app.locator('.hang-run .board')).toBeInViewport({ ratio: 1 });
  expect((await app.locator('.hang-run .board').boundingBox())!.height).toBeGreaterThan(80);
  await app.clock.runFor(60_000 + 55_100);
  await tap(app, 'Last hang: a second less'); // no rest follows the last hang, so the end screen offers it
  await tap(app, 'Save and finish');
  await app.clock.runFor(3000);
  await expect.poll(() => live(api.sheet.rows('HangSets')).length).toBe(2);
  expect(live(api.sheet.rows('HangSets'))).toMatchObject([
    { order: 1, reps: 3, fail_s: 5, added_load_kg: null, set_rest_s: 60 },
    { order: 2, reps: 3, fail_s: 9, added_load_kg: 2.27, set_rest_s: null },
  ]);
});

test('locking the phone mid-hang stops there and asks; tapping pauses', async ({ app }) => {
  await app.clock.install();
  await connect(app);
  await tap(app, 'Hangboard');
  await tap(app, /^Max hangs/);
  await tap(app, 'Start');
  await tap(app, 'Pause');
  await app.clock.runFor(20_000);
  await expect(app.getByText('Paused')).toBeVisible();
  await expect(digits(app)).toHaveText('10');
  await tap(app, 'Go on');
  await app.clock.runFor(14_100);
  await setHidden(app, true);
  await app.clock.runFor(60_000);
  await setHidden(app, false);
  await expect(app.getByRole('alertdialog', { name: 'Did you finish that hang?' })).toBeVisible();
  await tap(app, 'No, I came off');
  await expect(app.getByText('Last hang: 4 of 10 s')).toBeVisible();
  // Gone for the whole rest: it gets ready again first.
  await setHidden(app, true);
  await app.clock.runFor(400_000);
  await setHidden(app, false);
  await expect(app.getByText('Get ready')).toBeVisible();
  await expect(app.getByText('Set 2 of 3')).toBeVisible();
});

test('the coach decides the order, and a hold asks first', async ({ app, api }) => {
  const head = api.sheet.tabs.get('HangWorkouts')![0] as string[];
  const put = (id: string, change: Record<string, string>) => {
    const row = api.sheet.tabs.get('HangWorkouts')!.find((r) => r[0] === id)!;
    for (const [k, v] of Object.entries(change)) row[head.indexOf(k)] = v;
  };
  put('hw-low-load-feet-on', { coach_status: 'preferred' });
  put('hw-max-hangs', { coach_status: 'hold', coach_note: 'After the trip.' });
  await connect(app);
  await tap(app, 'Hangboard');
  await expect(app.locator('.picks strong')).toHaveText(['Low-load hangs, feet on', 'Endurance hangs, three holds', 'Interval hangs 10/5', 'Repeaters 7/3', 'Max hangs']);
  await expect(app.getByRole('button', { name: /^Low-load/ })).toContainText('10 min · hold 19 · not done yet');
  await tap(app, /^Max hangs/);
  await expect(app.getByText('Your coach has this on hold. After the trip.')).toBeVisible();
  await tap(app, 'Start');
  await expect(digits(app)).toBeHidden();
  await tap(app, 'Start anyway');
  await expect(digits(app)).toBeVisible();
});

test('a planned workout opens in the timer, and a skipped set makes it partly done', async ({ app, api }) => {
  const day = phoneToday();
  const stamp = { created_at: '2026-12-01T08:00:00.000-07:00', updated_at: '2026-12-01T08:00:00.000-07:00', deleted: false };
  api.sheet.put('PlanSessions', { ...stamp, id: 'p1', week_start: mondayOf(day), date: day, order: 1, session_type: 'hangboard', title: 'Finger day', status: 'planned' });
  api.sheet.put('PlanItems', { ...stamp, id: 'p1-1', plan_session_id: 'p1', order: 1, item_type: 'hang', sets: 2, reps: 1, duration_s: 5, edge_mm: 20, grip: 'open_hand' });
  await app.clock.install();
  await connect(app);
  await tap(app, 'Log this');
  await expect(app.getByText('Hold 19 (23 mm edge), the closest to 20 mm; 3 minutes between sets')).toBeVisible();
  await tap(app, 'Start');
  await app.clock.runFor(16_000);
  await tap(app, 'End workout');
  await tap(app, 'Save and finish');
  await app.clock.runFor(4000);
  await expect.poll(() => api.sheet.row('PlanSessions', 'p1').status).toBe('partial');
  expect(live(api.sheet.rows('HangSets'))).toMatchObject([{ hold_no: 19, edge_mm: 23, hang_s: 5, reps: 1, grip: 'open_hand' }]);
});

test('a planned saved workout, held to the end, is done', async ({ app, api }) => {
  const day = phoneToday();
  const stamp = { created_at: '2026-12-01T08:00:00.000-07:00', updated_at: '2026-12-01T08:00:00.000-07:00', deleted: false };
  api.sheet.put('PlanSessions', { ...stamp, id: 'p1', week_start: mondayOf(day), date: day, order: 1, session_type: 'hangboard', title: 'Finger day', status: 'planned' });
  api.sheet.put('PlanItems', { ...stamp, id: 'p1-1', plan_session_id: 'p1', order: 1, item_type: 'hang', hang_workout_id: 'hw-intervals-10-5' });
  await app.clock.install();
  await connect(app);
  await expect(app.getByText('Interval hangs 10/5')).toBeVisible();
  await tap(app, 'Hangboard');
  await tap(app, 'Today’s plan: Finger day');
  await tap(app, 'Start');
  await app.clock.runFor(10_000 + 3 * 55_000 + 2 * 60_000 + 200);
  await tap(app, 'Save and finish');
  await app.clock.runFor(4000);
  await expect.poll(() => api.sheet.row('PlanSessions', 'p1').status).toBe('done');
  expect(live(api.sheet.rows('HangSets'))).toHaveLength(3);
});

test('his own workout: copy, change, archive', async ({ app, api }) => {
  await connect(app);
  await tap(app, 'Hangboard');
  await tap(app, /^Repeaters 7\/3/);
  await tap(app, 'Edit this workout');
  await tap(app, 'Make a copy');
  await app.getByLabel('Name', { exact: true }).fill('Easy repeaters');
  await tap(app, /^3 x 6 hangs/);
  await app.getByLabel('Hold', { exact: true }).selectOption('17: 35 mm edge');
  await tap(app, 'Add hangs');
  await tap(app, 'Done');
  await expect(app.getByRole('button', { name: /^Easy repeaters/ })).toContainText('hold 17');
  await expect.poll(() => api.sheet.rows('HangWorkouts').find((w) => w.name === 'Easy repeaters')).toMatchObject({ source: 'tyler', protocol: 'repeaters', coach_status: 'ok' });
  const id = api.sheet.rows('HangWorkouts').find((w) => w.name === 'Easy repeaters')!.id;
  await expect.poll(() => live(api.sheet.rows('HangWorkoutItems')).filter((i) => i.workout_id === id).map((i) => [i.order, i.hold_no])).toEqual([[1, 17], [2, 17]]);
  expect(live(api.sheet.rows('HangWorkoutItems')).filter((i) => i.workout_id === 'hw-repeaters-7-3')).toMatchObject([{ hold_no: 19 }]); // the original is untouched
});

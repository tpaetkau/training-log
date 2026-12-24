import type { Page } from '@playwright/test';
import { connect, expect, startSession, test } from './fixtures';

const open = async (app: Page, what: 'Workouts' | 'Exercises' | 'Places') => {
  await app.getByRole('button', { name: 'Library' }).click();
  await app.getByRole('group', { name: 'Show' }).getByRole('button', { name: what }).click();
};

test('exercises: edit, archive out of the picker, tidy up, and undo', async ({ app, api }) => {
  await connect(app);
  await open(app, 'Exercises');
  await app.getByLabel('Search').fill('back squat');
  await app.getByRole('button', { name: /^Back squat/ }).click();
  await app.getByLabel('Name', { exact: true }).fill('');
  await expect(app.getByText('It needs a name.')).toBeVisible();
  await app.getByLabel('Name', { exact: true }).fill('pull-up');
  await expect(app.getByText('That name exists already.')).toBeVisible();
  await app.getByLabel('Name', { exact: true }).fill('High-bar squat');
  await app.getByLabel('Category').fill('');
  await app.getByLabel('Category').pressSequentially('main lifts');
  await expect(app.getByLabel('Category')).toHaveValue('main lifts');
  await app.getByRole('button', { name: 'Archive' }).click();
  await app.getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => api.sheet.row('Exercises', 'ex-back-squat')).toMatchObject({ name: 'High-bar squat', category: 'main_lifts', archived: true, source: 'seed' });

  await app.getByLabel('Search').fill('');
  await app.getByRole('button', { name: 'Tidy up' }).click();
  await app.getByRole('button', { name: 'Archive Ab wheel rollout' }).click();
  await expect.poll(() => api.sheet.row('Exercises', 'ex-ab-wheel').archived).toBe(true);
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => api.sheet.row('Exercises', 'ex-ab-wheel').archived).toBe(false);
  await app.getByRole('button', { name: 'Show 1 archived' }).click();
  await expect(app.getByRole('button', { name: /^High-bar squat Archived/ })).toBeVisible();

  await app.getByRole('button', { name: 'Today' }).click();
  await startSession(app, 'Strength');
  await app.getByRole('button', { name: 'Add exercise' }).click();
  await app.getByLabel('Search').fill('squat');
  await expect(app.getByRole('dialog').getByRole('button', { name: /^Front squat/ })).toBeVisible();
  await expect(app.getByRole('dialog').getByRole('button', { name: /^High-bar squat/ })).toBeHidden();
});

test('delete with undo, but never something the Sheet still uses', async ({ app, api }) => {
  await connect(app);
  await open(app, 'Exercises');
  await app.getByLabel('Search').fill('rice');
  await app.getByRole('button', { name: /^Rice bucket/ }).click();
  await app.getByRole('button', { name: 'Delete' }).click();
  await expect(app.getByText('Rice bucket deleted.')).toBeVisible();
  await expect.poll(() => api.sheet.row('Exercises', 'ex-rice-bucket').deleted).toBe(true);
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect.poll(() => api.sheet.row('Exercises', 'ex-rice-bucket').deleted).toBe(false);
  await expect(app.getByRole('button', { name: /^Rice bucket/ })).toBeVisible();

  // Used long ago, so the phone doesn't know. The server does.
  api.ok('save', { tab: 'Sessions', row: { id: 'old', date: '2023-01-01', session_type: 'strength', updated_at: null }, children: { StrengthSets: [{ id: 'o', exercise_id: 'ex-rice-bucket', exercise_order: 1, set_no: 1, duration_s: 60 }] } });
  await app.getByRole('button', { name: /^Rice bucket/ }).click();
  await app.getByRole('button', { name: 'Delete' }).click();
  await expect(app.getByText(/Not deleted. Rice bucket is used by 1 logged set. Archive it instead/)).toBeVisible();
  await expect(app.getByRole('button', { name: /^Rice bucket/ })).toBeVisible();
});

test('places: add a stairwell, then correct it', async ({ app, api }) => {
  await connect(app);
  await open(app, 'Places');
  await app.getByRole('button', { name: 'New place' }).click();
  await app.getByLabel('Name of the place').fill('City Hall');
  await app.getByLabel('Kind of place').selectOption('Stairwell');
  await app.getByLabel('Floors', { exact: true }).fill('12');
  await app.getByRole('button', { name: 'Add place' }).click();
  await app.getByRole('button', { name: /^City Hall/ }).click();
  await app.getByLabel('Floor height (m)').fill('3.4');
  await app.getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => api.sheet.rows('Locations')[0]).toMatchObject({ name: 'City Hall', type: 'stairwell', floors: 12, floor_height_m: 3.4 });
  expect(api.sheet.rows('Locations')).toHaveLength(1);
});

test('workouts: build one, start it, leave halfway, come back, finish', async ({ app, api }) => {
  await connect(app);
  await open(app, 'Workouts');
  await app.getByRole('button', { name: 'New workout' }).click();
  await app.getByLabel('Name', { exact: true }).fill('Pull day');
  for (const [query, name] of [['deadlift', /^Deadlift/], ['plank', /^Plank/]] as const) {
    await app.getByRole('button', { name: 'Add exercise' }).click();
    await app.getByLabel('Search').fill(query);
    await app.getByRole('dialog').getByRole('button', { name }).click();
  }
  await app.getByRole('button', { name: 'Move up' }).click(); // plank first
  await app.getByLabel('Seconds', { exact: true }).fill('45');
  await app.getByLabel('Sets', { exact: true }).fill('1');
  await app.getByRole('button', { name: /^Deadlift/ }).click();
  await app.getByLabel('Reps', { exact: true }).fill('5');
  await app.getByLabel('Load (lb)', { exact: true }).fill('225');
  await app.getByLabel('Rest (s)', { exact: true }).fill('240');
  await app.getByRole('button', { name: 'Start this workout' }).click();

  // The first exercise is open with its numbers in. Leave before the second.
  await app.getByRole('button', { name: 'Log set 1 of 1' }).click();
  await expect(app.getByRole('button', { name: /^Deadlift Workout: 3 x 5 @ 225 lb, rest 4 min/ })).toBeVisible();
  await app.getByRole('button', { name: 'Back', exact: true }).click();
  await app.getByRole('button', { name: 'Today' }).click();
  await app.getByRole('button', { name: /Pull day/ }).click();
  await app.getByRole('button', { name: 'Log set 1 of 3' }).click();
  await expect(app.getByRole('timer')).toHaveText(/Rest (4:00|3:5\d)/);
  await app.getByRole('button', { name: 'Finish' }).click();

  await expect.poll(() => api.sheet.rows('StrengthSets')).toMatchObject([
    { exercise_id: 'ex-plank', exercise_order: 1, duration_s: 45 },
    { exercise_id: 'ex-deadlift', exercise_order: 2, reps: 5, load_kg: 102.06 },
  ]);
  expect(api.sheet.rows('Templates')).toMatchObject([{ name: 'Pull day', session_type: 'strength', archived: false }]);
  expect(api.sheet.rows('TemplateItems').map((l) => [l.exercise_id, l.order, l.sets]).sort()).toEqual([['ex-deadlift', 2, 3], ['ex-plank', 1, 1]]);
  expect(api.sheet.rows('Sessions')).toMatchObject([{ title: 'Pull day', session_type: 'strength' }]);
});

test('a session becomes a workout, ready under Log a session', async ({ app, api }) => {
  await connect(app);
  await startSession(app, 'Strength');
  await app.getByRole('button', { name: 'Add exercise' }).click();
  await app.getByLabel('Search').fill('Sled');
  await app.getByRole('button', { name: 'Add “Sled”' }).click(); // brand new, so three rows depend on each other
  await app.getByRole('button', { name: 'Add exercise', exact: true }).last().click();
  await app.getByLabel('Reps', { exact: true }).fill('8');
  await app.getByRole('button', { name: 'Log set 1' }).click();
  await app.getByRole('button', { name: 'Log set 2' }).click();
  await app.getByRole('button', { name: 'Save as a workout' }).click();
  await app.getByLabel('Name of the workout').fill('Sled day');
  await app.getByRole('button', { name: 'Save workout' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => api.sheet.rows('TemplateItems')).toMatchObject([{ sets: 2, reps: 8 }]);
  await app.getByRole('button', { name: /^Log a session/ }).click();
  await app.getByRole('button', { name: 'Sled day Sled' }).click();
  await expect(app.getByRole('button', { name: 'Log set 1 of 2' })).toBeVisible();
});

import { connect, expect, startSession, test } from './fixtures';

const live = (rows: Array<Record<string, any>>) => rows.filter((r) => !r.deleted);

test('strength: last time, one tap per repeat, lb in and kg out, undo, reorder', async ({ app, api }) => {
  api.ok('save', {
    tab: 'Sessions',
    row: { id: 'old', date: '2026-12-10', session_type: 'strength', updated_at: null },
    children: { StrengthSets: [1, 2, 3].map((n) => ({ id: `o${n}`, exercise_id: 'ex-back-squat', exercise_order: 1, set_no: n, set_type: 'work', reps: 5, load_kg: 83.91, rir: n === 3 ? 2 : null })) },
  });
  await connect(app);
  await startSession(app, 'Strength');
  await app.getByRole('button', { name: 'Add exercise' }).click();
  await app.getByRole('dialog').getByRole('button', { name: /^Back squat/ }).first().click();
  await expect(app.getByText('Last: 3 x 5 @ 185 lb, RIR 2')).toBeVisible();

  // Filled in from last time, so the first set is one tap. So is each repeat (the spec allows two).
  await app.getByRole('button', { name: 'Log set 1' }).click();
  await app.getByRole('button', { name: 'Log set 2' }).click();
  await expect(app.getByRole('timer')).toHaveText(/Rest [12]:\d\d/);
  await app.getByRole('button', { name: 'More: Load (lb)' }).click();
  await app.getByLabel('Reps', { exact: true }).fill('3');
  await app.getByLabel('RIR', { exact: true }).selectOption('1');
  await app.getByRole('button', { name: 'Log set 3' }).click();
  await expect(app.getByRole('button', { name: 'Edit set 3: 3 @ 190 lb, RIR 1' })).toBeVisible();

  await app.getByRole('button', { name: /^Edit set 2/ }).click();
  await app.getByRole('button', { name: 'Delete set' }).click();
  await expect(app.getByRole('button', { name: /^Edit set 3/ })).toBeHidden();
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect(app.getByRole('button', { name: 'Edit set 3: 3 @ 190 lb, RIR 1' })).toBeVisible();

  await app.getByRole('button', { name: 'Add exercise' }).click();
  await app.getByLabel('Search').fill('pull-up');
  await app.getByRole('dialog').getByRole('button', { name: /^Pull-up/ }).click();
  await app.getByLabel('Reps', { exact: true }).fill('6');
  await app.getByLabel('Added weight (lb)', { exact: true }).fill('20');
  await app.getByRole('button', { name: /Switch between added and assisted/ }).click();
  await expect(app.getByLabel('Assistance (lb)', { exact: true })).toHaveValue('-20');
  await app.getByRole('button', { name: 'Log set 1' }).click();
  await app.getByRole('button', { name: 'Move up' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();

  await expect.poll(() => live(api.sheet.rows('StrengthSets')).filter((r) => r.session_id !== 'old').length).toBe(4);
  const sets = live(api.sheet.rows('StrengthSets')).filter((r) => r.session_id !== 'old').sort((a, b) => a.exercise_order - b.exercise_order || a.set_no - b.set_no);
  expect(sets.map((s) => [s.exercise_id, s.exercise_order, s.set_no, s.reps, s.load_kg, s.rir])).toEqual([
    ['ex-pull-up', 1, 1, 6, -9.07, null],
    ['ex-back-squat', 2, 1, 5, 83.91, null],
    ['ex-back-squat', 2, 2, 5, 83.91, null],
    ['ex-back-squat', 2, 3, 3, 86.18, 1],
  ]);
});

test('strength: a new exercise made in the gym reaches the Sheet before its sets', async ({ app, api, line }) => {
  await connect(app);
  await startSession(app, 'Strength');
  await app.getByRole('button', { name: 'Add exercise' }).click();
  await app.getByLabel('Search').fill('Sled drag');
  await app.getByRole('button', { name: 'Add “Sled drag”' }).click();
  await app.getByRole('group', { name: 'A set counts' }).getByRole('button', { name: 'Distance' }).click();
  await app.getByRole('button', { name: 'Add exercise', exact: true }).last().click();
  await app.getByRole('button', { name: 'Log set 1' }).click();
  await expect(app.getByText('Enter the distance first.')).toBeVisible();
  await app.getByLabel('Metres', { exact: true }).fill('20');
  await app.getByRole('button', { name: 'Log set 1' }).click();
  await app.reload(); // straight away, before the autosave
  await expect(app.getByRole('button', { name: 'Edit set 1: 20 m' })).toBeVisible();
  await expect(app.getByText('Saved', { exact: true })).toBeVisible();
  const added = api.sheet.rows('Exercises').find((e) => e.name === 'Sled drag')!;
  expect(added).toMatchObject({ measure: 'distance', source: 'tyler', archived: false });
  expect(api.sheet.rows('StrengthSets')).toMatchObject([{ exercise_id: added.id, distance_m: 20, reps: null }]);
  expect(line.log.filter((a) => a === 'save').length).toBeGreaterThanOrEqual(2);
});

test('climbing: grades, +1 lap, a new gym with its wall height, and the summary', async ({ app, api }) => {
  await connect(app);
  await startSession(app, 'Climbing, indoor');
  await app.getByLabel('Grade', { exact: true }).selectOption('5.10a');
  await app.getByLabel('Result').selectOption('Flash');
  await app.getByRole('button', { name: 'Log climb 1' }).click();
  for (let i = 0; i < 3; i++) await app.getByRole('button', { name: '+1 lap, climb 1' }).click();
  await app.getByLabel('Style').selectOption('Boulder');
  await expect(app.getByLabel('Grade', { exact: true })).toHaveValue('');
  await app.getByLabel('Grade', { exact: true }).selectOption('V4');
  await app.getByRole('button', { name: 'Harder grade' }).click();
  await app.getByLabel('Result').selectOption('Fell');
  await app.getByRole('button', { name: 'Log climb 2' }).click();

  // The gym comes last, and its height still reaches the climbs already logged.
  await app.getByLabel('Place').selectOption('Add a place…');
  await app.getByLabel('Name of the place').fill('Test Walls');
  await app.getByLabel('Typical route height (m)').fill('14,5');
  await app.getByRole('button', { name: 'Add place' }).click();
  await expect(app.locator('.summary')).toHaveText(/Climbs2Laps5Sends1Hardest5.10aAbout58 m/);
  await app.getByRole('button', { name: 'Finish' }).click();

  await expect.poll(() => api.sheet.rows('ClimbEntries').length).toBe(2);
  expect(api.sheet.rows('ClimbEntries')).toMatchObject([
    { order: 1, discipline: 'top_rope', grade: '5.10a', grade_system: 'yds', grade_index: 10, result: 'flash', attempts: 1, laps: 4, height_m: 14.5 },
    { order: 2, discipline: 'boulder', grade: 'V5', grade_system: 'v', grade_index: 5, result: 'fall', laps: 1, height_m: null },
  ]);
  const place = api.sheet.rows('Locations')[0]!;
  expect(place).toMatchObject({ name: 'Test Walls', type: 'climbing_gym', wall_height_m: 14.5 });
  expect(api.sheet.rows('Sessions')[0]!.location_id).toBe(place.id);
});

test('hangboard: a preset, then the same again', async ({ app, api }) => {
  await connect(app);
  await startSession(app, 'Hangboard');
  await app.getByLabel('Protocol').selectOption('Repeaters');
  await expect(app.getByLabel('Hang (s)', { exact: true })).toHaveValue('7');
  await app.getByLabel('Edge (mm)', { exact: true }).fill('18');
  await app.getByRole('button', { name: 'Log block 1' }).click();
  await app.getByRole('button', { name: 'Log block 2' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => api.sheet.rows('HangSets').length).toBe(2);
  expect(api.sheet.rows('HangSets')[1]).toMatchObject({ order: 2, protocol: 'repeaters', edge_mm: 18, grip: 'half_crimp', hands: 'both', hang_s: 7, rest_s: 3, reps: 6, sets: 3 });
});

test('stairs: floors become vert, one row per repeat', async ({ app, api }) => {
  await connect(app);
  await startSession(app, 'Stairs');
  await app.getByLabel('Floors', { exact: true }).fill('40');
  await expect(app.getByText('120 m: 40 floors of 3 m')).toBeVisible();
  await app.getByLabel('Pack (lb)', { exact: true }).fill('20');
  await app.getByRole('button', { name: 'Log repeat 1' }).click();
  await app.getByRole('button', { name: 'Log repeat 2' }).click();
  await app.getByRole('group', { name: 'Did your watch record it?' }).getByRole('button', { name: 'No' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => api.sheet.rows('EnduranceLegs').length).toBe(2);
  expect(api.sheet.rows('EnduranceLegs')[1]).toMatchObject({ order: 2, mode: 'stairs', floors: 40, vert_m: 120, pack_kg: 9.07 });
  expect(api.sheet.rows('Sessions')[0]).toMatchObject({ no_watch: true, vert_m: 240 });
});

test('run and bike: legs add up, and food shows by itself after 90 minutes', async ({ app, api }) => {
  await connect(app);
  await startSession(app, 'Run and bike');
  await expect(app.getByLabel('Carbs (g)')).toBeHidden();
  await app.getByLabel('Leg time (min)').first().fill('40');
  await app.getByLabel('Leg time (min)').last().fill('65');
  await expect(app.getByText('105 min')).toBeVisible();
  await app.getByLabel('Carbs (g)').fill('90');
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => api.sheet.rows('Sessions').length).toBe(1);
  expect(api.sheet.rows('Sessions')[0]).toMatchObject({ session_type: 'run_bike', duration_min: 105, fuel_carbs_g: 90, distance_km: null });
  expect(api.sheet.rows('EnduranceLegs')).toMatchObject([{ mode: 'run', duration_min: 40 }, { mode: 'bike', duration_min: 65 }]);
});

test('an old session loads its sets, and an edit keeps the ones it did not touch', async ({ app, api, line }) => {
  api.ok('save', {
    tab: 'Sessions',
    row: { id: 'old', date: '2024-05-01', session_type: 'strength', updated_at: null }, // too old to be on the phone
    children: { StrengthSets: [1, 2].map((n) => ({ id: `o${n}`, exercise_id: 'ex-deadlift', exercise_order: 1, set_no: n, set_type: 'work', reps: 5, load_kg: 100 })) },
  });
  await connect(app);
  await app.getByRole('button', { name: 'History' }).click();
  line.mode = 'down';
  await app.getByRole('button', { name: /Strength/ }).click();
  await expect(app.getByText(/The rest of the session can still be edited/)).toBeVisible();
  line.mode = 'ok';
  await app.getByRole('button', { name: 'Try again' }).click();
  await app.getByRole('button', { name: /^Edit set 2/ }).click();
  await app.getByLabel('Reps', { exact: true }).fill('4');
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect.poll(() => api.sheet.row('StrengthSets', 'o2').reps).toBe(4);
  expect(live(api.sheet.rows('StrengthSets'))).toHaveLength(2);
});

test('check-in: taps only, one row per day, and editing changes that row', async ({ app, api }) => {
  await connect(app);
  await app.getByRole('button', { name: 'Daily check-in' }).click();
  const tap = (group: string, name: string) => app.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true }).click();
  const started = Date.now();
  await tap('Sleep last night', '4');
  await tap('Energy', '3');
  await tap('Soreness', '2');
  await app.getByLabel('Sore where').fill('Calves');
  await tap('Life stress', '5');
  await tap('Motivation to train', '4');
  await tap('Drinks last night', '0');
  await tap('Ill', 'No');
  await tap('Pain', 'No');
  await app.getByRole('button', { name: 'Done' }).click();
  expect(Date.now() - started).toBeLessThan(10000);
  await app.getByRole('button', { name: /Check-in done/ }).click();
  await tap('Energy', '5');
  await app.getByRole('button', { name: 'Done' }).click();
  await expect.poll(() => api.sheet.rows('Checkins')[0]?.energy).toBe(5);
  expect(api.sheet.rows('Checkins')).toHaveLength(1);
  expect(api.sheet.rows('Checkins')[0]).toMatchObject({ sleep_quality: 4, soreness: 2, soreness_area: 'Calves', stress: 5, motivation: 4, illness: false, alcohol_drinks: 0, pain: false });
});

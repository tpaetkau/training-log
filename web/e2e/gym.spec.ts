import { addDays } from '../../shared/dates';
import { connect, expect, phoneToday, test } from './fixtures';

const live = (rows: Array<Record<string, any>>) => rows.filter((r) => !r.deleted);
const day = phoneToday();

test('a gym session: a lead send, a fall and 3 laps, closed halfway, with a summary', async ({ app, api }) => {
  api.ok('save', { tab: 'Locations', row: { id: 'g1', name: 'Test Walls', type: 'climbing_gym', wall_height_m: null, updated_at: null } });
  api.ok('save', { tab: 'Sessions', row: { id: 'old', date: addDays(day, -7), session_type: 'climb_indoor', location_id: 'g1', updated_at: null } });
  await app.clock.install();
  await connect(app);
  await app.getByRole('button', { name: 'Climb at the gym' }).click();
  await expect(app.getByLabel('Place')).toHaveValue('g1'); // the last gym
  await app.getByRole('button', { name: 'Start', exact: true }).click();
  const tap = (name: string) => app.getByRole('button', { name, exact: true }).click();

  await tap('5.10');
  await tap('5.10b');
  await tap('Flash');
  for (let i = 0; i < 2; i++) await tap('+1 lap');
  // The next climb, in three taps.
  await tap('5.11');
  await tap('5.11b'); // the ending used last comes first
  await tap('Fell');
  await tap('+1 try');
  await expect(app.getByRole('button', { name: 'Flash', exact: true })).toBeHidden(); // no flash on the second try
  await tap('+1 try');
  await tap('Undo: +1 try on 5.11b');

  // Closed and opened again: still going.
  await app.clock.runFor(3000);
  await app.goto('/');
  await expect(app.getByText('Climbing at the gym')).toBeVisible();
  await tap('Continue');
  await expect(app.getByRole('button', { name: /^5\.11b Fell/ })).toContainText('Lead, 2 tries');
  await expect(app.getByRole('button', { name: /^5\.10b Flash/ })).toContainText('Lead, 1 try, 3 laps');

  // No wall height yet, so no made-up number. Adding it fills in the climbs already there.
  await expect(app.getByText('Climbed, about')).toBeHidden();
  await tap('Add this gym’s wall height');
  await app.getByLabel('Typical route height (m)').fill('12');
  await tap('Done');
  await expect(app.locator('.summary')).toHaveText('Hardest led5.10bHardest tried on lead5.11bClimbs2Laps3Tries3Climbed, about36 m');

  await app.clock.fastForward(90 * 60_000);
  await tap('Finish');
  await expect(app.getByLabel('Duration (min)')).toHaveValue(/^9[01]$/);
  await app.getByRole('group', { name: 'Effort (RPE)' }).getByRole('button', { name: '7' }).click();
  await tap('Save and finish');
  await app.clock.runFor(3000);
  await expect.poll(() => api.sheet.rows('Sessions').find((s) => s.id !== 'old')?.rpe).toBe(7);
  const session = api.sheet.rows('Sessions').find((s) => s.id !== 'old')!;
  expect(session).toMatchObject({ session_type: 'climb_indoor', location_id: 'g1', start_time: expect.stringMatching(/^\d\d:\d\d$/) });
  expect(live(api.sheet.rows('ClimbEntries'))).toMatchObject([
    { order: 1, discipline: 'lead', grade: '5.10b', grade_index: 10.25, result: 'flash', attempts: 1, laps: 3, height_m: 12, first_entry_id: null },
    { order: 2, discipline: 'lead', grade: '5.11b', result: 'fall', attempts: 2, laps: 0, height_m: 12 },
  ]);
  await expect(app.getByText('Climbing at the gym')).toBeHidden();
});

test('projects come back at the same gym, and leave when sent or put away', async ({ app, api }) => {
  api.ok('save', { tab: 'Locations', row: { id: 'g1', name: 'Test Walls', type: 'climbing_gym', wall_height_m: 12, updated_at: null } });
  const climb = (id: string, grade: string, grade_index: number, over: object = {}) => ({ id, order: 1, discipline: 'lead', grade, grade_system: 'yds', grade_index, attempts: 2, laps: 0, result: 'fall', ...over });
  api.ok('save', { tab: 'Sessions', row: { id: 's1', date: addDays(day, -10), session_type: 'climb_indoor', location_id: 'g1', updated_at: null }, children: { ClimbEntries: [climb('c1', '5.12a', 12, { hold_color: 'red' }), climb('c2', '5.11c', 11.5)] } });
  await connect(app);
  await app.getByRole('button', { name: 'Climb at the gym' }).click();
  await app.getByRole('button', { name: 'Put away 5.11c' }).click();
  await expect(app.getByRole('button', { name: /^5\.11c/ })).toBeHidden();
  await app.getByRole('button', { name: /^5\.12a, red 2 tries in 1 session/ }).click();
  await expect(app.getByRole('heading', { name: 'Projects here' })).toBeHidden();
  await app.getByRole('group', { name: 'Result of 5.12a' }).getByRole('button', { name: 'Send' }).click();
  await expect.poll(() => live(api.sheet.rows('ClimbEntries')).length).toBe(3);
  expect(live(api.sheet.rows('ClimbEntries'))[2]).toMatchObject({ first_entry_id: 'c1', grade: '5.12a', hold_color: 'red', result: 'send', attempts: 1, laps: 1 });
});

test('boulders: V or hex, remembered for the gym', async ({ app, api }) => {
  api.ok('save', { tab: 'Locations', row: { id: 'g1', name: 'Test Walls', type: 'climbing_gym', updated_at: null } });
  await connect(app);
  await app.getByRole('button', { name: 'Climb at the gym' }).click();
  await app.getByLabel('Place').selectOption('Test Walls');
  await app.getByRole('group', { name: 'Kind of climb' }).getByRole('button', { name: 'Boulder' }).click();
  await expect(app.getByRole('group', { name: 'Grade' }).getByRole('button', { name: 'V4' })).toBeVisible();
  await app.getByRole('group', { name: 'How this gym grades boulders' }).getByRole('button', { name: 'Hex' }).click();
  await app.getByRole('button', { name: '4 hex' }).click();
  await app.getByRole('button', { name: 'Working', exact: true }).click();
  await expect.poll(() => api.sheet.row('Locations', 'g1').boulder_grades).toBe('hex');
  await expect.poll(() => api.sheet.rows('ClimbEntries')).toMatchObject([{ discipline: 'boulder', grade: '4 hex', grade_system: 'hex', grade_index: 5, height_m: null }]);
  await app.reload();
  await expect(app.getByRole('group', { name: 'Grade' }).getByRole('button', { name: '4 hex' })).toBeVisible();
});

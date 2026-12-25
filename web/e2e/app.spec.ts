import { API_URL, connect, expect, phoneToday, startSession, test, TOKEN } from './fixtures';
import { addDays, mondayOf } from '../../shared/dates';

const live = (rows: Array<Record<string, any>>) => rows.filter((r) => !r.deleted);

test('setup explains a bad address and a bad token, then connects and remembers', async ({ app, line }) => {
  await app.goto('/');
  await app.getByLabel('API address').fill('https://example.com/exec');
  await app.getByLabel('Token').fill('wrong');
  await app.getByRole('button', { name: 'Connect' }).click();
  await expect(app.getByRole('alert')).toHaveText(/must start with https:\/\/script.google.com/);
  await app.getByLabel('API address').fill(API_URL);
  await app.getByRole('button', { name: 'Connect' }).click();
  await expect(app.getByRole('alert')).toHaveText(/refused this token/);
  await app.getByLabel('API address').fill(`${API_URL} ${TOKEN}`); // as the Sheet's menu copies them
  await expect(app.getByLabel('API address')).toHaveValue(API_URL);
  await app.getByRole('button', { name: 'Connect' }).click();
  await expect(app.getByRole('button', { name: 'Log a session' })).toBeVisible();
  line.mode = 'down';
  await app.reload();
  await expect(app.getByRole('button', { name: 'Log a session' })).toBeVisible();
});

test('a new token: one paste over the old address fills in both', async ({ app }) => {
  await connect(app);
  await app.getByRole('button', { name: 'Settings', exact: true }).click();
  await app.getByRole('button', { name: 'Change address or token' }).click();
  await expect(app.getByLabel('API address')).toHaveValue(API_URL);
  // Copy what the Sheet's menu copies, then paste it with the cursor behind the old address.
  await app.evaluate((text) => {
    const box = document.body.appendChild(document.createElement('textarea'));
    box.value = text;
    box.select();
  }, `${API_URL} ${TOKEN}`);
  await app.keyboard.press('ControlOrMeta+C');
  await app.getByLabel('API address').click();
  await app.keyboard.press('End');
  await app.keyboard.press('ControlOrMeta+V');
  await expect(app.getByLabel('API address')).toHaveValue(API_URL);
  await expect(app.getByLabel('Token')).toHaveValue(TOKEN);
  await app.getByRole('button', { name: 'Connect' }).click();
  await expect(app.getByRole('button', { name: 'Log a session' })).toBeVisible();
});

test('logs a session, autosaves it, and shows it in Today and History', async ({ app, api }) => {
  await connect(app);
  await startSession(app, 'Mobility');
  await app.getByLabel('Duration (min)').fill('20');
  await app.getByRole('group', { name: 'Effort (RPE)' }).getByRole('button', { name: '3', exact: true }).click();
  await app.getByLabel('Notes').fill('Hips, =1+1');
  await expect(app.getByText('Not saved yet')).toBeVisible();
  await expect(app.getByText('Saved', { exact: true })).toBeVisible(); // by itself, after the pause
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect(app.getByRole('button', { name: /Mobility.*20 min · Effort 3/ })).toBeVisible();
  const rows = api.sheet.rows('Sessions');
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ session_type: 'mobility', duration_min: 20, rpe: 3, feel: null, notes: 'Hips, =1+1', source: 'app' });

  await app.getByRole('button', { name: 'History' }).click();
  await expect(app.getByRole('button', { name: /Mobility/ })).toBeVisible();
  await app.getByRole('button', { name: 'Calendar' }).click();
  await expect(app.getByRole('button', { name: /, 1 session$/ })).toBeVisible();
});

test('a reload in the middle of a session loses nothing', async ({ app, api, line }) => {
  await connect(app);
  line.mode = 'down';
  await startSession(app, 'Strength');
  await app.getByLabel('Notes').fill('Heavy');
  await app.reload();
  await expect(app.getByLabel('Notes')).toHaveValue('Heavy');
  await app.getByRole('button', { name: 'Finish' }).click();
  await expect(app.getByText(/saved on this phone but not in the Sheet yet/)).toBeVisible();
  line.mode = 'ok';
  await app.reload();
  await expect(app.getByText(/not in the Sheet yet/)).toBeHidden();
  expect(api.sheet.rows('Sessions')).toHaveLength(1);
});

test('a lost answer is settled without asking', async ({ app, api, line }) => {
  await connect(app);
  await startSession(app, 'Bike');
  line.mode = 'answer lost';
  await app.getByLabel('Duration (min)').fill('60');
  await expect(app.getByRole('alert')).toContainText('safe on this phone');
  line.mode = 'ok';
  await app.getByLabel('Duration (min)').fill('65');
  await expect(app.getByText('Saved', { exact: true })).toBeVisible();
  expect(api.sheet.rows('Sessions').map((r) => r.duration_min)).toEqual([65]);
});

test('a change made elsewhere is shown, not overwritten', async ({ app, api }) => {
  api.ok('save', { tab: 'Sessions', row: { id: 's1', date: '2026-12-14', session_type: 'run', rpe: 5, updated_at: null } });
  await connect(app);
  await app.getByRole('button', { name: 'History' }).click();
  await app.getByRole('button', { name: /Run/ }).click();
  const { updated_at } = api.sheet.row('Sessions', 's1');
  api.ok('save', { tab: 'Sessions', row: { id: 's1', rpe: 8, updated_at } });
  await app.getByRole('group', { name: 'How you felt' }).getByRole('button', { name: '4' }).click();
  await expect(app.getByRole('alert')).toContainText('Which version do you want to keep?');
  await expect(app.getByRole('row', { name: /Effort/ })).toContainText('58');
  expect(api.sheet.row('Sessions', 's1')).toMatchObject({ rpe: 8, feel: null });
  await app.getByRole('button', { name: 'Keep mine' }).click();
  await expect(app.getByText('Saved', { exact: true })).toBeVisible();
  expect(api.sheet.row('Sessions', 's1')).toMatchObject({ rpe: 5, feel: 4 });
});

test('an activity he forgot: from the week, from the calendar, or by picking the day', async ({ app, api }) => {
  const [today, yesterday, earlier] = [phoneToday(), addDays(phoneToday(), -1), addDays(phoneToday(), -9)];
  await connect(app);
  await app.getByRole('button', { name: 'Week' }).click();
  if (mondayOf(yesterday) !== mondayOf(today)) await app.getByRole('button', { name: 'Earlier week' }).click();
  const at = new Date(`${yesterday}T12:00:00Z`).toLocaleDateString('en-CA', { weekday: 'long', timeZone: 'UTC' });
  await app.getByRole('region', { name: at }).getByRole('button', { name: 'Add activity' }).click();
  await expect(app.getByLabel('Day')).toHaveValue(yesterday);
  await app.getByRole('button', { name: 'Run', exact: true }).click();
  await expect(app.getByLabel('Date')).toHaveValue(yesterday);
  await app.getByLabel('Duration (min)').fill('50');
  await app.getByRole('button', { name: 'Finish' }).click();
  // Back where he came from, and there it is.
  await expect(app.getByRole('region', { name: at }).getByRole('button', { name: /^Run/ })).toBeVisible();

  await app.getByRole('button', { name: 'Today' }).click();
  await app.getByRole('button', { name: /^Log (a session|something else)$/ }).click();
  await expect(app.getByLabel('Day')).toHaveValue(today);
  await app.getByLabel('Day').fill(earlier);
  await app.getByRole('button', { name: 'Hike', exact: true }).click();
  await app.getByLabel('Duration (min)').fill('90');
  await app.getByRole('button', { name: 'Finish' }).click();

  await app.getByRole('button', { name: 'History' }).click();
  await app.getByRole('button', { name: 'Calendar' }).click();
  const dayName = (d: string) => new RegExp(`^${new Date(`${d}T12:00:00Z`).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', timeZone: 'UTC' })},`);
  if (earlier.slice(0, 7) !== today.slice(0, 7)) await app.getByRole('button', { name: 'Earlier month' }).click();
  await app.getByRole('button', { name: dayName(earlier) }).click();
  await app.getByRole('button', { name: /^Add activity on/ }).click();
  await expect(app.getByLabel('Day')).toHaveValue(earlier);
  await app.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(() => api.sheet.rows('Sessions').map((s) => [s.date, s.session_type, s.duration_min]).sort()).toEqual([[earlier, 'hike', 90], [yesterday, 'run', 50]].sort());
});

test('delete and undo, also right after an edit', async ({ app, api }) => {
  api.ok('save', { tab: 'Sessions', row: { id: 's1', date: '2026-12-14', session_type: 'hike', updated_at: null } });
  await connect(app);
  await app.getByRole('button', { name: 'History' }).click();
  await app.getByRole('button', { name: /Hike/ }).click();
  await app.getByLabel('Title').fill('Ridge');
  await app.getByRole('button', { name: 'Delete session' }).click();
  await expect(app.getByRole('button', { name: /Ridge|Hike/ })).toBeHidden();
  await expect.poll(() => live(api.sheet.rows('Sessions'))).toHaveLength(0);
  await app.getByRole('button', { name: 'Undo' }).click();
  await expect(app.getByRole('button', { name: /Ridge/ })).toBeVisible();
  await expect.poll(() => live(api.sheet.rows('Sessions')).map((r) => r.title)).toEqual(['Ridge']);
});

test('an untouched new session leaves no trace', async ({ app, api, line }) => {
  await connect(app);
  await startSession(app, 'Ski');
  await app.getByRole('button', { name: 'Back' }).click();
  await expect(app.getByText('No plan for today.')).toBeVisible();
  await expect(app.getByText('Nothing logged yet.')).toBeVisible();
  expect(line.log).not.toContain('save');
  expect(api.sheet.rows('Sessions')).toEqual([]);
});

test('settings save at once, and go back if the save fails', async ({ app, api, line }) => {
  await connect(app);
  await app.getByRole('button', { name: 'Settings' }).click();
  const units = app.getByRole('group', { name: 'Show loads in' });
  await units.getByRole('button', { name: 'kg' }).click();
  await expect.poll(() => api.sheet.row('Settings', 'load_unit').value).toBe('kg');
  await app.getByLabel('Rest between sets').fill('90');
  await app.getByLabel('Rest between sets').blur();
  await expect.poll(() => api.sheet.row('Settings', 'default_rest_s').value).toBe('90');
  line.mode = 'down';
  await units.getByRole('button', { name: 'lb' }).click();
  await expect(app.getByText(/Setting not saved/)).toBeVisible();
  await expect(units.getByRole('button', { name: 'kg' })).toHaveAttribute('aria-pressed', 'true');
});

test('every button and field is big enough for a thumb, and nothing scrolls sideways', async ({ app, api }) => {
  const session = (id: string, session_type: string, children: object = {}) =>
    api.ok('save', { tab: 'Sessions', row: { id, date: '2026-12-14', session_type, title: 'A'.repeat(60), pain: true, no_watch: true, updated_at: null }, children });
  session('s1', 'run_bike', { EnduranceLegs: [{ id: 'l1', order: 1, mode: 'run' }, { id: 'l2', order: 2, mode: 'bike' }] });
  session('s2', 'strength', { StrengthSets: [{ id: 'a', exercise_id: 'ex-pull-up', exercise_order: 1, set_no: 1, reps: 12, load_kg: -22.68, rir: 2, set_type: 'warmup' }, { id: 'b', exercise_id: 'ex-single-leg-rdl', exercise_order: 2, set_no: 1, reps: 10, side: 'left' }] });
  session('s3', 'climb_indoor', { ClimbEntries: [{ id: 'c', order: 1, discipline: 'top_rope', grade: '5.10a', grade_system: 'yds', grade_index: 10, laps: 12, attempts: 3, result: 'top_rope_clean', height_m: 14, route_name: 'A long route name' }] });
  session('s4', 'hangboard', { HangSets: [{ id: 'h', order: 1, protocol: 'repeaters', hang_s: 7, reps: 6, sets: 3, edge_mm: 20, grip: 'three_finger_drag', added_load_kg: -10 }] });
  session('s5', 'stairs', { EnduranceLegs: [{ id: 'r', order: 1, mode: 'stairs', floors: 40, vert_m: 120 }] });
  const day = { week_start: '2026-12-14', session_type: 'trail_run', title: 'A long planned title', status: 'planned', order: 1, target_duration_min: 180, target_vert_m: 1200, hr_ceiling_bpm: 145, garmin_profile: 'TRAIL-noVO2', purpose: 'Time on feet' };
  api.sheet.put('PlanSessions', { ...day, id: 'plan-A', date: phoneToday(), option_group: 'sat', option_label: 'A' });
  api.sheet.put('PlanSessions', { ...day, id: 'plan-B', date: phoneToday(), option_group: 'sat', option_label: 'B' });
  api.sheet.put('PlanSessions', { ...day, id: 'plan-C', date: phoneToday(), order: 2 });
  api.sheet.put('PlanSessions', { ...day, id: 'plan-D', date: phoneToday(), order: 3, session_type: 'mobility' });
  for (const [plan, part] of [['plan-C', 'warmup'], ['plan-C', 'cooldown'], ['plan-D', 'main']]) {
    for (const [i, exercise_id] of ['ex-half-pigeon-with-a-long-name', 'ex-pigeon', 'ex-knee-to-wall'].entries()) {
      api.sheet.put('PlanItems', { id: `${plan}-${part}-${i}`, plan_session_id: plan, order: i + 1, item_type: 'exercise', exercise_id, sets: 2, part, ...(i ? {} : { text: 'No such exercise' }) });
    }
  }
  api.ok('save', { tab: 'Locations', row: { id: 'l1', name: 'A stairwell with a long name', type: 'stairwell', floors: 40, floor_height_m: 3, updated_at: null } });
  api.ok('save', { tab: 'Mindfulness', row: { id: 'm1', date: phoneToday(), kind: 'meditation', title: 'Meditation', done_min: 10, completed: true, updated_at: null } });
  api.ok('save', { tab: 'Templates', row: { id: 't1', name: 'Lower body', session_type: 'strength', updated_at: null }, children: { TemplateItems: [{ id: 'i1', order: 1, exercise_id: 'ex-pull-up', sets: 3, reps: 5, load_kg: 10 }] } });
  await connect(app);
  await app.getByRole('button', { name: 'Climb at the gym' }).click();
  await app.getByRole('button', { name: '5.10', exact: true }).click();
  await app.getByRole('button', { name: '5.10a' }).click();
  const gym = new URL(app.url()).hash.slice(2);
  for (const path of [gym, 'hang', 'hang/hw-low-load-feet-on', 'hang-edit/hw-max-hangs', 'stretch', 'stretch/plan-D/all', 'stretch/plan-C/cooldown', 'library', 'exercise/ex-pigeon', 'mind', 'mind/scan-evening', 'mind/course-1', 'mind-log/m1', 'exercise/ex-pull-up', 'place/l1', 'workout/t1', 'today', 'week', 'plan/plan-A', 'plan/plan-C', 'history', 'settings', 'new', 'new/2026-12-01', 'setup', 'checkin/2026-12-14', 'session/s1', 'session/s2', 'session/s3', 'session/s4', 'session/s5']) {
    await app.goto(`/#/${path}`);
    await expect(app.locator('button').first()).toBeVisible();
    // Open the first logged row and every folded part, so their controls are measured too.
    for (const row of await app.getByRole('button', { name: /^Edit / }).all()) await row.click();
    // Opening one card closes another, so count them all and go by position.
    const heads = app.locator('.card-head[aria-expanded]');
    for (let i = 0; i < (await heads.count()); i++) if ((await heads.nth(i).getAttribute('aria-expanded')) === 'false') await heads.nth(i).click();
    await app.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
    const report = await app.evaluate(() => ({
      small: [...document.querySelectorAll<HTMLElement>('button, input, select, textarea, summary')]
        .filter((e) => e.getBoundingClientRect().height < 44 || e.getBoundingClientRect().width < 44)
        .map((e) => `${e.textContent || e.id} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`),
      sideways: document.documentElement.scrollWidth - innerWidth,
    }));
    expect(report, path).toEqual({ small: [], sideways: 0 });
  }
});

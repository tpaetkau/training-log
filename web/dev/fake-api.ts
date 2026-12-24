/** Data for `npm run dev`. Connect with http://localhost:5173/fake-api and the token below. */
import { FakeSheet, makeApi, TOKEN } from '../../tests/fake-sheet';
import { addDays, mondayOf } from '../../shared/dates';
import { today } from '../src/core/clock';

export { TOKEN };

const sheet = new FakeSheet();
const day = today();
const add = (id: string, ago: number, row: Record<string, unknown>) =>
  sheet.put('Sessions', { id, date: addDays(day, -ago), source: 'app', deleted: false, created_at: '2026-12-01T00:00:00.000-07:00', updated_at: '2026-12-01T00:00:00.000-07:00', ...row });
sheet.put('Locations', { id: 'l1', name: 'Climbing gym', type: 'climbing_gym', wall_height_m: 14, source: 'app' });
add('d1', 0, { session_type: 'mobility', start_time: '06:45', duration_min: 20, feel: 4 });
add('d2', 1, { session_type: 'climb_indoor', start_time: '18:10', duration_min: 105, rpe: 7, title: 'Lead laps', location_id: 'l1' });
add('d3', 3, { session_type: 'strength', start_time: '12:05', duration_min: 55, rpe: 8, notes: 'Squats felt heavy.' });
add('d4', 5, { session_type: 'trail_run', start_time: '08:30', duration_min: 145, rpe: 5, title: 'Z2 long run' });
add('d5', 12, { session_type: 'stairs', duration_min: 40, rpe: 6 });
add('d6', 35, { session_type: 'hike', duration_min: 300, rpe: 4, title: 'Ridge walk with a name long enough to wrap onto a second line' });

const child = (tab: string, id: string, session_id: string, row: Record<string, unknown>) => sheet.put(tab, { id, session_id, deleted: false, ...row });
[1, 2, 3].forEach((n) => child('StrengthSets', `sq${n}`, 'd3', { exercise_id: 'ex-back-squat', exercise_order: 1, set_no: n, set_type: 'work', reps: 5, load_kg: 83.91, rir: n === 3 ? 2 : null }));
[1, 2, 3].forEach((n) => child('StrengthSets', `pu${n}`, 'd3', { exercise_id: 'ex-pull-up', exercise_order: 2, set_no: n, set_type: 'work', reps: 9 - n, load_kg: 9.07 }));
[1, 2].forEach((n) => child('StrengthSets', `pl${n}`, 'd3', { exercise_id: 'ex-side-plank', exercise_order: 3, set_no: n, set_type: 'work', duration_s: 45, side: n === 1 ? 'left' : 'right' }));
child('ClimbEntries', 'c1', 'd2', { order: 1, discipline: 'lead', grade: '5.10a', grade_system: 'yds', grade_index: 10, result: 'flash', attempts: 1, laps: 1, height_m: 14 });
child('ClimbEntries', 'c2', 'd2', { order: 2, discipline: 'lead', grade: '5.10c', grade_system: 'yds', grade_index: 10.5, result: 'send', attempts: 2, laps: 4, height_m: 14, route_name: 'Blue arete' });

const week = mondayOf(day);
const stamp = { created_at: '2026-12-01T00:00:00.000-07:00', updated_at: '2026-12-01T00:00:00.000-07:00', deleted: false };
const planned = (id: string, on: string, row: Record<string, unknown>) => sheet.put('PlanSessions', { id, week_start: week, date: on, order: 1, status: 'planned', ...stamp, ...row });
const item = (id: string, plan_session_id: string, order: number, row: Record<string, unknown>) => sheet.put('PlanItems', { id, plan_session_id, order, ...stamp, ...row });
planned('p1', day, { session_type: 'strength', title: 'Lower body strength', purpose: 'Heavy legs, low volume.', garmin_profile: 'STRENGTH', vo2max_rec: false, target_duration_min: 50, details: 'Warm up 10 min on the bike.', coach_notes: 'Stop if the knee talks.' });
item('p1-0', 'p1', 1, { item_type: 'exercise', exercise_id: 'ex-worlds-greatest-stretch', part: 'warmup', sets: 1, reps: 5 });
item('p1-1', 'p1', 2, { item_type: 'exercise', exercise_id: 'ex-back-squat', sets: 3, reps: 5, load_kg: 83.91, rir_target: 2, rest_s: 180, text: 'Slow down, fast up.' });
item('p1-2', 'p1', 3, { item_type: 'exercise', exercise_id: 'ex-side-plank', sets: 2, duration_s: 45, rest_s: 60 });
item('p1-3', 'p1', 4, { item_type: 'exercise', exercise_id: 'ex-couch-stretch', part: 'cooldown', sets: 2, duration_s: 45 });
item('p1-4', 'p1', 5, { item_type: 'exercise', exercise_id: 'ex-figure-four', part: 'cooldown', sets: 1, duration_s: 45, text: 'Go easy on the left.' });
planned('p2', day, { order: 2, session_type: 'trail_run', title: 'Long trail run', option_group: 'x', option_label: 'A', target_duration_min: 180, target_distance_km: 22, target_vert_m: 900, hr_ceiling_bpm: 145, intensity: 'Z2', garmin_profile: 'TRAIL-noVO2', vo2max_rec: false, purpose: 'Time on feet.' });
planned('p3', day, { order: 3, session_type: 'alpine', title: 'Ski tour', option_group: 'x', option_label: 'B', target_duration_min: 240, target_vert_m: 1200, hr_ceiling_bpm: 150, purpose: 'Vert with a pack.' });
planned('p4', addDays(day, 1), { session_type: 'mobility', title: 'Hips and ankles', target_duration_min: 20 });
item('p4-1', 'p4', 1, { item_type: 'exercise', exercise_id: 'ex-knee-to-wall', sets: 2, reps: 10 });
item('p4-2', 'p4', 2, { item_type: 'exercise', exercise_id: 'ex-lizard-stretch', sets: 2, duration_s: 40 });
planned('p5', addDays(day, 2), { session_type: 'run', title: 'Easy run', target_duration_min: 45, hr_ceiling_bpm: 145 });
planned('p6', addDays(day, -1), { session_type: 'climb_indoor', title: 'Easy mileage', status: 'done', session_id: 'd2' });
planned('p7', addDays(day, -2), { session_type: 'run', title: 'Strides', status: 'skipped', status_note: 'Travel day' });

sheet.put('Templates', { id: 't1', name: 'Lower body A', session_type: 'strength', archived: false, ...stamp });
sheet.put('TemplateItems', { id: 't1-1', template_id: 't1', order: 1, exercise_id: 'ex-back-squat', sets: 3, reps: 5, load_kg: 83.91, rest_s: 180, ...stamp });
sheet.put('TemplateItems', { id: 't1-2', template_id: 't1', order: 2, exercise_id: 'ex-pull-up', sets: 3, reps: 8, notes: 'Full hang', ...stamp });
sheet.put('Locations', { id: 'l2', name: 'City Hall', type: 'stairwell', floors: 12, floor_height_m: 3.4, archived: false, ...stamp });

const api = makeApi(sheet);
export const answer = (body: string): string => JSON.stringify(api.raw(body));

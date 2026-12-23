/** Data for `npm run dev`. Connect with http://localhost:5173/fake-api and the token below. */
import { FakeSheet, makeApi, TOKEN } from '../../tests/fake-sheet';
import { addDays } from '../../shared/dates';
import { today } from '../src/data/clock';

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

const api = makeApi(sheet);
export const answer = (body: string): string => JSON.stringify(api.raw(body));

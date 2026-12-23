import { addDays, mondayOf } from '../../shared/dates';
import { phoneToday } from './fixtures';

type Api = { ok: (action: 'save', payload: never) => unknown };
const monday = mondayOf(phoneToday());
let n = 0;

/** Twelve weeks of made-up training: each week a bit heavier. */
export function fill(api: Api) {
  const save = (weeksAgo: number, day: number, session_type: string, row: object, children: object) => {
    const date = addDays(monday, day - 7 * weeksAgo);
    if (date > phoneToday()) return;
    api.ok('save', { tab: 'Sessions', row: { id: `s${++n}`, date, session_type, updated_at: null, ...row }, children } as never);
  };
  for (let ago = 11; ago >= 0; ago--) {
    const up = 11 - ago;
    if (ago !== 5) save(ago, 0, 'strength', { duration_min: 60 }, {
      StrengthSets: [
        ...[1, 2, 3].map((set_no) => ({ id: `x${++n}`, exercise_id: 'ex-back-squat', exercise_order: 1, set_no, set_type: 'work', reps: 5, load_kg: 80 + 2.5 * up })),
        ...[1, 2].map((set_no) => ({ id: `x${++n}`, exercise_id: 'ex-pull-up', exercise_order: 2, set_no, set_type: 'work', reps: 8 })),
      ],
    });
    save(ago, 0, 'climb_indoor', { duration_min: 90 + 5 * up }, {
      ClimbEntries: [
        { id: `c${++n}`, order: 1, discipline: 'lead', grade: '5.10a', grade_system: 'yds', grade_index: 10, result: 'send', attempts: 1, laps: 2 + (up % 3) },
        { id: `c${++n}`, order: 2, discipline: 'lead', grade: up > 6 ? '5.11a' : '5.10d', grade_system: 'yds', grade_index: up > 6 ? 11 : 10.75, result: up % 2 ? 'send' : 'fall', attempts: 2, laps: up % 2 },
        { id: `c${++n}`, order: 3, discipline: 'boulder', grade: 'V3', grade_system: 'v', grade_index: 3, result: 'flash', attempts: 1, laps: 1 },
      ],
    });
    if (ago % 2) save(ago, 0, 'hangboard', { duration_min: 20 }, {
      HangSets: [
        { id: `h${++n}`, order: 1, protocol: 'max_hang', edge_mm: 23, hold_no: 19, grip: 'half_crimp', fingers: 'four', hands: 'both', hang_s: 10, reps: 1, sets: 3, added_load_kg: up - 3 },
        { id: `h${++n}`, order: 2, protocol: 'repeaters', edge_mm: 23, hold_no: 19, grip: 'open_hand', fingers: 'four', hands: 'both', hang_s: 7, reps: 6, sets: 3 },
      ],
    });
    save(ago, 0, 'trail_run', ago === 3 ? {} : { duration_min: 60 + 10 * (up % 4) }, {});
  }
}

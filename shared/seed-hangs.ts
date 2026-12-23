/**
 * Hangboard workouts to start with. Loads start blank, and the coach sets coach_status in the Sheet.
 * Hold numbers are those of shared/board.ts.
 */
import type { Row } from './schema';

type Workout = Pick<Row<'HangWorkouts'>, 'id' | 'name' | 'protocol' | 'summary' | 'source_note'>;
type Item = Omit<Row<'HangWorkoutItems'>, 'created_at' | 'updated_at' | 'deleted'>;

const STUDY = 'López-Rivera and González-Badillo, PMC6458579';
const HARD = 'Tested on climbers around 5.13. Higher finger load.';

export const SEED_HANG_WORKOUTS: Workout[] = [
  {
    id: 'hw-repeaters-7-3',
    name: 'Repeaters 7/3',
    protocol: 'repeaters',
    summary: '3 sets of 6 hangs, 7 s on and 3 s off.',
    source_note: 'Common 7/3 repeater format',
  },
  {
    id: 'hw-low-load-feet-on',
    name: 'Low-load hangs, feet on',
    protocol: 'low_load',
    summary: '20 easy hangs of 10 s with 20 s rest, in six finger positions. About 10 minutes.',
    source_note:
      'Effects of Different Loading Programs on Finger Strength in Rock Climbers, Sports Med Open 2024;10:125, doi:10.1186/s40798-024-00793-7. A study of app logs, not randomized. It used an 18 to 22 mm edge.',
  },
  {
    id: 'hw-endurance-three-holds',
    name: 'Endurance hangs, three holds',
    protocol: 'other',
    summary: '3 rounds of a 20 s hang on each of three holds, with 60 s rest. About 11 minutes. Progress by moving to smaller holds.',
    source_note: 'Adapted from Uphill Athlete, Endurance Hangboard Routine for Any Training Board, https://uphillathlete.com/?p=2724',
  },
  {
    id: 'hw-intervals-10-5',
    name: 'Interval hangs 10/5',
    protocol: 'repeaters',
    summary: `3 sets of 4 hangs, 10 s on and 5 s off. ${HARD}`,
    source_note: `${STUDY} (IntHangs group). Sets went 3, 4, 5, 5 over four weeks, twice a week.`,
  },
  {
    id: 'hw-max-hangs',
    name: 'Max hangs',
    protocol: 'max_hang',
    summary: `3 single hangs of 10 s, 3 minutes apart. ${HARD}`,
    source_note: `${STUDY} (MaxHangs group), on an 18 mm edge with added weight. Sets went 3, 4, 5, 5 over four weeks, twice a week.`,
  },
];

const BLANK: Omit<Item, 'id' | 'workout_id' | 'order' | 'hang_s'> = {
  hold_no: 19,
  grip: 'open_hand',
  fingers: 'four',
  hands: 'both',
  feet_on: false,
  added_load_kg: null,
  rest_s: null,
  reps: 1,
  sets: 1,
  set_rest_s: null,
  rest_after_s: null,
  effort: null,
};

const items = (workout_id: string, list: Array<Partial<Item> & { hang_s: number }>): Item[] =>
  list.map((item, i) => ({ ...BLANK, ...item, id: `${workout_id}-${i + 1}`, workout_id, order: i + 1 }));

const lowLoad = { hang_s: 10, rest_s: 20, feet_on: true, effort: 'Feet stay on the floor or a chair. Only a slight strain in the forearms.' };
const endurance = { hang_s: 20, effort: 'Stop at about 80% of failure, before you shake.' };

export const SEED_HANG_ITEMS: Item[] = [
  ...items('hw-repeaters-7-3', [
    { hang_s: 7, rest_s: 3, reps: 6, sets: 3, set_rest_s: 180, effort: 'Easy. Use your feet or a band if the last hangs feel hard.' },
  ]),
  ...items('hw-low-load-feet-on', [
    { ...lowLoad, reps: 6, rest_after_s: 20 },
    { ...lowLoad, reps: 6, rest_after_s: 20, fingers: 'front_three' },
    { ...lowLoad, reps: 2, rest_after_s: 20, fingers: 'front_two' },
    { ...lowLoad, reps: 2, rest_after_s: 20, fingers: 'middle_two' },
    { ...lowLoad, reps: 2, rest_after_s: 20, fingers: 'front_two', grip: 'half_crimp' },
    { ...lowLoad, reps: 2, fingers: 'middle_two', grip: 'half_crimp' },
  ]),
  ...items(
    'hw-endurance-three-holds',
    [17, 18, 19, 17, 18, 19, 17, 18, 19].map((hold_no, i) => ({ ...endurance, hold_no, rest_after_s: i === 8 ? null : 60 })),
  ),
  ...items('hw-intervals-10-5', [
    { hang_s: 10, rest_s: 5, reps: 4, sets: 3, set_rest_s: 60, grip: 'half_crimp', effort: 'Hard. The last hang of the last set is near failure.' },
  ]),
  ...items('hw-max-hangs', [
    { hang_s: 10, reps: 1, sets: 3, set_rest_s: 180, grip: 'half_crimp', effort: 'Very hard. Pick a load you could hold for 13 s, and stop at 10.' },
  ]),
];

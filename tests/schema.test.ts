import { describe, expect, expectTypeOf, it } from 'vitest';
import { META_KEYS, SETTINGS, TABS, TEXT_TYPES, getTab, headersOf, type Row, type TabDef } from '../shared/schema';
import { V1_COLUMNS } from './schema-v1';

const tabs = TABS as readonly TabDef[];

/**
 * The column lists in SPEC.md 5.2 and its addendum 1, copied verbatim, plus version 3 (stretches) and 4 (mindfulness, movement patterns, rep ranges). This is the coach contract:
 * if this test fails, either the schema drifted by accident or the spec changed
 * (then follow SPEC.md 5.4 and update this list too).
 */
const SPEC_COLUMNS: Record<string, string> = {
  Exercises:
    'id, name, category, equipment, measure, unilateral, bodyweight, notes, source, archived, created_at, updated_at, deleted, video_url, stretch_type, muscle_group, pattern',
  Locations: 'id, name, type, wall_height_m, floor_height_m, floors, notes, archived, created_at, updated_at, deleted, boulder_grades',
  Templates: 'id, name, session_type, notes, archived, created_at, updated_at, deleted',
  TemplateItems:
    'id, template_id, order, exercise_id, sets, reps, load_kg, duration_s, rest_s, notes, created_at, updated_at, deleted',
  HangWorkouts:
    'id, name, protocol, summary, source, source_note, coach_status, coach_note, archived, created_at, updated_at, deleted',
  HangWorkoutItems:
    'id, workout_id, order, hold_no, grip, fingers, hands, feet_on, added_load_kg, hang_s, rest_s, reps, sets, set_rest_s, rest_after_s, effort, created_at, updated_at, deleted',
  PlanSessions:
    'id, week_start, date, order, session_type, title, purpose, garmin_profile, vo2max_rec, target_duration_min, target_distance_km, target_vert_m, hr_ceiling_bpm, intensity, option_group, option_label, details, coach_notes, status, session_id, status_note, created_at, updated_at, deleted',
  PlanItems:
    'id, plan_session_id, order, item_type, exercise_id, sets, reps, load_kg, rir_target, duration_s, rest_s, edge_mm, grip, grade_target, laps, text, created_at, updated_at, deleted, hold_no, fingers, feet_on, set_rest_s, hang_workout_id, part, reps_max',
  Sessions:
    'id, date, start_time, duration_min, session_type, title, plan_session_id, location_id, rpe, feel, no_watch, distance_km, vert_m, pain, pain_area, pain_score, fuel_carbs_g, fuel_fluid_ml, fuel_notes, conditions, notes, source, created_at, updated_at, deleted',
  StrengthSets:
    'id, session_id, exercise_id, exercise_order, set_no, set_type, reps, load_kg, rir, duration_s, distance_m, side, notes, created_at, updated_at, deleted',
  ClimbEntries:
    'id, session_id, order, discipline, route_name, grade, grade_system, grade_index, angle, attempts, laps, result, height_m, notes, created_at, updated_at, deleted, hold_color, wall, first_entry_id',
  HangSets:
    'id, session_id, order, protocol, edge_mm, grip, hands, added_load_kg, hang_s, rest_s, reps, sets, rpe, notes, created_at, updated_at, deleted, hold_no, fingers, feet_on, set_rest_s, fail_s',
  EnduranceLegs:
    'id, session_id, order, mode, duration_min, distance_km, vert_m, floors, steps, pack_kg, terrain, notes, created_at, updated_at, deleted',
  Checkins:
    'id, date, sleep_quality, energy, soreness, soreness_area, stress, motivation, illness, alcohol_drinks, pain, pain_area, pain_score, notes, created_at, updated_at, deleted',
  Mindfulness:
    'id, date, start_time, kind, title, program, planned_min, done_min, completed, calm_before, calm_after, notes, created_at, updated_at, deleted',
  WeekNotes: 'id, week_start, note, created_at, updated_at, deleted',
  // SPEC 5.2 lists only "key, value"; 5.1 says every data row has created_at and updated_at.
  Meta: 'key, value, created_at, updated_at',
  Settings: 'key, value, created_at, updated_at',
};

/** Enums spelled out in SPEC.md 5.2, verbatim. */
const SPEC_ENUMS: Array<[string, string, string]> = [
  ['Exercises', 'measure', 'reps|time|distance'],
  ['Exercises', 'source', 'seed|tyler|coach'],
  ['Locations', 'type', 'gym|climbing_gym|crag|trail|stairwell|home|other'],
  ['PlanSessions', 'status', 'planned|done|partial|skipped|not_chosen|moved'],
  ['PlanItems', 'item_type', 'exercise|hang|climb|interval|note'],
  ['PlanItems', 'part', 'warmup|main|cooldown'],
  ['Exercises', 'stretch_type', 'static|dynamic'],
  ['Exercises', 'pattern', 'squat|hinge|single_leg|push_horizontal|push_vertical|pull_horizontal|pull_vertical|core|carry|grip|lower_leg|power|isolation'],
  ['Mindfulness', 'kind', 'body_scan|meditation'],
  ['Exercises', 'muscle_group', 'neck|shoulders|chest|upper_back|lats|lower_back|abs|arms|forearms|hip_flexors|glutes|adductors|quads|hamstrings|calves|shins|full_body'],
  ['Sessions', 'source', 'app|import'],
  [
    'Sessions',
    'session_type',
    'run|trail_run|strength|climb_indoor|climb_outdoor|hangboard|stairs|hike|alpine|bike|run_bike|mobility|ski|other',
  ],
  ['StrengthSets', 'set_type', 'warmup|work|drop|amrap'],
  ['StrengthSets', 'side', 'both|left|right'],
  ['ClimbEntries', 'discipline', 'boulder|top_rope|lead|auto_belay|trad|multipitch|ice|mixed|alpine'],
  ['ClimbEntries', 'angle', 'slab|vertical|overhang|roof'],
  ['ClimbEntries', 'result', 'onsight|flash|send|redpoint|repeat|top_rope_clean|fall|hang|working'],
  ['HangSets', 'protocol', 'max_hang|repeaters|min_edge|density|other|low_load'],
  ['HangWorkouts', 'coach_status', 'preferred|ok|hold'],
  ['HangSets', 'fingers', 'four|front_three|back_three|front_two|middle_two|back_two'],
  ['PlanItems', 'fingers', 'four|front_three|back_three|front_two|middle_two|back_two'],
  ['Locations', 'boulder_grades', 'v|font|hex'],
  ['ClimbEntries', 'grade_system', 'yds|french|v|font|wi|m|other|hex'],
  ['HangSets', 'grip', 'open_hand|half_crimp|full_crimp|three_finger_drag|pinch|sloper|jug'],
  ['HangSets', 'hands', 'both|left|right'],
  ['EnduranceLegs', 'mode', 'run|bike|hike|stairs|ski|other'],
];

describe('schema matches SPEC.md 5.2', () => {
  it('has the tabs in spec order', () => {
    expect(tabs.map((t) => t.name)).toEqual([
      'README',
      'Meta',
      'Settings',
      'Exercises',
      'Locations',
      'Templates',
      'TemplateItems',
      'HangWorkouts',
      'HangWorkoutItems',
      'PlanSessions',
      'PlanItems',
      'Sessions',
      'StrengthSets',
      'ClimbEntries',
      'HangSets',
      'EnduranceLegs',
      'Checkins',
      'Mindfulness',
      'WeekNotes',
    ]);
  });

  it.each(Object.entries(SPEC_COLUMNS))('%s columns', (tab, cols) => {
    expect(headersOf(tab).join(', ')).toBe(cols);
  });

  it.each(SPEC_ENUMS)('%s.%s values', (tab, col, values) => {
    const c = getTab(tab).columns.find((x) => x.name === col)!;
    expect(c.type).toBe('enum');
    expect(c.values!.join('|')).toBe(values);
  });

  it('lets the app write only status columns on PlanSessions', () => {
    expect(getTab('PlanSessions').appWritable).toEqual(['status', 'session_id', 'status_note', 'updated_at']);
  });
});

describe('schema is internally consistent', () => {
  it('uses unique snake_case column names with descriptions', () => {
    for (const tab of tabs) {
      const names = tab.columns.map((c) => c.name);
      expect(new Set(names).size, tab.name).toBe(names.length);
      for (const c of tab.columns) {
        expect(c.name, `${tab.name}.${c.name}`).toMatch(/^[a-z][a-z0-9_]*$/);
        expect(c.description.length, `${tab.name}.${c.name} description`).toBeGreaterThan(3);
      }
    }
  });

  it('has created_at, updated_at and deleted in every data tab, with later columns only to their right', () => {
    for (const tab of tabs.filter((t) => t.kind === 'table')) {
      const headers = headersOf(tab.name);
      const at = headers.indexOf('created_at');
      expect(headers.slice(at, at + 3), tab.name).toEqual(['created_at', 'updated_at', 'deleted']);
      expect(headers[0], tab.name).toBe('id');
      const v1 = V1_COLUMNS[tab.name];
      if (v1) expect(headers.slice(0, v1.length), tab.name).toEqual(v1);
    }
  });

  it('gives every enum non-empty, unique, snake_case values', () => {
    for (const tab of tabs) {
      for (const c of tab.columns.filter((x) => x.type === 'enum')) {
        expect(c.values!.length).toBeGreaterThan(0);
        expect(new Set(c.values).size).toBe(c.values!.length);
        for (const v of c.values!) expect(v).toMatch(/^[a-z0-9_]+$/);
      }
    }
  });

  it('points every ref column at a real tab with an id column', () => {
    for (const tab of tabs) {
      for (const c of tab.columns.filter((x) => x.type === 'ref')) {
        expect(c.ref, `${tab.name}.${c.name}`).toBeDefined();
        expect(headersOf(c.ref!)[0]).toBe('id');
      }
    }
  });

  it('formats ids, dates, times, grades, enums and timestamps as text', () => {
    for (const t of ['id', 'ref', 'date', 'time', 'timestamp', 'enum', 'grade', 'text'] as const) {
      expect(TEXT_TYPES.has(t)).toBe(true);
    }
    for (const t of ['int', 'number', 'bool'] as const) expect(TEXT_TYPES.has(t)).toBe(false);
  });

  it('has defaults for the settings and meta keys in SPEC.md 5.2', () => {
    expect(SETTINGS.map((s) => s.key)).toEqual([
      'load_unit',
      'route_grade_system',
      'boulder_grade_system',
      'default_floor_height_m',
      'default_rest_s',
      'habit_morning_scan',
      'habit_evening_scan',
      'habit_meditation',
    ]);
    expect(META_KEYS.map((s) => s.key)).toEqual(['schema_version', 'timezone']);
  });

  it('derives row types from the schema', () => {
    expectTypeOf<Row<'Sessions'>['session_type']>().toEqualTypeOf<
      | 'run'
      | 'trail_run'
      | 'strength'
      | 'climb_indoor'
      | 'climb_outdoor'
      | 'hangboard'
      | 'stairs'
      | 'hike'
      | 'alpine'
      | 'bike'
      | 'run_bike'
      | 'mobility'
      | 'ski'
      | 'other'
      | null
    >();
    expectTypeOf<Row<'Checkins'>['energy']>().toEqualTypeOf<number | null>();
    expectTypeOf<Row<'Sessions'>['no_watch']>().toEqualTypeOf<boolean | null>();
    expectTypeOf<Row<'WeekNotes'>>().toHaveProperty('week_start');
  });
});

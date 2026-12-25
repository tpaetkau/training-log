/**
 * The data model: the contract between the app and the coach (SPEC.md section 5).
 *
 * This file is the single source of truth. From it we generate:
 *   - the Sheet setup (tabs, headers, column formats, enum dropdowns)  -> apps-script/src/setup-plan.ts
 *   - server-side validation                                           -> shared/validate.ts
 *   - the README tab and COACH.md                                      -> shared/docs.ts, scripts/gen-docs.ts
 *
 * Changing anything here? Follow SPEC.md 5.4: bump SCHEMA_VERSION, add a migration,
 * run `npm run docs`, and tell Tyler the coach's project instructions need updating.
 * New columns go at the right-hand end of a tab, after `deleted`, never in the middle.
 */

export const SCHEMA_VERSION = 4;
export const TIMEZONE = 'America/Vancouver';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * id, ref, text, date, time, timestamp, enum, grade: stored as plain text.
 * int, number: stored as numbers. bool: stored as TRUE/FALSE.
 */
export type ColumnType =
  | 'id'
  | 'ref'
  | 'text'
  | 'date'
  | 'time'
  | 'timestamp'
  | 'enum'
  | 'grade'
  | 'int'
  | 'number'
  | 'bool';

export interface ColumnDef {
  readonly name: string;
  readonly type: ColumnType;
  readonly description: string;
  /** The app always fills this column. */
  readonly required?: boolean;
  /** Allowed values, for enum columns. */
  readonly values?: readonly string[];
  readonly unit?: string;
  readonly min?: number;
  readonly max?: number;
  /** For ref columns: the tab whose id this points to. */
  readonly ref?: string;
}

/** Who writes rows in a tab. */
export type Writer = 'setup' | 'app' | 'coach' | 'both';

export interface TabDef {
  readonly name: string;
  readonly kind: 'readme' | 'keyvalue' | 'table';
  readonly writer: Writer;
  readonly description: string;
  /** For coach-owned tabs: the only columns the app may change. */
  readonly appWritable?: readonly string[];
  readonly columns: readonly ColumnDef[];
}

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

export const SESSION_TYPES = [
  'run',
  'trail_run',
  'strength',
  'climb_indoor',
  'climb_outdoor',
  'hangboard',
  'stairs',
  'hike',
  'alpine',
  'bike',
  'run_bike',
  'mobility',
  'ski',
  'other',
] as const;

export const PLAN_STATUSES = ['planned', 'done', 'partial', 'skipped', 'not_chosen', 'moved'] as const;
export const PLAN_ITEM_TYPES = ['exercise', 'hang', 'climb', 'interval', 'note'] as const;
export const PLAN_PARTS = ['warmup', 'main', 'cooldown'] as const;
/** static: held still. dynamic: moving. */
export const STRETCH_TYPES = ['static', 'dynamic'] as const;
/** The main muscles, from head to toe. */
export const MUSCLE_GROUPS = [
  'neck',
  'shoulders',
  'chest',
  'upper_back',
  'lats',
  'lower_back',
  'abs',
  'arms',
  'forearms',
  'hip_flexors',
  'glutes',
  'adductors',
  'quads',
  'hamstrings',
  'calves',
  'shins',
  'full_body',
] as const;
/** How a strength exercise moves. Used to see what a training week leaves out. */
export const MOVEMENT_PATTERNS = [
  'squat',
  'hinge',
  'single_leg',
  'push_horizontal',
  'push_vertical',
  'pull_horizontal',
  'pull_vertical',
  'core',
  'carry',
  'grip',
  'lower_leg',
  'power',
  'isolation',
] as const;
export const MIND_KINDS = ['body_scan', 'meditation'] as const;
export const EXERCISE_MEASURES = ['reps', 'time', 'distance'] as const;
export const EXERCISE_SOURCES = ['seed', 'tyler', 'coach'] as const;
export const LOCATION_TYPES = ['gym', 'climbing_gym', 'crag', 'trail', 'stairwell', 'home', 'other'] as const;
export const SESSION_SOURCES = ['app', 'import'] as const;
export const SET_TYPES = ['warmup', 'work', 'drop', 'amrap'] as const;
export const SIDES = ['both', 'left', 'right'] as const;
export const CLIMB_DISCIPLINES = [
  'boulder',
  'top_rope',
  'lead',
  'auto_belay',
  'trad',
  'multipitch',
  'ice',
  'mixed',
  'alpine',
] as const;
export const GRADE_SYSTEMS = ['yds', 'french', 'v', 'font', 'wi', 'm', 'other', 'hex'] as const;
export const BOULDER_GRADES = ['v', 'font', 'hex'] as const;
export const ANGLES = ['slab', 'vertical', 'overhang', 'roof'] as const;
export const CLIMB_RESULTS = [
  'onsight',
  'flash',
  'send',
  'redpoint',
  'repeat',
  'top_rope_clean',
  'fall',
  'hang',
  'working',
] as const;
export const HANG_PROTOCOLS = ['max_hang', 'repeaters', 'min_edge', 'density', 'other', 'low_load'] as const;
export const FINGERS = ['four', 'front_three', 'back_three', 'front_two', 'middle_two', 'back_two'] as const;
export const COACH_STATUSES = ['preferred', 'ok', 'hold'] as const;
export const GRIPS = [
  'open_hand',
  'half_crimp',
  'full_crimp',
  'three_finger_drag',
  'pinch',
  'sloper',
  'jug',
] as const;
export const HANDS = ['both', 'left', 'right'] as const;
export const LEG_MODES = ['run', 'bike', 'hike', 'stairs', 'ski', 'other'] as const;

// ---------------------------------------------------------------------------
// Shared columns
// ---------------------------------------------------------------------------

const CREATED_AT = {
  name: 'created_at',
  type: 'timestamp',
  required: true,
  description: 'When the row was created. ISO 8601 with offset, Vancouver time, e.g. 2026-12-14T07:30:00.000-07:00.',
} as const;

const UPDATED_AT = {
  name: 'updated_at',
  type: 'timestamp',
  required: true,
  description:
    'When the row last changed, same format as created_at. Set it to the current time whenever you change the row.',
} as const;

const DELETED = {
  name: 'deleted',
  type: 'bool',
  required: true,
  description: 'TRUE means deleted: ignore the row everywhere. FALSE (or blank) means live.',
} as const;

const NOTES = { name: 'notes', type: 'text', description: 'Free-text notes.' } as const;
const ARCHIVED = {
  name: 'archived',
  type: 'bool',
  description: 'TRUE hides the row from pickers in the app. Its history stays.',
} as const;

const idCol = (description: string) => ({ name: 'id', type: 'id', required: true, description }) as const;
const APP_ID = idCol('Unique id. The app makes ULIDs (26 characters).');
const ORDER = {
  name: 'order',
  type: 'int',
  required: true,
  min: 1,
  description: 'Position within its parent, starting at 1.',
} as const;
const SESSION_ID = {
  name: 'session_id',
  type: 'ref',
  ref: 'Sessions',
  required: true,
  description: 'The session this row belongs to (Sessions.id).',
} as const;
const RPE = {
  name: 'rpe',
  type: 'int',
  min: 1,
  max: 10,
  description: 'Rating of perceived exertion, 1 (very easy) to 10 (maximal).',
} as const;
const scale5 = <const N extends string>(name: N, what: string) =>
  ({ name, type: 'int', min: 1, max: 5, description: `${what} 1 to 5; 5 is always the best state.` }) as const;
const PAIN = { name: 'pain', type: 'bool', description: 'TRUE if Tyler had pain.' } as const;
const PAIN_AREA = { name: 'pain_area', type: 'text', description: 'Where the pain was, if pain is TRUE.' } as const;
const PAIN_SCORE = {
  name: 'pain_score',
  type: 'int',
  min: 0,
  max: 10,
  description: 'Pain intensity 0 (none) to 10 (worst imaginable), if pain is TRUE.',
} as const;

// How a hang is held. Shared by logged sets, plan items and saved hang workouts.
const HOLD_NO = {
  name: 'hold_no',
  type: 'int',
  min: 1,
  description: 'Hold number on the hangboard. The coach guide lists the holds.',
} as const;
const FINGERS_USED = { name: 'fingers', type: 'enum', values: FINGERS, description: 'Fingers used.' } as const;
const FEET_ON = {
  name: 'feet_on',
  type: 'bool',
  description: 'TRUE if feet carried part of the weight, so the load was less than body weight by an unknown amount.',
} as const;
const SET_REST = {
  name: 'set_rest_s',
  type: 'number',
  unit: 's',
  min: 0,
  description: 'Rest after each set. rest_s is the rest between hangs inside a set.',
} as const;

// ---------------------------------------------------------------------------
// Tabs, in Sheet order
// ---------------------------------------------------------------------------

export const TABS = [
  {
    name: 'README',
    kind: 'readme',
    writer: 'setup',
    description:
      'This guide, then every tab and column with its type, unit and allowed values. Generated from the schema; do not edit by hand.',
    columns: [
      { name: 'section', type: 'text', description: 'guide, tab, or column.' },
      { name: 'tab', type: 'text', description: 'Tab name.' },
      { name: 'column', type: 'text', description: 'Column name.' },
      { name: 'type', type: 'text', description: 'Column type.' },
      { name: 'unit', type: 'text', description: 'Unit, if any.' },
      { name: 'allowed_values', type: 'text', description: 'Allowed values or range.' },
      { name: 'written_by', type: 'text', description: 'Who writes it.' },
      { name: 'description', type: 'text', description: 'What it means.' },
    ],
  },
  {
    name: 'Meta',
    kind: 'keyvalue',
    writer: 'setup',
    description: 'Facts about the Sheet itself: schema_version and timezone.',
    columns: [
      { name: 'key', type: 'text', required: true, description: 'Name of the fact.' },
      { name: 'value', type: 'text', description: 'Its value, as text.' },
      CREATED_AT,
      UPDATED_AT,
    ],
  },
  {
    name: 'Settings',
    kind: 'keyvalue',
    writer: 'app',
    description: "Tyler's app settings. Values are stored as text.",
    columns: [
      { name: 'key', type: 'text', required: true, description: 'Setting name.' },
      { name: 'value', type: 'text', description: 'Setting value, as text.' },
      CREATED_AT,
      UPDATED_AT,
    ],
  },
  {
    name: 'Exercises',
    kind: 'table',
    writer: 'both',
    description: 'Library of exercises and stretches.',
    columns: [
      idCol('Unique id. Seed and coach rows use readable ids such as ex-back-squat; the app uses ULIDs.'),
      { name: 'name', type: 'text', required: true, description: 'Exercise name as Tyler sees it.' },
      {
        name: 'category',
        type: 'text',
        description:
          'Free text. Seed rows use lower_body, upper_pull, upper_push, core, carry, grip, plyometric, full_body, mobility.',
      },
      { name: 'equipment', type: 'text', description: 'Free text, e.g. barbell, dumbbell, kettlebell, cable, bodyweight.' },
      {
        name: 'measure',
        type: 'enum',
        values: EXERCISE_MEASURES,
        required: true,
        description: 'What a set records: reps, time (a hold), or distance (a carry).',
      },
      { name: 'unilateral', type: 'bool', description: 'TRUE if done one side at a time; sets then record side.' },
      {
        name: 'bodyweight',
        type: 'bool',
        description: 'TRUE if body weight is the base load; load_kg is then added weight and negative means assistance.',
      },
      NOTES,
      { name: 'source', type: 'enum', values: EXERCISE_SOURCES, required: true, description: 'Who added the row.' },
      ARCHIVED,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
      { name: 'video_url', type: 'text', description: 'A video that shows the exercise. Overrides the link built into the app.' },
      {
        name: 'stretch_type',
        type: 'enum',
        values: STRETCH_TYPES,
        description: 'Marks a stretch: static is held still, dynamic is moving. Blank for every other exercise.',
      },
      { name: 'muscle_group', type: 'enum', values: MUSCLE_GROUPS, description: 'The main muscles it trains or stretches.' },
      {
        name: 'pattern',
        type: 'enum',
        values: MOVEMENT_PATTERNS,
        description: 'Movement pattern of a strength exercise. Blank for stretches. Use it with muscle_group to see what the training leaves out.',
      },
    ],
  },
  {
    name: 'Locations',
    kind: 'table',
    writer: 'app',
    description: 'Places Tyler trains. Wall and floor heights let the app estimate vertical.',
    columns: [
      APP_ID,
      { name: 'name', type: 'text', required: true, description: 'Place name.' },
      { name: 'type', type: 'enum', values: LOCATION_TYPES, required: true, description: 'Kind of place.' },
      { name: 'wall_height_m', type: 'number', unit: 'm', min: 0, description: 'Typical route height, for climbing gyms and crags.' },
      { name: 'floor_height_m', type: 'number', unit: 'm', min: 0, description: 'Height of one floor, for stairwells.' },
      { name: 'floors', type: 'int', min: 0, description: 'Number of floors, for stairwells.' },
      NOTES,
      ARCHIVED,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
      { name: 'boulder_grades', type: 'enum', values: BOULDER_GRADES, description: 'How this place grades boulders. Blank uses Settings.' },
    ],
  },
  {
    name: 'Templates',
    kind: 'table',
    writer: 'app',
    description: 'Saved workouts Tyler can start a session from.',
    columns: [
      APP_ID,
      { name: 'name', type: 'text', required: true, description: 'Template name.' },
      { name: 'session_type', type: 'enum', values: SESSION_TYPES, required: true, description: 'Session type it creates.' },
      NOTES,
      ARCHIVED,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'TemplateItems',
    kind: 'table',
    writer: 'app',
    description: 'The exercises in each template, in order.',
    columns: [
      APP_ID,
      { name: 'template_id', type: 'ref', ref: 'Templates', required: true, description: 'Templates.id.' },
      ORDER,
      { name: 'exercise_id', type: 'ref', ref: 'Exercises', required: true, description: 'Exercises.id.' },
      { name: 'sets', type: 'int', min: 0, description: 'Number of sets.' },
      { name: 'reps', type: 'int', min: 0, description: 'Reps per set.' },
      { name: 'load_kg', type: 'number', unit: 'kg', description: 'Load per set. For bodyweight moves, added weight; negative means assistance.' },
      { name: 'duration_s', type: 'number', unit: 's', min: 0, description: 'Hold time per set, for timed moves.' },
      { name: 'rest_s', type: 'number', unit: 's', min: 0, description: 'Rest between sets.' },
      NOTES,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'HangWorkouts',
    kind: 'table',
    writer: 'both',
    description: 'Saved hangboard workouts for the timer.',
    columns: [
      idCol('Unique id. Seed and coach rows use readable ids such as hw-max-hangs; the app uses ULIDs.'),
      { name: 'name', type: 'text', required: true, description: 'Workout name.' },
      { name: 'protocol', type: 'enum', values: HANG_PROTOCOLS, required: true, description: 'Hangboard protocol, copied to each logged set.' },
      { name: 'summary', type: 'text', description: 'What it is, in a sentence or two.' },
      { name: 'source', type: 'enum', values: EXERCISE_SOURCES, required: true, description: 'Who added the row.' },
      { name: 'source_note', type: 'text', description: 'Where the workout comes from.' },
      {
        name: 'coach_status',
        type: 'enum',
        values: COACH_STATUSES,
        description: 'The coach sets this: preferred (listed first), ok, or hold (the app shows coach_note and asks before it starts).',
      },
      { name: 'coach_note', type: 'text', description: 'Why, in words Tyler sees.' },
      ARCHIVED,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'HangWorkoutItems',
    kind: 'table',
    writer: 'both',
    description: 'The blocks of each hangboard workout, in order.',
    columns: [
      idCol('Unique id, e.g. hw-max-hangs-1.'),
      { name: 'workout_id', type: 'ref', ref: 'HangWorkouts', required: true, description: 'HangWorkouts.id.' },
      ORDER,
      HOLD_NO,
      { name: 'grip', type: 'enum', values: GRIPS, description: 'Grip.' },
      FINGERS_USED,
      { name: 'hands', type: 'enum', values: HANDS, description: 'Both hands, or one-arm left or right.' },
      FEET_ON,
      { name: 'added_load_kg', type: 'number', unit: 'kg', description: 'Added weight; negative means assistance.' },
      { name: 'hang_s', type: 'number', unit: 's', min: 0, required: true, description: 'Time per hang.' },
      { name: 'rest_s', type: 'number', unit: 's', min: 0, description: 'Rest between hangs inside a set.' },
      { name: 'reps', type: 'int', min: 1, description: 'Hangs per set.' },
      { name: 'sets', type: 'int', min: 1, description: 'Number of sets.' },
      SET_REST,
      { name: 'rest_after_s', type: 'number', unit: 's', min: 0, description: 'Rest before the next block.' },
      { name: 'effort', type: 'text', description: 'A short cue, e.g. "Stop 3 s before failure".' },
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'PlanSessions',
    kind: 'table',
    writer: 'coach',
    appWritable: ['status', 'session_id', 'status_note', 'updated_at'],
    description:
      'The plan: one row per planned session.',
    columns: [
      idCol('Unique id in the form plan-YYYYMMDD-N, where YYYYMMDD is week_start and N numbers the sessions in that week.'),
      { name: 'week_start', type: 'date', required: true, description: 'Monday of the plan week, YYYY-MM-DD.' },
      { name: 'date', type: 'date', required: true, description: 'Day of the session, YYYY-MM-DD.' },
      { name: 'order', type: 'int', required: true, min: 1, description: 'Order within the day, starting at 1.' },
      { name: 'session_type', type: 'enum', values: SESSION_TYPES, required: true, description: 'Type of session.' },
      { name: 'title', type: 'text', required: true, description: 'Short title Tyler sees, e.g. "Z2 trail run".' },
      { name: 'purpose', type: 'text', description: 'Why this session is in the plan, in one or two sentences.' },
      { name: 'garmin_profile', type: 'text', description: 'Garmin activity profile to record under, e.g. TRAIL-noVO2.' },
      {
        name: 'vo2max_rec',
        type: 'bool',
        description: 'TRUE if the watch should record a VO2 max estimate for this session; FALSE if not.',
      },
      { name: 'target_duration_min', type: 'number', unit: 'min', min: 0, description: 'Target duration.' },
      { name: 'target_distance_km', type: 'number', unit: 'km', min: 0, description: 'Target distance.' },
      { name: 'target_vert_m', type: 'number', unit: 'm', min: 0, description: 'Target vertical gain.' },
      { name: 'hr_ceiling_bpm', type: 'int', unit: 'bpm', min: 0, description: 'Heart-rate ceiling.' },
      { name: 'intensity', type: 'text', description: 'Intensity target in words, e.g. Z2, easy, threshold.' },
      {
        name: 'option_group',
        type: 'text',
        description: 'Same value on two rows means Tyler picks one of them (e.g. Saturday options). Blank otherwise.',
      },
      { name: 'option_label', type: 'text', description: 'A or B within an option_group.' },
      { name: 'details', type: 'text', description: 'Session description: warm-up, main set, cool-down.' },
      { name: 'coach_notes', type: 'text', description: 'Anything else the coach wants Tyler to see.' },
      {
        name: 'status',
        type: 'enum',
        values: PLAN_STATUSES,
        required: true,
        description:
          'planned (not done yet), done, partial, skipped, not_chosen (the other option was picked), moved (done on another day; see status_note). The coach writes planned; the app updates it.',
      },
      { name: 'session_id', type: 'ref', ref: 'Sessions', description: 'Sessions.id of the logged session, set by the app.' },
      { name: 'status_note', type: 'text', description: "Tyler's note on the status, e.g. why it was skipped or where it moved." },
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'PlanItems',
    kind: 'table',
    writer: 'coach',
    description: 'Prescribed sets, hangs, climbs, intervals and notes within a planned session.',
    columns: [
      idCol('Unique id in the form <plan_session_id>-N, e.g. plan-20261214-1-3.'),
      { name: 'plan_session_id', type: 'ref', ref: 'PlanSessions', required: true, description: 'PlanSessions.id.' },
      ORDER,
      { name: 'item_type', type: 'enum', values: PLAN_ITEM_TYPES, required: true, description: 'What kind of item this is.' },
      { name: 'exercise_id', type: 'ref', ref: 'Exercises', description: 'Exercises.id, for item_type exercise.' },
      { name: 'sets', type: 'int', min: 0, description: 'Number of sets.' },
      { name: 'reps', type: 'int', min: 0, description: 'Reps per set (or reps per set of hangs).' },
      { name: 'load_kg', type: 'number', unit: 'kg', description: 'Load. For bodyweight moves and hangs, added weight; negative means assistance.' },
      { name: 'rir_target', type: 'number', min: 0, description: 'Target reps in reserve.' },
      { name: 'duration_s', type: 'number', unit: 's', min: 0, description: 'Hold, hang or interval time.' },
      { name: 'rest_s', type: 'number', unit: 's', min: 0, description: 'Rest between reps or sets.' },
      { name: 'edge_mm', type: 'number', unit: 'mm', min: 0, description: 'Edge depth, for hangs.' },
      { name: 'grip', type: 'enum', values: GRIPS, description: 'Grip, for hangs.' },
      { name: 'grade_target', type: 'grade', description: 'Target grade, for climbs, e.g. 5.10a or V3.' },
      { name: 'laps', type: 'int', min: 0, description: 'Target laps, for climbs.' },
      { name: 'text', type: 'text', description: 'Instructions in words; the whole item for item_type note.' },
      CREATED_AT,
      UPDATED_AT,
      DELETED,
      HOLD_NO,
      FINGERS_USED,
      FEET_ON,
      SET_REST,
      {
        name: 'hang_workout_id',
        type: 'ref',
        ref: 'HangWorkouts',
        description: 'HangWorkouts.id, to prescribe a whole saved hangboard workout in one row.',
      },
      {
        name: 'part',
        type: 'enum',
        values: PLAN_PARTS,
        description: 'When in the session: warmup, main or cooldown. Blank means main. The app offers the stretches of each part with a timer.',
      },
      { name: 'reps_max', type: 'int', min: 0, description: 'Top of a rep range: reps 8 with reps_max 12 means 8 to 12 per set. Blank for a fixed number.' },
    ],
  },
  {
    name: 'Sessions',
    kind: 'table',
    writer: 'app',
    description: 'One row per training session Tyler logged. The detail tabs hold sets, climbs, hangs and legs.',
    columns: [
      APP_ID,
      { name: 'date', type: 'date', required: true, description: 'Day of the session, YYYY-MM-DD.' },
      { name: 'start_time', type: 'time', description: 'Start time, HH:MM 24-hour.' },
      { name: 'duration_min', type: 'number', unit: 'min', min: 0, description: 'Duration.' },
      { name: 'session_type', type: 'enum', values: SESSION_TYPES, required: true, description: 'Type of session.' },
      { name: 'title', type: 'text', description: 'Short title.' },
      { name: 'plan_session_id', type: 'ref', ref: 'PlanSessions', description: 'PlanSessions.id if logged against the plan; blank if unplanned.' },
      { name: 'location_id', type: 'ref', ref: 'Locations', description: 'Locations.id.' },
      { ...RPE, description: 'Session RPE, 1 (very easy) to 10 (maximal).' },
      scale5('feel', 'How Tyler felt,'),
      {
        name: 'no_watch',
        type: 'bool',
        description: 'TRUE if Garmin did not record the session; duration, distance and vert here are then the only record.',
      },
      { name: 'distance_km', type: 'number', unit: 'km', min: 0, description: 'Distance, entered only when no_watch is TRUE.' },
      { name: 'vert_m', type: 'number', unit: 'm', min: 0, description: 'Vertical gain, entered only when no_watch is TRUE.' },
      PAIN,
      PAIN_AREA,
      PAIN_SCORE,
      { name: 'fuel_carbs_g', type: 'number', unit: 'g', min: 0, description: 'Carbohydrate eaten during the session.' },
      { name: 'fuel_fluid_ml', type: 'number', unit: 'ml', min: 0, description: 'Fluid drunk during the session.' },
      { name: 'fuel_notes', type: 'text', description: 'Fuel products and notes.' },
      { name: 'conditions', type: 'text', description: 'Weather, snow, trail state.' },
      NOTES,
      { name: 'source', type: 'enum', values: SESSION_SOURCES, required: true, description: 'app, or import (from the old Word log).' },
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'StrengthSets',
    kind: 'table',
    writer: 'app',
    description: 'Every strength set and stretch, in any session. The authoritative record of sets, reps and load.',
    columns: [
      APP_ID,
      SESSION_ID,
      { name: 'exercise_id', type: 'ref', ref: 'Exercises', required: true, description: 'Exercises.id.' },
      { name: 'exercise_order', type: 'int', required: true, min: 1, description: 'Position of the exercise in the session, starting at 1.' },
      { name: 'set_no', type: 'int', required: true, min: 1, description: 'Set number within the exercise, starting at 1.' },
      { name: 'set_type', type: 'enum', values: SET_TYPES, description: 'warmup, work, drop or amrap.' },
      { name: 'reps', type: 'int', min: 0, description: 'Reps done.' },
      { name: 'load_kg', type: 'number', unit: 'kg', description: 'Load. For bodyweight moves, added weight; negative means assistance.' },
      { name: 'rir', type: 'number', min: 0, description: 'Reps in reserve.' },
      { name: 'duration_s', type: 'number', unit: 's', min: 0, description: 'Hold time, for timed moves.' },
      { name: 'distance_m', type: 'number', unit: 'm', min: 0, description: 'Distance, for carries.' },
      { name: 'side', type: 'enum', values: SIDES, description: 'For unilateral moves: left, right, or both.' },
      NOTES,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'ClimbEntries',
    kind: 'table',
    writer: 'app',
    description: 'Routes and problems climbed in a session.',
    columns: [
      APP_ID,
      SESSION_ID,
      ORDER,
      { name: 'discipline', type: 'enum', values: CLIMB_DISCIPLINES, required: true, description: 'Style of climbing.' },
      { name: 'route_name', type: 'text', description: 'Route or problem name, if known.' },
      { name: 'grade', type: 'grade', description: 'Grade as written, e.g. 5.10b or V4.' },
      { name: 'grade_system', type: 'enum', values: GRADE_SYSTEMS, description: 'Grading system of grade.' },
      {
        name: 'grade_index',
        type: 'number',
        description: 'Numeric difficulty for comparing grades within a discipline; higher is harder. Computed by the app.',
      },
      { name: 'angle', type: 'enum', values: ANGLES, description: 'Wall angle.' },
      { name: 'attempts', type: 'int', min: 0, description: 'Total tries in this session, including the successful one. A flash or onsight is 1.' },
      { name: 'laps', type: 'int', min: 0, description: 'Times climbed, for laps and 4x4s.' },
      { name: 'result', type: 'enum', values: CLIMB_RESULTS, description: 'Outcome.' },
      { name: 'height_m', type: 'number', unit: 'm', min: 0, description: 'Route height, usually from the location.' },
      NOTES,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
      { name: 'hold_color', type: 'text', description: 'Color of the holds or the tag.' },
      { name: 'wall', type: 'text', description: 'Wall or section of the gym.' },
      {
        name: 'first_entry_id',
        type: 'text',
        description: 'ClimbEntries.id of the first row logged for this same climb. Blank on that first row.',
      },
    ],
  },
  {
    name: 'HangSets',
    kind: 'table',
    writer: 'app',
    description: 'Hangboard sets, from the timer or typed by hand.',
    columns: [
      APP_ID,
      SESSION_ID,
      ORDER,
      { name: 'protocol', type: 'enum', values: HANG_PROTOCOLS, required: true, description: 'Hangboard protocol.' },
      { name: 'edge_mm', type: 'number', unit: 'mm', min: 0, description: 'Edge depth.' },
      { name: 'grip', type: 'enum', values: GRIPS, description: 'Grip.' },
      { name: 'hands', type: 'enum', values: HANDS, description: 'Both hands, or one-arm left or right.' },
      { name: 'added_load_kg', type: 'number', unit: 'kg', description: 'Added weight; negative means assistance.' },
      { name: 'hang_s', type: 'number', unit: 's', min: 0, description: 'Time per hang.' },
      { name: 'rest_s', type: 'number', unit: 's', min: 0, description: 'Rest between hangs.' },
      { name: 'reps', type: 'int', min: 0, description: 'Hangs per set.' },
      { name: 'sets', type: 'int', min: 0, description: 'Number of sets.' },
      RPE,
      NOTES,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
      HOLD_NO,
      FINGERS_USED,
      FEET_ON,
      SET_REST,
      {
        name: 'fail_s',
        type: 'number',
        unit: 's',
        min: 0,
        description: 'Seconds held on a hang that ended early. Blank if every hang was held.',
      },
    ],
  },
  {
    name: 'EnduranceLegs',
    kind: 'table',
    writer: 'app',
    description:
      'Legs of runs, rides, hikes, stairs and combos. A run/bike session has one leg per mode; stair repeats are one leg each.',
    columns: [
      APP_ID,
      SESSION_ID,
      ORDER,
      { name: 'mode', type: 'enum', values: LEG_MODES, required: true, description: 'Mode of this leg.' },
      { name: 'duration_min', type: 'number', unit: 'min', min: 0, description: 'Duration of the leg.' },
      { name: 'distance_km', type: 'number', unit: 'km', min: 0, description: 'Distance, entered only when the session has no_watch TRUE.' },
      {
        name: 'vert_m',
        type: 'number',
        unit: 'm',
        min: 0,
        description: 'Vertical gain. For stairs, floors x floor height when floors are given; otherwise entered only with no_watch.',
      },
      { name: 'floors', type: 'int', min: 0, description: 'Floors climbed, for stairs.' },
      { name: 'steps', type: 'int', min: 0, description: 'Steps climbed, for stairs.' },
      { name: 'pack_kg', type: 'number', unit: 'kg', min: 0, description: 'Pack weight.' },
      { name: 'terrain', type: 'text', description: 'Terrain, e.g. road, trail, technical, snow.' },
      NOTES,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'Checkins',
    kind: 'table',
    writer: 'app',
    description: "Tyler's daily check-in: one live row per date. All 1-5 scales have 5 as the best state.",
    columns: [
      APP_ID,
      { name: 'date', type: 'date', required: true, description: 'Day of the check-in, YYYY-MM-DD.' },
      scale5('sleep_quality', 'Sleep quality last night,'),
      scale5('energy', 'Energy,'),
      scale5('soreness', 'Soreness (5 means none),'),
      { name: 'soreness_area', type: 'text', description: 'Where Tyler is sore.' },
      scale5('stress', 'Life stress (5 means none),'),
      scale5('motivation', 'Motivation to train,'),
      { name: 'illness', type: 'bool', description: 'TRUE if Tyler is ill.' },
      { name: 'alcohol_drinks', type: 'number', min: 0, description: 'Drinks of alcohol last night.' },
      PAIN,
      PAIN_AREA,
      PAIN_SCORE,
      NOTES,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'Mindfulness',
    kind: 'table',
    writer: 'app',
    description: 'Body scans and meditations: one row each time.',
    columns: [
      APP_ID,
      { name: 'date', type: 'date', required: true, description: 'The day it counts for, YYYY-MM-DD. An evening scan after midnight counts for the day before.' },
      { name: 'start_time', type: 'time', description: 'Start time, HH:MM 24-hour.' },
      { name: 'kind', type: 'enum', values: MIND_KINDS, required: true, description: 'body_scan (standing, releasing tension from head to toe, with a little mobility) or meditation.' },
      { name: 'title', type: 'text', required: true, description: 'What it was, e.g. "Evening body scan".' },
      { name: 'program', type: 'text', description: "The app's name for the recording. Blank if Tyler did it without the app." },
      { name: 'planned_min', type: 'number', unit: 'min', min: 0, description: 'Length he chose.' },
      { name: 'done_min', type: 'number', unit: 'min', min: 0, description: 'Minutes he did.' },
      { name: 'completed', type: 'bool', description: 'TRUE if he did at least 80% of it.' },
      scale5('calm_before', 'How calm he felt before,'),
      scale5('calm_after', 'How calm he felt after,'),
      NOTES,
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
  {
    name: 'WeekNotes',
    kind: 'table',
    writer: 'app',
    description: "Tyler's note to the coach for a week: travel, work stress, anything else.",
    columns: [
      APP_ID,
      { name: 'week_start', type: 'date', required: true, description: 'Monday of the week, YYYY-MM-DD.' },
      { name: 'note', type: 'text', description: 'The note.' },
      CREATED_AT,
      UPDATED_AT,
      DELETED,
    ],
  },
] as const satisfies readonly TabDef[];

// ---------------------------------------------------------------------------
// Key/value contents
// ---------------------------------------------------------------------------

export interface KeyDef {
  readonly key: string;
  readonly default: string;
  readonly description: string;
  readonly values?: readonly string[];
  readonly numeric?: { readonly min: number; readonly max: number; readonly integer?: boolean };
}

export const META_KEYS = [
  { key: 'schema_version', default: String(SCHEMA_VERSION), description: 'Version of this data model.' },
  { key: 'timezone', default: TIMEZONE, description: 'Time zone for every date, time and timestamp.' },
] as const satisfies readonly KeyDef[];

export const SETTINGS = [
  { key: 'load_unit', default: 'lb', values: ['kg', 'lb'], description: 'Unit the app shows loads in. Storage is always kg.' },
  { key: 'route_grade_system', default: 'yds', values: ['yds', 'french'], description: 'Grade system for routes.' },
  { key: 'boulder_grade_system', default: 'v', values: ['v', 'font'], description: 'Grade system for boulders.' },
  {
    key: 'default_floor_height_m',
    default: '3',
    numeric: { min: 1, max: 10 },
    description: 'Floor height used for stairs when the location has none.',
  },
  {
    key: 'default_rest_s',
    default: '120',
    numeric: { min: 0, max: 1800, integer: true },
    description: 'Default rest timer between sets.',
  },
  { key: 'habit_morning_scan', default: 'on', values: ['on', 'off'], description: 'Whether a morning body scan is a daily habit.' },
  { key: 'habit_evening_scan', default: 'on', values: ['on', 'off'], description: 'Whether an evening body scan is a daily habit.' },
  { key: 'habit_meditation', default: 'on', values: ['on', 'off'], description: 'Whether meditation is a daily habit.' },
] as const satisfies readonly KeyDef[];

// ---------------------------------------------------------------------------
// Derived types and lookups
// ---------------------------------------------------------------------------

export type Tabs = typeof TABS;
export type AnyTab = Tabs[number];
export type TabName = AnyTab['name'];
export type DataTabName = Extract<AnyTab, { kind: 'table' }>['name'];
export type TabByName<N extends TabName> = Extract<AnyTab, { name: N }>;
export type ColumnOf<N extends TabName> = TabByName<N>['columns'][number];
export type ColumnName<N extends TabName> = ColumnOf<N>['name'];

type ValueOf<C> = C extends { type: 'enum'; values: readonly (infer V)[] }
  ? V
  : C extends { type: 'int' | 'number' }
    ? number
    : C extends { type: 'bool' }
      ? boolean
      : string;

/** A row as the app sees it. null means blank (not recorded). */
export type Row<N extends TabName> = { [C in ColumnOf<N> as C['name']]: ValueOf<C> | null };

export type SettingKey = (typeof SETTINGS)[number]['key'];

/** Column types stored as plain text in the Sheet. */
export const TEXT_TYPES: ReadonlySet<ColumnType> = new Set(['id', 'ref', 'text', 'date', 'time', 'timestamp', 'enum', 'grade']);

export function getTab(name: string): TabDef {
  const tab = (TABS as readonly TabDef[]).find((t) => t.name === name);
  if (!tab) throw new Error(`Unknown tab: ${name}`);
  return tab;
}

export function headersOf(name: string): string[] {
  return getTab(name).columns.map((c) => c.name);
}

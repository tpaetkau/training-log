/**
 * Seed library (SPEC.md 4.6). Readable ids so the coach can reference them in plans.
 * Tyler can archive anything he doesn't use.
 */

import type { MOVEMENT_PATTERNS, MUSCLE_GROUPS, STRETCH_TYPES } from './schema';

type Measure = 'reps' | 'time' | 'distance';
type StretchType = (typeof STRETCH_TYPES)[number];
type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
type Pattern = (typeof MOVEMENT_PATTERNS)[number];

export interface SeedExercise {
  id: string;
  name: string;
  category: string;
  equipment: string;
  measure: Measure;
  unilateral: boolean;
  bodyweight: boolean;
  notes: string;
  /** Blank for anything that isn't a stretch. */
  stretch_type: StretchType | null;
  muscle_group: MuscleGroup;
  /** Blank for stretches. */
  pattern: Pattern | null;
}

// [id suffix, name, category, equipment, measure, unilateral, bodyweight, notes]
type Tuple = [string, string, string, string, Measure, boolean, boolean, string?];

const T = true;
const F = false;

const LIST: Tuple[] = [
  // Lower body
  ['back-squat', 'Back squat', 'lower_body', 'barbell', 'reps', F, F],
  ['front-squat', 'Front squat', 'lower_body', 'barbell', 'reps', F, F],
  ['goblet-squat', 'Goblet squat', 'lower_body', 'kettlebell', 'reps', F, F],
  ['deadlift', 'Deadlift', 'lower_body', 'barbell', 'reps', F, F],
  ['trap-bar-deadlift', 'Trap bar deadlift', 'lower_body', 'trap bar', 'reps', F, F],
  ['romanian-deadlift', 'Romanian deadlift', 'lower_body', 'barbell', 'reps', F, F],
  ['single-leg-rdl', 'Single-leg Romanian deadlift', 'lower_body', 'dumbbell', 'reps', T, F],
  ['bulgarian-split-squat', 'Bulgarian split squat', 'lower_body', 'dumbbell', 'reps', T, F],
  ['step-up', 'Step-up', 'lower_body', 'dumbbell', 'reps', T, F, 'Note box height.'],
  ['reverse-lunge', 'Reverse lunge', 'lower_body', 'dumbbell', 'reps', T, F],
  ['lateral-lunge', 'Lateral lunge', 'lower_body', 'dumbbell', 'reps', T, F],
  ['eccentric-step-down', 'Eccentric step-down', 'lower_body', 'box', 'reps', T, T, 'Slow lowering off a box.'],
  ['hip-thrust', 'Hip thrust', 'lower_body', 'barbell', 'reps', F, F],
  ['nordic-curl', 'Nordic hamstring curl', 'lower_body', 'bodyweight', 'reps', F, T],
  ['leg-press', 'Leg press', 'lower_body', 'machine', 'reps', F, F],
  ['single-leg-calf-raise', 'Single-leg calf raise', 'lower_body', 'dumbbell', 'reps', T, T],
  ['seated-calf-raise', 'Seated calf raise', 'lower_body', 'machine', 'reps', F, F],
  ['tibialis-raise', 'Tibialis raise', 'lower_body', 'bodyweight', 'reps', F, T],
  ['box-jump', 'Box jump', 'plyometric', 'box', 'reps', F, T],
  ['pogo-hops', 'Pogo hops', 'plyometric', 'bodyweight', 'reps', F, T],
  // Upper pull
  ['pull-up', 'Pull-up', 'upper_pull', 'pull-up bar', 'reps', F, T],
  ['chin-up', 'Chin-up', 'upper_pull', 'pull-up bar', 'reps', F, T],
  ['lock-off', 'Lock-off hold', 'upper_pull', 'pull-up bar', 'time', F, T, 'Note the elbow angle.'],
  ['scap-pull-up', 'Scapular pull-up', 'upper_pull', 'pull-up bar', 'reps', F, T],
  ['inverted-row', 'Inverted row', 'upper_pull', 'rings', 'reps', F, T],
  ['one-arm-db-row', 'One-arm dumbbell row', 'upper_pull', 'dumbbell', 'reps', T, F],
  ['barbell-row', 'Barbell row', 'upper_pull', 'barbell', 'reps', F, F],
  ['lat-pulldown', 'Lat pulldown', 'upper_pull', 'cable', 'reps', F, F],
  ['face-pull', 'Face pull', 'upper_pull', 'cable', 'reps', F, F],
  // Upper push
  ['push-up', 'Push-up', 'upper_push', 'bodyweight', 'reps', F, T],
  ['bench-press', 'Bench press', 'upper_push', 'barbell', 'reps', F, F],
  ['overhead-press', 'Overhead press', 'upper_push', 'barbell', 'reps', F, F],
  ['db-shoulder-press', 'Dumbbell shoulder press', 'upper_push', 'dumbbell', 'reps', F, F],
  ['dip', 'Dip', 'upper_push', 'dip bars', 'reps', F, T],
  ['landmine-press', 'Half-kneeling landmine press', 'upper_push', 'barbell', 'reps', T, F],
  ['turkish-get-up', 'Turkish get-up', 'full_body', 'kettlebell', 'reps', T, F],
  // Core
  ['plank', 'Plank', 'core', 'bodyweight', 'time', F, T],
  ['side-plank', 'Side plank', 'core', 'bodyweight', 'time', T, T],
  ['copenhagen-plank', 'Copenhagen plank', 'core', 'bench', 'time', T, T],
  ['dead-bug', 'Dead bug', 'core', 'bodyweight', 'reps', F, T],
  ['bird-dog', 'Bird dog', 'core', 'bodyweight', 'reps', T, T],
  ['hollow-hold', 'Hollow body hold', 'core', 'bodyweight', 'time', F, T],
  ['hanging-knee-raise', 'Hanging knee raise', 'core', 'pull-up bar', 'reps', F, T],
  ['hanging-leg-raise', 'Hanging leg raise', 'core', 'pull-up bar', 'reps', F, T],
  ['toes-to-bar', 'Toes to bar', 'core', 'pull-up bar', 'reps', F, T],
  ['front-lever', 'Front lever progression', 'core', 'pull-up bar', 'time', F, T, 'Note the progression, e.g. tuck or straddle.'],
  ['ab-wheel', 'Ab wheel rollout', 'core', 'ab wheel', 'reps', F, T],
  ['pallof-press', 'Pallof press', 'core', 'cable', 'reps', T, F],
  ['back-extension', 'Back extension', 'core', 'bench', 'reps', F, T],
  // Carries
  ['farmer-carry', 'Farmer carry', 'carry', 'dumbbell', 'distance', F, F, 'Load is per hand.'],
  ['suitcase-carry', 'Suitcase carry', 'carry', 'kettlebell', 'distance', T, F],
  // Grip
  ['dead-hang', 'Dead hang', 'grip', 'pull-up bar', 'time', F, T],
  ['pinch-block', 'Pinch block hold', 'grip', 'pinch block', 'time', T, F],
  ['no-hang-lift', 'No-hang edge lift', 'grip', 'lifting edge', 'time', T, F, 'Note edge depth.'],
  ['wrist-curl', 'Wrist curl', 'grip', 'dumbbell', 'reps', F, F],
  ['reverse-wrist-curl', 'Reverse wrist curl', 'grip', 'dumbbell', 'reps', F, F],
  ['finger-curl', 'Finger curl', 'grip', 'barbell', 'reps', F, F],
  ['wrist-roller', 'Wrist roller', 'grip', 'wrist roller', 'reps', F, F],
  ['finger-extension', 'Finger extension (band)', 'grip', 'band', 'reps', F, F],
  ['rice-bucket', 'Rice bucket', 'grip', 'rice bucket', 'time', F, F],
];

// [id suffix, name, muscle group, type, one side at a time, measure, equipment]
type StretchTuple = [string, string, MuscleGroup, StretchType, boolean, Measure?, string?];

/** Stretches, from head to toe. Ids stay as they are: logs and plans point to them. */
const STRETCHES: StretchTuple[] = [
  ['neck-side-stretch', 'Neck side stretch', 'neck', 'static', T],
  ['cross-body-shoulder-stretch', 'Cross-body shoulder stretch', 'shoulders', 'static', T],
  ['arm-circles', 'Arm circles', 'shoulders', 'dynamic', F],
  ['shoulder-dislocate', 'Band shoulder dislocate', 'shoulders', 'dynamic', F, 'reps', 'band'],
  ['wall-slide', 'Wall slide', 'shoulders', 'dynamic', F, 'reps'],
  ['doorway-chest-stretch', 'Doorway chest stretch', 'chest', 'static', F, 'time', 'doorway'],
  ['thread-the-needle', 'Thread the needle', 'upper_back', 'static', T],
  ['open-book', 'Thoracic open book', 'upper_back', 'dynamic', T, 'reps'],
  ['puppy-pose', 'Puppy pose', 'lats', 'static', F],
  ['childs-pose', "Child's pose", 'lower_back', 'static', F],
  ['knee-to-chest', 'Knee to chest', 'lower_back', 'static', T],
  ['supine-twist', 'Lying spinal twist', 'lower_back', 'static', T],
  ['cat-cow', 'Cat-cow', 'lower_back', 'dynamic', F, 'reps'],
  ['cobra', 'Cobra stretch', 'abs', 'static', F],
  ['side-bend', 'Standing side bend', 'abs', 'static', T],
  ['triceps-stretch', 'Overhead triceps stretch', 'arms', 'static', T],
  ['hands-behind-back', 'Hands-behind-back stretch', 'arms', 'static', F],
  ['wrist-flexor-stretch', 'Wrist flexor stretch', 'forearms', 'static', T],
  ['wrist-extensor-stretch', 'Wrist extensor stretch', 'forearms', 'static', T],
  ['hip-flexor-stretch', 'Half-kneeling hip flexor stretch', 'hip_flexors', 'static', T],
  ['lizard-stretch', 'Lizard stretch', 'hip_flexors', 'static', T],
  ['figure-four', 'Seated figure four', 'glutes', 'static', T, 'time', 'bench'],
  ['pigeon', 'Pigeon stretch', 'glutes', 'static', T],
  ['hip-90-90', '90/90 hip switch', 'glutes', 'dynamic', F, 'reps'],
  ['butterfly-stretch', 'Butterfly stretch', 'adductors', 'static', F],
  ['frog-stretch', 'Frog stretch', 'adductors', 'static', F],
  ['deep-squat-hold', 'Deep squat hold', 'adductors', 'static', F],
  ['side-lunge-stretch', 'Side lunge stretch', 'adductors', 'static', T],
  ['side-leg-swings', 'Leg swings, side to side', 'adductors', 'dynamic', T],
  ['quad-stretch', 'Standing quad stretch', 'quads', 'static', T],
  ['couch-stretch', 'Couch stretch', 'quads', 'static', T],
  ['hamstring-stretch', 'Hamstring stretch', 'hamstrings', 'static', T],
  ['seated-forward-fold', 'Seated forward fold', 'hamstrings', 'static', F],
  ['leg-swings', 'Leg swings, front to back', 'hamstrings', 'dynamic', T],
  ['inchworm', 'Inchworm', 'hamstrings', 'dynamic', F],
  ['calf-stretch', 'Calf stretch', 'calves', 'static', T],
  ['soleus-stretch', 'Bent-knee calf stretch', 'calves', 'static', T],
  ['knee-to-wall', 'Knee-to-wall ankle mobility', 'calves', 'dynamic', T, 'reps'],
  ['downward-dog-pedal', 'Downward dog, pedalling', 'calves', 'dynamic', F],
  ['shin-stretch', 'Kneeling shin stretch', 'shins', 'static', F],
  ['ankle-circles', 'Ankle circles', 'shins', 'dynamic', T],
  ['worlds-greatest-stretch', "World's greatest stretch", 'full_body', 'dynamic', T, 'reps'],
];

/** What each strength exercise trains, by movement pattern and main muscle. */
const TRAINS: Partial<Record<Pattern, Partial<Record<MuscleGroup, string>>>> = {
  squat: { quads: 'back-squat front-squat goblet-squat leg-press' },
  hinge: { glutes: 'deadlift trap-bar-deadlift hip-thrust', hamstrings: 'romanian-deadlift single-leg-rdl', lower_back: 'back-extension' },
  single_leg: { quads: 'bulgarian-split-squat step-up reverse-lunge eccentric-step-down', adductors: 'lateral-lunge' },
  push_horizontal: { chest: 'push-up bench-press' },
  push_vertical: { shoulders: 'overhead-press db-shoulder-press landmine-press', chest: 'dip' },
  pull_horizontal: { upper_back: 'inverted-row one-arm-db-row barbell-row face-pull' },
  pull_vertical: { lats: 'pull-up chin-up lock-off lat-pulldown', upper_back: 'scap-pull-up' },
  core: {
    abs: 'plank side-plank dead-bug hollow-hold hanging-knee-raise hanging-leg-raise toes-to-bar front-lever ab-wheel pallof-press',
    adductors: 'copenhagen-plank',
    lower_back: 'bird-dog',
    full_body: 'turkish-get-up',
  },
  carry: { forearms: 'farmer-carry', abs: 'suitcase-carry' },
  grip: { forearms: 'dead-hang pinch-block no-hang-lift wrist-curl reverse-wrist-curl finger-curl wrist-roller finger-extension rice-bucket' },
  lower_leg: { calves: 'single-leg-calf-raise seated-calf-raise', shins: 'tibialis-raise' },
  power: { quads: 'box-jump', calves: 'pogo-hops' },
  isolation: { hamstrings: 'nordic-curl' },
};
const FACTS = new Map(
  (Object.keys(TRAINS) as Pattern[]).flatMap((pattern) =>
    (Object.keys(TRAINS[pattern]!) as MuscleGroup[]).flatMap((muscle_group) => TRAINS[pattern]![muscle_group]!.split(' ').map((slug) => [slug, { pattern, muscle_group }] as const)),
  ),
);

export const SEED_STRETCHES: readonly SeedExercise[] = STRETCHES.map(([slug, name, muscle_group, stretch_type, unilateral, measure, equipment]) => ({
  id: `ex-${slug}`,
  name,
  category: 'mobility',
  equipment: equipment ?? 'bodyweight',
  measure: measure ?? 'time',
  unilateral,
  bodyweight: false,
  notes: '',
  stretch_type,
  muscle_group,
  pattern: null,
}));

export const SEED_EXERCISES: readonly SeedExercise[] = [
  ...LIST.map(([slug, name, category, equipment, measure, unilateral, bodyweight, notes]) => ({
    id: `ex-${slug}`,
    name,
    category,
    equipment,
    measure,
    unilateral,
    bodyweight,
    notes: notes ?? '',
    stretch_type: null,
    ...FACTS.get(slug)!,
  })),
  ...SEED_STRETCHES,
];

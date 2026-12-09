/**
 * Seed library (SPEC.md 4.6). Readable ids so the coach can reference them in plans.
 * Tyler can archive anything he doesn't use.
 */

type Measure = 'reps' | 'time' | 'distance';

export interface SeedExercise {
  id: string;
  name: string;
  category: string;
  equipment: string;
  measure: Measure;
  unilateral: boolean;
  bodyweight: boolean;
  notes: string;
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
  // Mobility
  ['couch-stretch', 'Couch stretch', 'mobility', 'bodyweight', 'time', T, F],
  ['pigeon', 'Pigeon stretch', 'mobility', 'bodyweight', 'time', T, F],
  ['hip-90-90', '90/90 hip switch', 'mobility', 'bodyweight', 'reps', F, F],
  ['frog-stretch', 'Frog stretch', 'mobility', 'bodyweight', 'time', F, F],
  ['deep-squat-hold', 'Deep squat hold', 'mobility', 'bodyweight', 'time', F, F],
  ['knee-to-wall', 'Knee-to-wall ankle mobility', 'mobility', 'bodyweight', 'reps', T, F],
  ['calf-stretch', 'Calf stretch', 'mobility', 'bodyweight', 'time', T, F],
  ['hamstring-stretch', 'Hamstring stretch', 'mobility', 'bodyweight', 'time', T, F],
  ['open-book', 'Thoracic open book', 'mobility', 'bodyweight', 'reps', T, F],
  ['shoulder-dislocate', 'Band shoulder dislocate', 'mobility', 'band', 'reps', F, F],
  ['cat-cow', 'Cat-cow', 'mobility', 'bodyweight', 'reps', F, F],
  ['worlds-greatest-stretch', "World's greatest stretch", 'mobility', 'bodyweight', 'reps', T, F],
  ['wall-slide', 'Wall slide', 'mobility', 'bodyweight', 'reps', F, F],
];

export const SEED_EXERCISES: readonly SeedExercise[] = LIST.map(
  ([slug, name, category, equipment, measure, unilateral, bodyweight, notes]) => ({
    id: `ex-${slug}`,
    name,
    category,
    equipment,
    measure,
    unilateral,
    bodyweight,
    notes: notes ?? '',
  }),
);

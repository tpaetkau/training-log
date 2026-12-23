/** Saved workouts (the Templates tab): their lines, and turning a logged session into one. */
import type { Row } from '../../../shared/schema';
import type { PlanItem } from './plan';
import { blankRow } from './rows';
import { groupSets, type StrengthSet } from './sets';
import { ulid } from './ulid';

export type Workout = Row<'Templates'>;
export type WorkoutLine = Row<'TemplateItems'>;

export const byOrder = (a: { order: number | null }, b: { order: number | null }) => (a.order ?? 99) - (b.order ?? 99);

/** Lines in the shape of plan items, so the loggers treat a saved workout like the coach's plan. */
export function asTargets(lines: readonly WorkoutLine[]): PlanItem[] {
  return [...lines].sort(byOrder).map((l) => ({
    ...blankRow('PlanItems'),
    id: l.id,
    order: l.order,
    item_type: 'exercise' as const,
    exercise_id: l.exercise_id,
    sets: l.sets,
    reps: l.reps,
    load_kg: l.load_kg,
    duration_s: l.duration_s,
    rest_s: l.rest_s,
    text: l.notes,
  }));
}

export function newLine(exerciseId: string, order: number, from: Partial<WorkoutLine> = {}): WorkoutLine {
  return { ...blankRow('TemplateItems'), sets: 3, ...from, id: ulid(), exercise_id: exerciseId, order };
}

export const renumber = (lines: readonly WorkoutLine[]): WorkoutLine[] => lines.map((l, i) => (l.order === i + 1 ? l : { ...l, order: i + 1 }));

/** One line per exercise: its work sets, with the reps and load of the first one. Warm-ups are left out. */
export function linesFrom(sets: readonly StrengthSet[]): WorkoutLine[] {
  return groupSets(sets).map((g, i) => {
    const work = g.sets.filter((s) => s.set_type !== 'warmup');
    const used = work.length ? work : g.sets;
    // Left and right logged apart are one set of both sides.
    const right = used.filter((s) => s.side === 'right').length;
    const first = used[0]!;
    return newLine(g.exerciseId, i + 1, { sets: used.length - Math.min(right, used.filter((s) => s.side === 'left').length), reps: first.reps, load_kg: first.load_kg, duration_s: first.duration_s });
  });
}

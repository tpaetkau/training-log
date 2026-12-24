/** Strength sets: grouping, numbering, wording, and what to suggest next. */
import type { Row } from '../../../shared/schema';
import { showLoad, type LoadUnit } from '../../../shared/units';
import { blankRow } from './rows';

export type StrengthSet = Row<'StrengthSets'>;
export type Exercise = Row<'Exercises'>;

export interface Group {
  exerciseId: string;
  sets: StrengthSet[];
}

export const SET_TYPE_LABEL = { work: 'Work', warmup: 'Warm-up', drop: 'Drop', amrap: 'AMRAP' } as const;

/** Rows as cards on screen: one per exercise, in order. The same exercise may come up twice. */
export function groupSets(rows: readonly StrengthSet[]): Group[] {
  const sorted = [...rows].sort((a, b) => a.exercise_order! - b.exercise_order! || a.set_no! - b.set_no!);
  const groups: Group[] = [];
  let last: string | null = null;
  for (const row of sorted) {
    const key = `${row.exercise_order}/${row.exercise_id}`;
    if (key !== last) groups.push({ exerciseId: row.exercise_id!, sets: [] });
    last = key;
    groups[groups.length - 1]!.sets.push(row);
  }
  return groups;
}

/** Cards back to rows, numbered from 1. Untouched rows stay the same objects. */
export function ungroup(groups: readonly Group[]): StrengthSet[] {
  return groups
    .filter((g) => g.sets.length)
    .flatMap((g, i) =>
      g.sets.map((s, j) => (s.exercise_order === i + 1 && s.set_no === j + 1 ? s : { ...s, exercise_order: i + 1, set_no: j + 1 })),
    );
}

function amount(set: StrengthSet, exercise: Exercise | undefined): string {
  // A coach may ask for seconds where reps are usual, and the other way round.
  if (set.duration_s !== null && set.reps === null && exercise?.measure === 'reps') return `${set.duration_s} s`;
  if (set.reps !== null && set.duration_s === null && exercise?.measure === 'time') return `${set.reps} reps`;
  if (exercise?.measure === 'time') return set.duration_s === null ? '? s' : `${set.duration_s} s`;
  if (exercise?.measure === 'distance') return set.distance_m === null ? '? m' : `${set.distance_m} m`;
  return set.reps === null ? '?' : String(set.reps);
}

function load(set: StrengthSet, exercise: Exercise | undefined, unit: LoadUnit): string {
  if (set.load_kg === null || (set.load_kg === 0 && exercise?.bodyweight)) return '';
  const n = showLoad(set.load_kg, unit);
  return ` @ ${exercise?.bodyweight && n > 0 ? '+' : ''}${n} ${unit}`;
}

/** One set, e.g. "5 @ 185 lb, RIR 2, warm-up". */
export function describeSet(set: StrengthSet, exercise: Exercise | undefined, unit: LoadUnit): string {
  const what = amount(set, exercise) + load(set, exercise, unit);
  return [
    /^\d+$/.test(what) ? `${what} reps` : what,
    set.rir === null ? null : `RIR ${set.rir}`,
    set.set_type && set.set_type !== 'work' ? SET_TYPE_LABEL[set.set_type].replace(/^[WD]/, (c) => c.toLowerCase()) : null,
    set.side && set.side !== 'both' ? set.side : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** A whole exercise, e.g. "3 x 5 @ 80 kg, RIR 2". Warm-ups are left out unless there is nothing else. */
export function describeSets(sets: readonly StrengthSet[], exercise: Exercise | undefined, unit: LoadUnit): string {
  const work = sets.filter((s) => s.set_type !== 'warmup');
  const all = work.length ? work : [...sets];
  const left = all.filter((s) => s.side === 'left');
  const eachSide = left.length > 0 && left.length * 2 === all.length && all.filter((s) => s.side === 'right').length === left.length;
  const shown = eachSide ? left : all;
  if (!shown.length) return '';

  const loads = shown.map((s) => load(s, exercise, unit));
  const amounts = shown.map((s) => amount(s, exercise));
  const same = (list: string[]) => list.every((x) => x === list[0]);
  let text: string;
  if (same(loads) && same(amounts)) text = `${shown.length} x ${amounts[0]}${loads[0]}`;
  else if (same(loads)) text = `${amounts.join(', ')}${loads[0]}`;
  else text = shown.map((_, i) => amounts[i]! + loads[i]!).join(', ');
  const rir = shown[shown.length - 1]!.rir;
  return text + (eachSide ? ' each side' : '') + (rir === null ? '' : `, RIR ${rir}`);
}

/** The next set, filled in from the one before: the last set today, or else the first one last time. */
export function nextSet(exercise: Exercise | undefined, exerciseId: string, today: readonly StrengthSet[], lastTime: readonly StrengthSet[]): StrengthSet {
  const from = today[today.length - 1] ?? lastTime.find((s) => s.set_type !== 'warmup') ?? lastTime[0];
  const next: StrengthSet = {
    ...blankRow('StrengthSets'),
    exercise_id: exerciseId,
    set_type: from?.set_type ?? 'work',
    reps: from?.reps ?? null,
    load_kg: from?.load_kg ?? null,
    duration_s: from?.duration_s ?? null,
    distance_m: from?.distance_m ?? null,
    side: exercise?.unilateral ? (from?.side ?? 'both') : null,
  };
  // One side done, so the other comes next.
  if (today.length && next.side === 'left') next.side = 'right';
  else if (today.length && next.side === 'right') next.side = 'left';
  return next;
}

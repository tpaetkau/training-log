/** The coach's plan: wording, the Saturday choice, what status a logged session earns, and prefilled rows. */
import type { AnyRow, Children } from '../../../shared/api';
import { gradeIndex, gradesOf, type GradeSystem } from '../../../shared/grades';
import type { Row } from '../../../shared/schema';
import { showLoad, type LoadUnit } from '../../../shared/units';
import { withGrade, type Climb } from './climbs';
import { showDate } from './clock';
import { GRIP_LABEL, type Hang } from './hangs';
import { blankRow } from './rows';
import type { Exercise, StrengthSet } from './sets';

export type PlanSession = Row<'PlanSessions'>;
export type PlanItem = Row<'PlanItems'>;
export type PlanStatus = NonNullable<PlanSession['status']>;

/** The only columns the app may change on a plan row (SPEC.md 5.3). */
export type PlanChange = Pick<PlanSession, 'status' | 'session_id' | 'status_note'>;

export const STATUS_LABEL: Record<PlanStatus, string> = {
  planned: 'Planned',
  done: 'Done',
  partial: 'Partly done',
  skipped: 'Skipped',
  not_chosen: 'Not chosen',
  moved: 'Moved',
};

export const byPlanOrder = (a: PlanSession, b: PlanSession) =>
  a.date!.localeCompare(b.date!) || (a.order ?? 99) - (b.order ?? 99) || String(a.option_label ?? '').localeCompare(String(b.option_label ?? ''));

/** Targets as short facts, e.g. ["60 min", "12 km", "HR under 145"]. */
export function targets(p: PlanSession): string[] {
  return [
    p.target_duration_min === null ? null : `${p.target_duration_min} min`,
    p.target_distance_km === null ? null : `${p.target_distance_km} km`,
    p.target_vert_m === null ? null : `${p.target_vert_m} m up`,
    p.intensity,
    p.hr_ceiling_bpm === null ? null : `HR under ${p.hr_ceiling_bpm}`,
  ].filter((t): t is string => !!t);
}

/** e.g. "Record as TRAIL-noVO2, VO2 max off". */
export function watchLine(p: PlanSession): string | null {
  const vo2 = p.vo2max_rec === null ? null : `VO2 max ${p.vo2max_rec ? 'on' : 'off'}`;
  return p.garmin_profile ? [`Record as ${p.garmin_profile}`, vo2].filter(Boolean).join(', ') : vo2;
}

const minutes = (s: number) => (s >= 120 && s % 60 === 0 ? `${s / 60} min` : `${s} s`);

/** One prescribed item in words. The exercise name is left out: the card or line shows it already. */
export function describeItem(item: PlanItem, exercise: Exercise | undefined, unit: LoadUnit): string {
  const signed = exercise?.bodyweight || item.item_type === 'hang';
  const load = item.load_kg === null || (signed && item.load_kg === 0) ? null : showLoad(item.load_kg, unit);
  const each =
    item.duration_s !== null
      ? `${item.item_type === 'hang' && item.reps !== null && item.reps > 1 ? `${item.reps} x ` : ''}${minutes(item.duration_s)}`
      : item.reps !== null
        ? `${item.reps}${item.reps_max !== null && item.reps_max > item.reps ? `-${item.reps_max}` : ''}`
        : null;
  const count = item.item_type === 'interval' ? (item.sets ?? item.reps) : item.sets;
  const work = [count === null ? null : each ? `${count} x ${each}` : `${count} ${count === 1 ? 'set' : 'sets'}`, count === null ? each : null].filter(Boolean).join('');
  const hold = [item.edge_mm === null ? null : `${item.edge_mm} mm`, item.grip ? GRIP_LABEL[item.grip].toLowerCase() : null].filter(Boolean).join(' ');
  const sides = work && exercise?.stretch_type && exercise.unilateral ? ' each side' : '';
  return [
    item.item_type === 'climb' ? item.grade_target : null,
    item.item_type === 'climb' && item.laps !== null ? `${item.laps} ${item.laps === 1 ? 'lap' : 'laps'}` : null,
    (work + sides + (load === null ? '' : ` @ ${signed && load > 0 ? '+' : ''}${load} ${unit}`)).trim() || null,
    hold || null,
    item.rir_target === null ? null : `RIR ${item.rir_target}`,
    item.rest_s === null ? null : `rest ${minutes(item.rest_s)}`,
  ]
    .filter(Boolean)
    .join(', ');
}

// ---------------------------------------------------------------------------
// Options and status
// ---------------------------------------------------------------------------

/** Plan rows of a day as blocks: a single session, or the options to pick from. */
export function blocks(rows: readonly PlanSession[]): PlanSession[][] {
  const out: PlanSession[][] = [];
  for (const row of [...rows].sort(byPlanOrder)) {
    const mates = row.option_group ? out.find((b) => b[0]!.option_group === row.option_group) : undefined;
    if (mates) mates.push(row);
    else out.push([row]);
  }
  return out;
}

/** Either side may hold the link: the session points at the plan, and the plan at the session. */
export const linked = (p: PlanSession, s: Row<'Sessions'>) => s.plan_session_id === p.id || p.session_id === s.id;

/** The option Tyler picked, or null while the choice is open. */
export function chosen(options: readonly PlanSession[]): PlanSession | null {
  if (options.length < 2) return options[0] ?? null;
  const open = options.filter((o) => o.status !== 'not_chosen');
  return open.length === 1 ? open[0]! : (open.find((o) => o.status !== 'planned') ?? null);
}

/** Status changes that make one option the chosen one. Sessions already acted on are left alone. */
export function choose(options: readonly PlanSession[], id: string): Array<{ row: PlanSession; status: PlanStatus }> {
  return options
    .map((row): { row: PlanSession; status: PlanStatus } => ({ row, status: row.id === id ? 'planned' : 'not_chosen' }))
    .filter(({ row, status }) => (row.status === 'planned' || row.status === 'not_chosen') && row.status !== status);
}

/** What the plan row says once its session is logged. */
export function earned(plan: PlanSession, session: Row<'Sessions'>, partly: boolean): PlanChange {
  const otherDay = session.date !== plan.date;
  return {
    status: partly ? 'partial' : otherDay ? 'moved' : 'done',
    session_id: session.id,
    status_note: otherDay ? `Done on ${showDate(session.date!, { weekday: 'long' })}, ${session.date}` : null,
  };
}

/**
 * Planned work that hasn't been logged in full: exercises with fewer sets than planned (warm-ups don't
 * count), and climbs or hangs with fewer entries than the plan has. Intervals and notes can't be checked.
 */
export function unfinished(items: readonly PlanItem[], children: Children): PlanItem[] {
  const sets = ((children.StrengthSets ?? []) as StrengthSet[]).filter((s) => s.set_type !== 'warmup');
  const left = { exercise: new Map<string, number>(), climb: children.ClimbEntries?.length ?? 0, hang: children.HangSets?.length ?? 0 };
  for (const s of sets) left.exercise.set(s.exercise_id!, (left.exercise.get(s.exercise_id!) ?? 0) + 1);
  return items.filter((i) => {
    if (i.item_type === 'climb' || i.item_type === 'hang') return --left[i.item_type] < 0;
    if (i.item_type !== 'exercise' || !i.exercise_id) return false;
    const now = (left.exercise.get(i.exercise_id) ?? 0) - (i.sets ?? 1);
    left.exercise.set(i.exercise_id, Math.max(0, now));
    return now < 0;
  });
}

/**
 * The same, for the question whether a session was done or only partly. Warm-up and cool-down are left out:
 * a run without its stretches is still the run the coach planned, and the rows show which ones he did.
 */
export const missingWork = (items: readonly PlanItem[], children: Children): PlanItem[] =>
  unfinished(items, children).filter((i) => i.part !== 'warmup' && i.part !== 'cooldown');

export const NOT_DONE: PlanChange = { status: 'planned', session_id: null, status_note: null };

/** True when the Sheet's version differs from ours only in the coach's columns, so there is nothing to ask. */
export function onlyCoachChanged(before: AnyRow, now: AnyRow): boolean {
  return now.deleted !== true && (['status', 'session_id', 'status_note'] as const).every((k) => (before[k] ?? null) === (now[k] ?? null));
}

// ---------------------------------------------------------------------------
// Prefill
// ---------------------------------------------------------------------------

/** The loggers a plan needs, whatever the session type. */
export function itemTabs(items: readonly PlanItem[]): Array<'StrengthSets' | 'ClimbEntries' | 'HangSets'> {
  const has = (t: PlanItem['item_type']) => items.some((i) => i.item_type === t);
  return (['StrengthSets', 'ClimbEntries', 'HangSets'] as const).filter((t) => has(t === 'StrengthSets' ? 'exercise' : t === 'ClimbEntries' ? 'climb' : 'hang'));
}

/** A set as prescribed. Without a planned load, the load from last time stays. So do reps that are inside a planned range. */
export function plannedSet(suggested: StrengthSet, item: PlanItem): StrengthSet {
  return {
    ...suggested,
    set_type: 'work',
    reps: item.reps !== null && item.reps_max !== null && suggested.reps !== null && suggested.reps >= item.reps && suggested.reps <= item.reps_max ? suggested.reps : (item.reps ?? suggested.reps),
    load_kg: item.load_kg ?? suggested.load_kg,
    duration_s: item.duration_s ?? suggested.duration_s,
  };
}

export function plannedHang(item: PlanItem): Hang {
  const { duration_s: hang, rest_s: rest, reps } = item;
  // The plan has no protocol column, so read it off the numbers.
  const protocol = (reps ?? 1) > 1 && (rest ?? 99) <= 10 ? 'repeaters' : (hang ?? 0) >= 20 ? 'density' : 'max_hang';
  return { ...blankRow('HangSets'), protocol, hands: 'both', edge_mm: item.edge_mm, grip: item.grip, added_load_kg: item.load_kg, hang_s: hang, rest_s: rest, reps, sets: item.sets };
}

/** A climb as prescribed. Grades the app doesn't know, such as "5.10a-b", stay in the plan's text only. */
export function plannedClimb(suggested: Climb, item: PlanItem, route: GradeSystem, boulder: GradeSystem): Climb {
  const known = [route, boulder, 'wi' as const, 'm' as const].find((s) => gradeIndex(item.grade_target, s) !== null);
  if (!known) return { ...suggested, laps: item.laps ?? suggested.laps };
  const grade = gradesOf(known).find((g) => g.toLowerCase() === item.grade_target!.trim().toLowerCase())!;
  const discipline =
    known === boulder ? 'boulder' : known === 'wi' ? 'ice' : known === 'm' ? 'mixed' : suggested.discipline === 'boulder' ? 'lead' : suggested.discipline;
  return { ...suggested, discipline, ...withGrade(grade, known), laps: item.laps ?? suggested.laps, ...(discipline === 'boulder' ? { height_m: null } : {}) };
}

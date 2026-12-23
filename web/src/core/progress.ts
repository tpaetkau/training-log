/** What the Progress charts show, worked out from logged rows. No screen in here. */
import type { Children } from '../../../shared/api';
import { addDays, mondayOf } from '../../../shared/dates';
import { gradesOf, gradeIndex, type GradeSystem } from '../../../shared/grades';
import { holdNo } from '../../../shared/board';
import { SESSION_TYPES, type Row } from '../../../shared/schema';
import { showLoad, type LoadUnit } from '../../../shared/units';
import type { SessionType } from '../labels';
import { DISCIPLINE_LABEL, isSend, type Climb } from './climbs';
import { FINGERS_LABEL, GRIP_LABEL, PROTOCOL_LABEL, type Hang } from './hangs';
import { describeSet, type Exercise, type StrengthSet } from './sets';

type Session = Row<'Sessions'>;

export interface Past {
  session: Session;
  children: Children;
}

/** One bar or dot. */
export interface Mark {
  date: string;
  value: number;
  /** The value in words, for the line above the chart and the table. */
  text: string;
  /** Drawn as an open ring: tried, not sent. */
  open?: boolean;
}

/** The Mondays of the last `n` weeks, this week included, oldest first. */
export function lastWeeks(today: string, n: number): string[] {
  const now = mondayOf(today);
  return Array.from({ length: n }, (_, i) => addDays(now, -7 * (n - 1 - i)));
}

const tidy = (n: number, places = 1) => Math.round(n * 10 ** places) / 10 ** places;
/** With commas, the same on every phone. */
export const withCommas = (n: number): string => n.toLocaleString('en-CA', { maximumFractionDigits: 1 });

/** Add something up per week. Weeks without anything are 0, so gaps show. */
function perWeek<T extends { date: string }>(weeks: readonly string[], rows: readonly T[], amount: (row: T) => number): number[] {
  const at = new Map(weeks.map((w, i) => [w, i]));
  const out = weeks.map(() => 0);
  for (const row of rows) {
    const i = at.get(mondayOf(row.date));
    if (i !== undefined) out[i]! += amount(row);
  }
  return out;
}

const bars = (weeks: readonly string[], values: readonly number[], text: (n: number) => string): Mark[] =>
  weeks.map((date, i) => ({ date, value: values[i]!, text: text(values[i]!) }));

// ---------------------------------------------------------------------------
// Weeks
// ---------------------------------------------------------------------------

export type Measure = 'hours' | 'sessions';

export interface WeekTotals {
  total: Mark[];
  byType: Array<{ type: SessionType; marks: Mark[] }>;
  /** Sessions in these weeks without a duration. They are missing from the hours. */
  untimed: number;
}

export function weekTotals(sessions: readonly Session[], weeks: readonly string[], measure: Measure): WeekTotals {
  const inside = sessions.filter((s) => weeks.includes(mondayOf(s.date!))).map((s) => ({ ...s, date: s.date! }));
  const amount = (s: Session) => (measure === 'sessions' ? 1 : (s.duration_min ?? 0) / 60);
  const text = (n: number) => (measure === 'hours' ? `${tidy(n)} h` : n === 1 ? '1 session' : `${n} sessions`);
  const marks = (rows: typeof inside) => bars(weeks, perWeek(weeks, rows, amount), text);
  return {
    total: marks(inside),
    byType: SESSION_TYPES.filter((t) => inside.some((s) => s.session_type === t)).map((type) => ({ type, marks: marks(inside.filter((s) => s.session_type === type)) })),
    untimed: inside.filter((s) => s.duration_min === null).length,
  };
}

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------

type Dated<T> = T & { date: string };

function rowsSince<T>(past: readonly Past[], tab: 'StrengthSets' | 'ClimbEntries' | 'HangSets', from: string): Array<Dated<T>> {
  return past
    .filter((p) => p.session.date! >= from)
    .flatMap((p) => ((p.children[tab] ?? []) as T[]).map((row) => ({ ...row, date: p.session.date! })))
    .sort((a, b) => a.date.localeCompare(b.date));
}

const setsOf = (past: readonly Past[], from: string) => rowsSince<StrengthSet>(past, 'StrengthSets', from).filter((s) => s.set_type !== 'warmup');

/** Exercises with work sets since `from`, the most recent first. */
export function exercisesDone(past: readonly Past[], from: string): string[] {
  return [...new Set(setsOf(past, from).reverse().map((s) => s.exercise_id!))];
}

export interface ExerciseProgress {
  /** What the top set is measured by. */
  topUnit: string;
  top: Mark[];
  volumeUnit: string;
  volume: Mark[];
  /** Volume counts reps, because body weight isn't recorded. */
  repsOnly: boolean;
}

const AMOUNT = { reps: 'reps', time: 'duration_s', distance: 'distance_m' } as const;
const AMOUNT_UNIT = { reps: 'reps', time: 's', distance: 'm' } as const;

/**
 * The top set of each day, and the work per week. Warm-ups don't count. The top set is the heaviest,
 * then the one with the most reps; without any load, just the most reps (or seconds, or meters).
 * Volume is reps times load. A set of "both sides" counts twice, like a left and a right set would.
 */
export function exerciseProgress(past: readonly Past[], exercise: Exercise, weeks: readonly string[], unit: LoadUnit): ExerciseProgress {
  const sets = setsOf(past, weeks[0]!).filter((s) => s.exercise_id === exercise.id);
  const measure = exercise.measure ?? 'reps';
  const amount = (s: StrengthSet) => s[AMOUNT[measure]] ?? 0;
  const loaded = sets.some((s) => s.load_kg);
  const better = (a: StrengthSet, b: StrengthSet) => (loaded && (a.load_kg ?? 0) !== (b.load_kg ?? 0) ? (a.load_kg ?? 0) > (b.load_kg ?? 0) : amount(a) > amount(b));

  const best = new Map<string, StrengthSet>();
  for (const s of sets) {
    const known = best.get(s.date);
    // A load without reps, or reps without anything, was never finished.
    if (amount(s) > 0 && (!known || better(s, known))) best.set(s.date, s);
  }

  const byLoad = loaded && measure === 'reps' && !exercise.bodyweight;
  const sides = (s: StrengthSet) => (exercise.unilateral && s.side !== 'left' && s.side !== 'right' ? 2 : 1);
  const volumeUnit = byLoad ? unit : AMOUNT_UNIT[measure];
  const kgOrAmount = perWeek(weeks, sets, (s) => amount(s) * sides(s) * (byLoad ? (s.load_kg ?? 0) : 1));
  return {
    topUnit: loaded ? unit : AMOUNT_UNIT[measure],
    top: [...best].map(([date, s]) => ({ date, value: loaded ? showLoad(s.load_kg ?? 0, unit) : amount(s), text: describeSet(s, exercise, unit) })),
    volumeUnit,
    volume: bars(weeks, kgOrAmount.map((n) => Math.round(byLoad ? showLoad(n, unit) : n)), (n) => `${withCommas(n)} ${volumeUnit}`),
    repsOnly: measure === 'reps' && !byLoad && exercise.bodyweight === true,
  };
}

// ---------------------------------------------------------------------------
// Climbing
// ---------------------------------------------------------------------------

/** Grades only compare within one kind of climbing. Auto belay counts as top rope. */
export type ClimbKind = Exclude<NonNullable<Climb['discipline']>, 'auto_belay'>;
const kindOf = (c: Climb): ClimbKind | null => (c.discipline === 'auto_belay' ? 'top_rope' : c.discipline);
export const climbKindLabel = (k: ClimbKind): string => (k === 'top_rope' ? 'Top rope and auto belay' : DISCIPLINE_LABEL[k]);

/** Kinds of climbing since `from`, the most logged first. */
export function climbKinds(past: readonly Past[], from: string): ClimbKind[] {
  const count = new Map<ClimbKind, number>();
  for (const c of rowsSince<Climb>(past, 'ClimbEntries', from)) {
    const k = kindOf(c);
    if (k) count.set(k, (count.get(k) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1]).map(([k]) => k);
}

export interface ClimbProgress {
  laps: Mark[];
  sends: Mark[];
  /** Per week: the hardest send, and an open mark for a harder try that wasn't sent. */
  hardest: Mark[];
  /** Climbs sent per grade, hardest first. A climb sent on several days counts once. */
  pyramid: Array<{ grade: string; count: number }>;
}

export function climbProgress(past: readonly Past[], kind: ClimbKind | 'all', weeks: readonly string[]): ClimbProgress {
  const climbs = rowsSince<Climb>(past, 'ClimbEntries', weeks[0]!).filter((c) => kind === 'all' || kindOf(c) === kind);
  const count = (word: string) => (n: number) => `${n} ${word}${n === 1 ? '' : 's'}`;

  const hardest: Mark[] = [];
  if (kind !== 'all') {
    for (const week of weeks) {
      const graded = climbs.filter((c) => mondayOf(c.date) === week && c.grade_index !== null).sort((a, b) => b.grade_index! - a.grade_index!);
      const sent = graded.find(isSend);
      const tried = graded[0];
      if (tried && tried !== sent && (!sent || tried.grade_index! > sent.grade_index!)) hardest.push({ date: week, value: tried.grade_index!, text: `${tried.grade} tried`, open: true });
      if (sent) hardest.push({ date: week, value: sent.grade_index!, text: `${sent.grade} sent` });
    }
  }

  const perGrade = new Map<string, { index: number; roots: Set<string> }>();
  if (kind !== 'all') {
    for (const c of climbs) {
      if (!isSend(c) || c.grade === null) continue;
      const g = perGrade.get(c.grade) ?? { index: c.grade_index ?? -Infinity, roots: new Set() };
      g.roots.add(c.first_entry_id ?? c.id!);
      perGrade.set(c.grade, g);
    }
  }
  return {
    laps: bars(weeks, perWeek(weeks, climbs, (c) => c.laps ?? 1), count('lap')),
    sends: bars(weeks, perWeek(weeks, climbs, (c) => (isSend(c) ? 1 : 0)), count('send')),
    hardest,
    pyramid: [...perGrade].sort((a, b) => b[1].index - a[1].index).map(([grade, g]) => ({ grade, count: g.roots.size })),
  };
}

/** The grade that sits closest to an index, to label the axis. */
export function gradeNear(index: number, system: GradeSystem): string {
  let best = '';
  let off = Infinity;
  for (const g of gradesOf(system)) {
    const d = Math.abs(gradeIndex(g, system)! - index);
    if (d < off) [best, off] = [g, d];
  }
  return best;
}

// ---------------------------------------------------------------------------
// Hangboard
// ---------------------------------------------------------------------------

export interface HangLine {
  key: string;
  /** e.g. "23 mm, half crimp". */
  title: string;
  /** e.g. "Max hangs, 10 s". */
  detail: string;
  marks: Mark[];
}

/** The load and the work; the chart's title has the rest. e.g. "+20 lb, 3 x 10 s". */
function hangText(h: Hang, unit: LoadUnit): string {
  const load = h.added_load_kg ? showLoad(h.added_load_kg, unit) : 0;
  const work = [h.sets, h.reps !== null && h.reps > 1 ? h.reps : null, h.hang_s === null ? null : `${h.hang_s} s`].filter((x) => x !== null);
  return [load ? `${load > 0 ? '+' : ''}${load} ${unit}` : 'Body weight', work.join(' x ')].filter(Boolean).join(', ');
}

/**
 * The heaviest load held per day, for each edge and grip. Protocols and hang times stay apart, since a
 * load for 10 s says nothing about one for 7 s repeaters. Hangs with feet on have no known load, and
 * a set without a single full hang wasn't held, so both are left out.
 */
export function hangProgress(past: readonly Past[], from: string, unit: LoadUnit): HangLine[] {
  const lines = new Map<string, HangLine & { best: Map<string, Hang> }>();
  for (const h of rowsSince<Hang>(past, 'HangSets', from)) {
    if (h.feet_on || h.reps === 0) continue;
    const fingers = h.fingers ?? 'four';
    const hands = h.hands ?? 'both';
    const key = [h.protocol, h.hang_s, h.edge_mm ?? `hold ${h.hold_no}`, h.grip, fingers, hands].join('/');
    let line = lines.get(key);
    if (!line) {
      const hold = h.edge_mm !== null ? `${h.edge_mm} mm` : h.hold_no !== null ? (holdNo(h.hold_no)?.name ?? `Hold ${h.hold_no}`) : 'Hold not recorded';
      const title = [
        hold,
        h.grip ? GRIP_LABEL[h.grip].toLowerCase() : null,
        fingers === 'four' ? null : FINGERS_LABEL[fingers].toLowerCase(),
        hands === 'both' ? null : `${hands} hand`,
      ];
      const detail = [h.protocol ? PROTOCOL_LABEL[h.protocol] : null, h.hang_s === null ? null : `${h.hang_s} s`];
      line = { key, title: title.filter(Boolean).join(', '), detail: detail.filter(Boolean).join(', '), marks: [], best: new Map() };
      lines.set(key, line);
    }
    const known = line.best.get(h.date);
    if (!known || (h.added_load_kg ?? 0) > (known.added_load_kg ?? 0)) line.best.set(h.date, h);
  }
  return [...lines.values()]
    .map(({ best, ...line }) => ({ ...line, marks: [...best].map(([date, h]) => ({ date, value: showLoad(h.added_load_kg ?? 0, unit), text: hangText(h, unit) })) }))
    .sort((a, b) => b.marks.at(-1)!.date.localeCompare(a.marks.at(-1)!.date) || b.marks.length - a.marks.length);
}

// ---------------------------------------------------------------------------
// Axis
// ---------------------------------------------------------------------------

/** Round numbers that cover the values, in at most `most` steps. Bars start at 0; dots needn't. */
export function ticksFor(values: readonly number[], { zero = false, whole = false, most = 4 } = {}): number[] {
  let lo = Math.min(...values, ...(zero || !values.length ? [0] : []));
  let hi = Math.max(...values, ...(zero || !values.length ? [0] : []));
  if (lo === hi) {
    hi += 1;
    if (!zero) lo -= 1;
  }
  const rough = (hi - lo) / most;
  const base = 10 ** Math.floor(Math.log10(rough));
  const steps = [1, 2, 5, 10, 20, 50].map((n) => tidy(n * base, 6)).filter((n) => !whole || n >= 1);
  for (const step of steps) {
    const first = Math.floor(tidy(lo / step, 6));
    const last = Math.ceil(tidy(hi / step, 6));
    if (last - first <= most) return Array.from({ length: last - first + 1 }, (_, i) => tidy((first + i) * step, 6));
  }
  return [lo, hi];
}

/** Steps of whole grades, never past the hardest and easiest ones shown. */
export function gradeTicks(indexes: readonly number[]): number[] {
  const lo = Math.floor(Math.min(...indexes));
  const hi = Math.max(lo + 1, Math.ceil(Math.max(...indexes)));
  const step = Math.ceil((hi - lo) / 4);
  return Array.from({ length: Math.ceil((hi - lo) / step) + 1 }, (_, i) => lo + i * step);
}

/** Body scans and meditations: the recordings, the daily habits, and what a row says. No sound or screen in here. */
import { addDays } from '../../../shared/dates';
import type { Row, SettingKey } from '../../../shared/schema';
import { today } from './clock';
import index from './voice-index.json';

export type MindRow = Row<'Mindfulness'>;
export type Group = 'scan' | 'course' | 'calm' | 'focus' | 'sport' | 'sleep' | 'silent';

export interface Program {
  id: string;
  title: string;
  kind: 'body_scan' | 'meditation';
  group: Group;
  summary: string;
  /** By length in minutes. */
  files: Record<string, { v: string; bytes: number }>;
}

/** What the recorder made (voice/record.py). */
export const PROGRAMS = index as unknown as Program[];
export const programOf = (id: string | null): Program | undefined => PROGRAMS.find((p) => p.id === id);
export const lengthsOf = (p: Program): number[] => Object.keys(p.files).map(Number).sort((a, b) => a - b);
export const COURSE = PROGRAMS.filter((p) => p.group === 'course');

export const GROUPS: ReadonlyArray<{ group: Group; label: string }> = [
  { group: 'calm', label: 'Calm' },
  { group: 'focus', label: 'Focus' },
  { group: 'sport', label: 'Training' },
  { group: 'sleep', label: 'Sleep' },
  { group: 'silent', label: 'In silence' },
];

/** The length he used last, or the closest one this program has. */
export function lengthNear(p: Program, wanted: number): number {
  return lengthsOf(p).reduce((best, n) => (Math.abs(n - wanted) < Math.abs(best - wanted) ? n : best));
}

// ---------------------------------------------------------------------------
// What is said when
// ---------------------------------------------------------------------------

/** Second it starts, the words, and what to show from here on: a movement, or "breath". */
export type Cue = [at: number, text: string, look?: string];

/** The words at this second, and the picture that goes with them. */
export function cueAt(cues: readonly Cue[], second: number): { text: string | null; look: string } {
  let text: string | null = null;
  let look = 'breath';
  for (const [at, words, next] of cues) {
    if (at > second) break;
    text = words;
    if (next) look = next;
  }
  return { text, look };
}

// ---------------------------------------------------------------------------
// The log
// ---------------------------------------------------------------------------

/** This much of it counts as done. */
export const ENOUGH = 0.8;
/** Shorter than this is trying it out, and is not logged. */
export const LOGGED_FROM_S = 60;
/** Until this hour, an evening belongs to the day before. */
const NIGHT_ENDS = 4;

export function dayFor(program: string | null, now = new Date()): string {
  const day = today(now);
  return now.getHours() < NIGHT_ENDS && program !== 'scan-morning' ? addDays(day, -1) : day;
}

/** The columns that say how much of it he did. */
export function amountDone(listened: number, planned: number): Pick<MindRow, 'done_min' | 'completed'> {
  return { done_min: Math.round((Math.min(listened, planned) / 60) * 10) / 10, completed: listened >= planned * ENOUGH };
}

// ---------------------------------------------------------------------------
// Habits
// ---------------------------------------------------------------------------

export interface Habit {
  key: Extract<SettingKey, `habit_${string}`>;
  label: string;
  counts: (row: MindRow) => boolean;
}

/** A scan he did without the app has no program, so its title decides. */
const scan = (id: string, title: string) => (r: MindRow) => r.kind === 'body_scan' && (r.program ? r.program === id : r.title === title);
export const HABITS: readonly Habit[] = [
  { key: 'habit_morning_scan', label: 'Morning body scan', counts: scan('scan-morning', 'Morning body scan') },
  { key: 'habit_meditation', label: 'Meditation', counts: (r) => r.kind === 'meditation' },
  { key: 'habit_evening_scan', label: 'Evening body scan', counts: scan('scan-evening', 'Evening body scan') },
];

const daysDone = (rows: readonly MindRow[], habit: Habit) => new Set(rows.filter((r) => r.completed && habit.counts(r)).map((r) => r.date!));

export interface HabitView {
  /** Whether each of the last `n` days is done, oldest first, today last. */
  days: Array<{ date: string; done: boolean }>;
  today: boolean;
  /** Days in a row up to now. A day that isn't over yet doesn't break it. */
  streak: number;
  /** Of the last 7 days. */
  week: number;
}

export function habitView(rows: readonly MindRow[], habit: Habit, day: string, n = 28): HabitView {
  const done = daysDone(rows, habit);
  const days = Array.from({ length: n }, (_, i) => addDays(day, i - n + 1)).map((date) => ({ date, done: done.has(date) }));
  let streak = 0;
  for (let d = done.has(day) ? day : addDays(day, -1); done.has(d); d = addDays(d, -1)) streak++;
  return { days, today: done.has(day), streak, week: days.slice(-7).filter((d) => d.done).length };
}

/** The first session of the course he hasn't finished, or null after the last one. */
export function nextInCourse(rows: readonly MindRow[]): Program | null {
  const done = new Set(rows.filter((r) => r.completed).map((r) => r.program));
  return COURSE.find((p) => !done.has(p.id)) ?? null;
}

/** One entry in words, e.g. "10 min, calm 2 to 4". */
export function describeMind(r: MindRow): string {
  const min = r.done_min ?? r.planned_min;
  return [
    min === null ? null : `${Math.max(1, Math.round(min))} min`,
    r.completed === false && r.planned_min !== null ? `stopped early, of ${r.planned_min}` : null,
    r.calm_before !== null && r.calm_after !== null ? `calm ${r.calm_before} to ${r.calm_after}` : r.calm_after !== null ? `calm ${r.calm_after}` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

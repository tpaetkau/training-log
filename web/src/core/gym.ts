/** The rules of a live gym session: what each tap does, which grades to offer, projects and the summary. */
import { gradeIndex, gradesOf, type GradeSystem } from '../../../shared/grades';
import { addDays } from '../../../shared/dates';
import { isSend, withGrade, type Climb } from './climbs';
import { blankRow } from './rows';

export type RopeOrBoulder = 'lead' | 'top_rope' | 'auto_belay' | 'boulder';
export type Result = NonNullable<Climb['result']>;

/** The results a gym climb can have, best first. */
export const GYM_RESULTS: Array<{ result: Result; label: string }> = [
  { result: 'onsight', label: 'Onsight' },
  { result: 'flash', label: 'Flash' },
  { result: 'send', label: 'Send' },
  { result: 'fall', label: 'Fell' },
  { result: 'hang', label: 'Hung' },
  { result: 'working', label: 'Working' },
];
const FIRST_TRY: ReadonlySet<string | null> = new Set(['onsight', 'flash']);
const NOT_SENT: ReadonlySet<string | null> = new Set(['fall', 'hang', 'working']);

/** Onsight and flash only make sense on the first try. */
export const resultsFor = (c: Climb) => GYM_RESULTS.filter((r) => (c.attempts ?? 1) <= 1 || !FIRST_TRY.has(r.result));

/** One more go. A climb that was flashed can't have been, after a second try. */
export const addTry = (c: Climb): Climb => ({ ...c, attempts: (c.attempts ?? 0) + 1, result: FIRST_TRY.has(c.result) ? 'send' : c.result });

/** Once more to the top. Changes nothing else. */
export const addLap = (c: Climb): Climb => ({ ...c, laps: (c.laps ?? 0) + 1 });

/** `laps` counts times climbed to the top, so a send is at least one, and a fall alone is none. */
export function setResult(c: Climb, result: Result): Climb {
  const next = { ...c, result };
  if (isSend(next)) next.laps = Math.max(1, c.laps ?? 0);
  else if (isSend(c) && c.laps === 1) next.laps = 0;
  return next;
}

export function newClimb(discipline: RopeOrBoulder, grade: string, system: GradeSystem, wall: number | null, order: number): Climb {
  return { ...blankRow('ClimbEntries'), order, discipline, ...withGrade(grade, system), attempts: 1, laps: 0, height_m: discipline === 'boulder' ? null : wall };
}

// ---------------------------------------------------------------------------
// Grade buttons
// ---------------------------------------------------------------------------

export type Ending = '' | '-' | '+' | 'a' | 'b' | 'c' | 'd';
const ENDINGS: Ending[] = ['', '-', '+', 'a', 'b', 'c', 'd'];

/** The first tap for YDS: 5.5 to 5.15. */
export const YDS_NUMBERS = Array.from({ length: 11 }, (_, i) => `5.${i + 5}`);

const splitYds = (grade: string | null): { number: string; ending: Ending } | null => {
  const m = /^(5\.\d+)([abcd+-]?)$/.exec(grade ?? '');
  return m ? { number: m[1]!, ending: m[2] as Ending } : null;
};

/** The second tap: letters only from 5.10 up, and the ones used here most recently first. */
export function endingsFor(number: string, here: readonly Climb[]): Ending[] {
  const possible = ENDINGS.filter((e) => gradeIndex(number + e, 'yds') !== null);
  const recent = [...new Set([...here].reverse().map((c) => splitYds(c.grade)?.ending).filter((e): e is Ending => e !== undefined))];
  return [...recent.filter((e) => possible.includes(e)), ...possible.filter((e) => !recent.includes(e))];
}

/** Up to `size` grades around the ones he logs most, and how far the window can move. */
export function gradeWindow(system: GradeSystem, logged: readonly Climb[], size: number, shift = 0): { grades: string[]; easier: boolean; harder: boolean } {
  const all = gradesOf(system);
  const used = logged.map((c) => (c.grade_system === system ? all.indexOf(c.grade ?? '') : -1)).filter((i) => i >= 0).sort((a, b) => a - b);
  const middle = used.length ? used[Math.floor(used.length / 2)]! : Math.floor(all.length / 4);
  const last = Math.max(0, all.length - size);
  const from = Math.min(last, Math.max(0, middle - Math.floor(size / 2) + shift * Math.floor(size / 2)));
  return { grades: all.slice(from, from + size), easier: from > 0, harder: from < last };
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export interface PastClimbs {
  date: string;
  climbs: readonly Climb[];
}

export interface Project {
  /** The first row ever logged for this climb. */
  root: string;
  latest: Climb;
  tries: number;
  sessions: number;
  lastTried: string;
}

const PROJECT_DAYS = 56;
const rootOf = (c: Climb) => c.first_entry_id ?? c.id!;

/** Climbs left unsent at this gym, most recently tried first. Sent, dismissed and forgotten ones drop out. */
export function projectsAt(past: readonly PastClimbs[], today: string, dismissed: readonly string[], current: readonly Climb[]): Project[] {
  const found = new Map<string, Project & { sent: boolean; days: Set<string> }>();
  for (const { date, climbs } of [...past].sort((a, b) => a.date.localeCompare(b.date))) {
    for (const c of climbs) {
      const root = rootOf(c);
      const p = found.get(root);
      const tries = c.attempts ?? 1;
      if (p) {
        Object.assign(p, { latest: c, tries: p.tries + tries, lastTried: date, sent: p.sent || isSend(c) });
        p.days.add(date);
      } else found.set(root, { root, latest: c, tries, sessions: 0, lastTried: date, sent: isSend(c), days: new Set([date]) });
    }
  }
  const today8 = addDays(today, -PROJECT_DAYS);
  return [...found.values()]
    .filter((p) => !p.sent && NOT_SENT.has(p.latest.result) && p.lastTried >= today8 && !dismissed.includes(p.root) && !current.some((c) => rootOf(c) === p.root))
    .sort((a, b) => b.lastTried.localeCompare(a.lastTried))
    .map(({ sent: _sent, days, ...p }) => ({ ...p, sessions: days.size }));
}

/** The same climb again today, linked to its first row. */
export function fromProject(p: Project, wall: number | null, order: number): Climb {
  const { discipline, grade, grade_system, grade_index, route_name, angle, hold_color, wall: section, height_m } = p.latest;
  return {
    ...blankRow('ClimbEntries'),
    order, discipline, grade, grade_system, grade_index, route_name, angle, hold_color,
    wall: section,
    height_m: discipline === 'boulder' ? null : (height_m ?? wall),
    attempts: 1,
    laps: 0,
    first_entry_id: p.root,
  };
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------

export interface GymSummary {
  hardestLed: string | null;
  hardestAttempted: string | null;
  hardestTopRope: string | null;
  hardestBoulder: string | null;
  climbs: number;
  laps: number;
  tries: number;
  /** null when a rope climb went up a wall of unknown height, so there is nothing honest to show. */
  vert: number | null;
  /** Rope climbs were logged, but the gym's wall height is missing. */
  needsHeight: boolean;
}

const LED: ReadonlySet<string | null> = new Set(['onsight', 'flash', 'send', 'redpoint', 'repeat']);

export function summarizeGym(climbs: readonly Climb[]): GymSummary {
  const hardest = (list: Climb[]) => list.filter((c) => c.grade_index !== null).sort((a, b) => b.grade_index! - a.grade_index!)[0]?.grade ?? null;
  const lead = climbs.filter((c) => c.discipline === 'lead');
  const ropes = climbs.filter((c) => c.discipline !== 'boulder');
  const topRope = climbs.filter((c) => c.discipline === 'top_rope' || c.discipline === 'auto_belay');
  const laps = (c: Climb) => c.laps ?? 1;
  const needsHeight = ropes.some((c) => c.height_m === null);
  return {
    hardestLed: hardest(lead.filter((c) => LED.has(c.result))),
    hardestAttempted: hardest(lead),
    hardestTopRope: hardest(topRope.filter(isSend)),
    hardestBoulder: hardest(climbs.filter((c) => c.discipline === 'boulder' && isSend(c))),
    climbs: climbs.length,
    laps: climbs.reduce((n, c) => n + laps(c), 0),
    tries: climbs.reduce((n, c) => n + (c.attempts ?? 1), 0),
    vert: ropes.length && !needsHeight ? Math.round(ropes.reduce((n, c) => n + laps(c) * c.height_m!, 0)) : null,
    needsHeight,
  };
}

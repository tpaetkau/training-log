/** Climbs: which results count as a send, and the session summary. */
import { gradeIndex, type GradeSystem } from '../../../shared/grades';
import type { Row } from '../../../shared/schema';

export type Climb = Row<'ClimbEntries'>;

export const DISCIPLINE_LABEL: Record<NonNullable<Climb['discipline']>, string> = {
  boulder: 'Boulder',
  top_rope: 'Top rope',
  lead: 'Lead',
  auto_belay: 'Auto belay',
  trad: 'Trad',
  multipitch: 'Multipitch',
  ice: 'Ice',
  mixed: 'Mixed',
  alpine: 'Alpine',
};

export const RESULT_LABEL: Record<NonNullable<Climb['result']>, string> = {
  send: 'Send',
  flash: 'Flash',
  onsight: 'Onsight',
  redpoint: 'Redpoint',
  repeat: 'Repeat',
  top_rope_clean: 'Clean on top rope',
  fall: 'Fell',
  hang: 'Hung on the rope',
  working: 'Working it',
};

const SENDS = new Set<Climb['result']>(['send', 'flash', 'onsight', 'redpoint', 'repeat', 'top_rope_clean']);
export const isSend = (c: Climb) => SENDS.has(c.result);

/** Set the grade and everything that follows from it. */
export function withGrade(grade: string | null, system: GradeSystem): Partial<Climb> {
  return { grade, grade_system: grade === null ? null : system, grade_index: gradeIndex(grade, system) };
}

export function describeClimb(c: Climb): string {
  return [
    c.discipline ? DISCIPLINE_LABEL[c.discipline] : null,
    c.result ? RESULT_LABEL[c.result].toLowerCase() : null,
    c.attempts !== null && c.attempts > 1 ? `${c.attempts} attempts` : null,
    c.laps !== null && c.laps !== 1 ? `${c.laps} laps` : null,
  ]
    .filter(Boolean)
    .join(', ');
}

function hardest(list: Climb[]): string | null {
  const graded = list.filter((c) => isSend(c) && c.grade_index !== null).sort((a, b) => b.grade_index! - a.grade_index!);
  return graded[0]?.grade ?? null;
}

export interface ClimbSummary {
  climbs: number;
  laps: number;
  sends: number;
  /** Hardest send per kind of climbing, since their grades don't compare. */
  hardest: string[];
  /** Laps times height, for climbs with a height. null when none has one. */
  vert: number | null;
}

export function summarize(climbs: readonly Climb[]): ClimbSummary {
  const laps = (c: Climb) => c.laps ?? 1;
  const kinds = new Map<string, Climb[]>();
  for (const c of climbs) {
    const kind = c.discipline === 'boulder' || c.discipline === 'ice' || c.discipline === 'mixed' ? c.discipline : 'route';
    kinds.set(kind, [...(kinds.get(kind) ?? []), c]);
  }
  const high = climbs.filter((c) => c.height_m !== null);
  return {
    climbs: climbs.length,
    laps: climbs.reduce((n, c) => n + laps(c), 0),
    sends: climbs.filter(isSend).length,
    hardest: [...kinds.values()].map(hardest).filter((g): g is string => g !== null),
    vert: high.length ? Math.round(high.reduce((n, c) => n + laps(c) * c.height_m!, 0)) : null,
  };
}

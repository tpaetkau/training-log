/**
 * How a Sheet gets from one schema version to the next. Setup itself adds the new tabs and columns,
 * formats and dropdowns, and never changes an existing value. A step needs `run` only to change data.
 */
import { rowToCells } from '../../shared/cells';
import { headersOf, SCHEMA_VERSION } from '../../shared/schema';
import { SEED_EXERCISES, SEED_STRETCHES } from '../../shared/seed';
import { nowIso } from './time';

export interface Step {
  to: number;
  what: string;
  run?: (ss: GoogleAppsScript.Spreadsheet.Spreadsheet) => void;
}

export const STEPS: readonly Step[] = [
  {
    to: 2,
    what: 'added hangboard workouts, and columns for videos, boulder grades, gym climbs and hangs.',
  },
  { to: 3, what: 'added stretches, and a column for the part of a planned session.' },
  { to: 4, what: 'added the mindfulness log, movement patterns and rep ranges.', run: updateLibrary },
];

/**
 * Seeding only fills empty tabs, so a Sheet in use gets the new stretches here. Exercises it already has only
 * get their facts (stretch type, main muscle, movement pattern), in cells that are still blank. Safe to run twice.
 */
function updateLibrary(ss: GoogleAppsScript.Spreadsheet.Spreadsheet): void {
  const sh = ss.getSheetByName('Exercises')!;
  const headers = headersOf('Exercises');
  const facts = ['stretch_type', 'muscle_group', 'pattern'] as const;
  const first = headers.indexOf(facts[0]);
  const count = Math.max(sh.getLastRow() - 1, 0);
  const rows = count ? sh.getRange(2, 1, count, headers.length).getValues() : [];
  const seeds = new Map(SEED_EXERCISES.map((s) => [s.id, s] as const));
  if (count) sh.getRange(2, first + 1, count, facts.length).setValues(rows.map((r) => facts.map((f, i) => r[first + i] || seeds.get(String(r[0]))?.[f] || '')));
  const known = new Set(rows.map((r) => String(r[0])));
  const now = nowIso();
  const added = SEED_STRETCHES.filter((s) => !known.has(s.id)).map((s) =>
    rowToCells('Exercises', { ...s, source: 'seed', archived: false, deleted: false, created_at: now, updated_at: now }),
  );
  if (added.length) sh.getRange(2 + count, 1, added.length, headers.length).setValues(added);
}

/** The steps a Sheet still has to take. */
export function stepsFrom(version: string): Step[] {
  return STEPS.filter((s) => s.to > Number(version) && s.to <= SCHEMA_VERSION);
}

/** Why this Sheet can't be brought up to date, or null when it can. */
export function missingSteps(version: string): string | null {
  const n = Number(version);
  if (!Number.isInteger(n) || n < 1) return `Meta has an unreadable schema_version: "${version}".`;
  if (n > SCHEMA_VERSION) return `The Sheet has schema version ${n}, but this code is older (version ${SCHEMA_VERSION}). Push the newest code first.`;
  return stepsFrom(version).length === SCHEMA_VERSION - n ? null : `There is no way from schema version ${n} to ${SCHEMA_VERSION}.`;
}

/**
 * How a Sheet gets from one schema version to the next. Setup itself adds the new tabs and columns,
 * formats and dropdowns, and never changes an existing value. A step needs `run` only to change data.
 */
import { SCHEMA_VERSION } from '../../shared/schema';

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
];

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

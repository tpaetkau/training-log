/**
 * Climbing grades and their grade_index, a number that is higher for harder climbs. Route systems (YDS,
 * French) share one scale and boulder systems (V, Font, hex) another, so a change of system in Settings
 * keeps old and new climbs comparable. Conversions follow the usual published tables and are approximate.
 */
import type { CLIMB_DISCIPLINES, GRADE_SYSTEMS } from './schema';

export type GradeSystem = (typeof GRADE_SYSTEMS)[number];
export type Discipline = (typeof CLIMB_DISCIPLINES)[number];

const yds: Array<[string, number]> = [];
for (let n = 4; n <= 9; n++) yds.push([`5.${n}-`, n - 0.25], [`5.${n}`, n], [`5.${n}+`, n + 0.25]);
for (let n = 10; n <= 15; n++) {
  // Gyms often leave the letter out. A plain 5.10 sits in the middle of its letters.
  yds.push([`5.${n}`, n + 0.375]);
  // A minus covers a and b, a plus covers c and d.
  yds.push([`5.${n}-`, n + 0.125], [`5.${n}+`, n + 0.625]);
  ['a', 'b', 'c', 'd'].forEach((letter, i) => yds.push([`5.${n}${letter}`, n + i / 4]));
}

const french: Array<[string, number]> = [
  ['4a', 5], ['4b', 6], ['4c', 7], ['5a', 8], ['5b', 9], ['5c', 9.5],
  ['6a', 10], ['6a+', 10.25], ['6b', 10.5], ['6b+', 10.75], ['6c', 11], ['6c+', 11.5],
  ['7a', 11.75], ['7a+', 12], ['7b', 12.25], ['7b+', 12.5], ['7c', 12.75], ['7c+', 13],
  ['8a', 13.25], ['8a+', 13.5], ['8b', 13.75], ['8b+', 14], ['8c', 14.25], ['8c+', 14.5],
  ['9a', 14.75], ['9a+', 15], ['9b', 15.25], ['9b+', 15.5], ['9c', 15.75],
];

const v: Array<[string, number]> = [['VB', -1]];
for (let n = 0; n <= 17; n++) v.push([`V${n}`, n]);

const font: Array<[string, number]> = [
  ['3', -1], ['4', 0], ['5', 1], ['5+', 2], ['6A', 3], ['6A+', 3.5], ['6B', 4], ['6B+', 4.5], ['6C', 5], ['6C+', 5.5],
  ['7A', 6], ['7A+', 7], ['7B', 8], ['7B+', 8.5], ['7C', 9], ['7C+', 10],
  ['8A', 11], ['8A+', 12], ['8B', 13], ['8B+', 14], ['8C', 15], ['8C+', 16], ['9A', 17],
];

const wi: Array<[string, number]> = [];
for (let n = 1; n <= 7; n++) wi.push([`WI${n}`, n], [`WI${n}+`, n + 0.5]);

const m: Array<[string, number]> = [];
for (let n = 1; n <= 13; n++) m.push([`M${n}`, n]);

/** Hex grades are ranges. Each index is the middle of the V range gyms publish for it. */
const hex: Array<[string, number]> = [-0.5, 1, 3, 5, 7, 9, 11].map((index, i) => [`${i + 1} hex`, index]);

const byDifficulty = (list: Array<[string, number]>) => [...list].sort((a, b) => a[1] - b[1]);
const TABLES: Record<Exclude<GradeSystem, 'other'>, Array<[string, number]>> = {
  yds: byDifficulty(yds),
  french,
  v,
  font,
  wi,
  m,
  hex,
};

/** Grades of a system, easiest first. */
export function gradesOf(system: GradeSystem): string[] {
  return system === 'other' ? [] : TABLES[system].map(([g]) => g);
}

/** null for grades outside the tables. */
export function gradeIndex(grade: string | null, system: GradeSystem | null): number | null {
  if (!grade || !system || system === 'other') return null;
  return TABLES[system].find(([g]) => g.toLowerCase() === grade.trim().toLowerCase())?.[1] ?? null;
}

/** Which system a discipline is graded in, given the two choices in Settings. */
export function systemFor(discipline: Discipline, route: GradeSystem, boulder: GradeSystem): GradeSystem {
  if (discipline === 'boulder') return boulder;
  if (discipline === 'ice') return 'wi';
  if (discipline === 'mixed') return 'm';
  return route;
}

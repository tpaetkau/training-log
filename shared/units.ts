/** Loads are stored in kg and shown in kg or lb (SPEC.md 4.2). */
export type LoadUnit = 'kg' | 'lb';

const KG_PER_LB = 0.45359237;
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** kg as stored -> the number to show. */
export function showLoad(kg: number, unit: LoadUnit): number {
  return unit === 'kg' ? round(kg, 2) : round(kg / KG_PER_LB, 1);
}

/** The number Tyler entered -> kg to store. Two decimals bring back every 0.1 lb exactly. */
export function storeLoad(shown: number, unit: LoadUnit): number {
  return round(unit === 'kg' ? shown : shown * KG_PER_LB, 2);
}

/** What one tap on + or - changes. */
export const LOAD_STEP: Record<LoadUnit, number> = { kg: 2.5, lb: 5 };

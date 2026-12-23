import { describe, expect, it } from 'vitest';
import { BOARD, holdNo } from '../shared/board';
import { SEED_HANG_ITEMS, SEED_HANG_WORKOUTS } from '../shared/seed-hangs';
import { validateRow } from '../shared/validate';

const STAMP = { created_at: '2027-01-01T08:00:00.000-07:00', updated_at: '2027-01-01T08:00:00.000-07:00', deleted: false };

describe('the hangboard', () => {
  it('has holds 1 to 19, with a depth for every edge and pocket and for nothing else', () => {
    expect(BOARD.holds.map((h) => h.no)).toEqual(Array.from({ length: 19 }, (_, i) => i + 1));
    for (const h of BOARD.holds) expect(h.edge_mm !== null, h.name).toBe(h.kind === 'edge' || h.kind === 'pocket');
    expect(holdNo(19)).toMatchObject({ kind: 'edge', edge_mm: 23 });
  });
});

describe('seeded hangboard workouts', () => {
  it('are valid rows on holds that exist, with no load', () => {
    for (const w of SEED_HANG_WORKOUTS) expect(validateRow('HangWorkouts', { ...w, source: 'seed', coach_status: 'ok', ...STAMP })).toEqual([]);
    for (const i of SEED_HANG_ITEMS) {
      expect(validateRow('HangWorkoutItems', { ...i, ...STAMP })).toEqual([]);
      expect(SEED_HANG_WORKOUTS.some((w) => w.id === i.workout_id)).toBe(true);
      expect(holdNo(i.hold_no)).toBeDefined();
      expect(i.added_load_kg).toBeNull();
    }
  });
  it('hold as many hangs as the addendum asks for', () => {
    const hangs = (id: string) => SEED_HANG_ITEMS.filter((i) => i.workout_id === id).reduce((n, i) => n + i.reps! * i.sets!, 0);
    expect(SEED_HANG_WORKOUTS.map((w) => hangs(w.id!))).toEqual([18, 20, 9, 12, 3]);
  });
});

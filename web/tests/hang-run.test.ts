import { describe, expect, it } from 'vitest';
import { SEED_HANG_ITEMS, SEED_HANG_WORKOUTS } from '../../shared/seed-hangs';
import { blockFrom, blocksFromPlan, HangRun, itemFrom, nearestEdge, setsOf, workoutSeconds, type Block } from '../src/core/hang-run';
import { blankRow } from '../src/core/rows';

const T0 = 1_000_000;
const block = (over: Partial<Block> = {}): Block => ({
  hold_no: 19, edge_mm: 23, grip: 'half_crimp', fingers: 'four', hands: 'both', feet_on: false, added_load_kg: null,
  hang_s: 7, rest_s: 3, reps: 2, sets: 2, set_rest_s: 60, rest_after_s: null, effort: null, ...over,
});
const seeded = (id: string) => SEED_HANG_ITEMS.filter((i) => i.workout_id === id).map((i) => blockFrom(i as never));

/** Let the clock run in small steps, and collect the sets as they end. */
function go(run: HangRun, from: number, to: number): Array<[second: number, set: number]> {
  const out: Array<[number, number]> = [];
  for (let s = from; s <= to; s += 0.5) for (const set of run.advance(T0 + s * 1000)) out.push([s, set]);
  return out;
}

describe('the seeded workouts', () => {
  it('last as long as they say', () => {
    const minutes = SEED_HANG_WORKOUTS.map((w) => workoutSeconds(seeded(w.id!)));
    expect(minutes).toEqual([
      10 + 3 * (6 * 7 + 5 * 3) + 2 * 180, // repeaters
      10 + 20 * 10 + 19 * 20, // low load, "about 10 minutes"
      10 + 9 * 20 + 8 * 60, // three holds, "about 11 minutes"
      10 + 3 * (4 * 10 + 3 * 5) + 2 * 60, // intervals
      10 + 3 * 10 + 2 * 180, // max hangs
    ]);
  });
  it('run from start to end by themselves and log every set in full', () => {
    for (const w of SEED_HANG_WORKOUTS) {
      const blocks = seeded(w.id!);
      const run = new HangRun(blocks, T0);
      const ended = go(run, 0, workoutSeconds(blocks));
      expect(run.done, w.name!).toBe(true);
      expect(ended.map(([, set]) => set)).toEqual(setsOf(blocks).map((_, i) => i));
      expect(run.skipped).toBe(0);
      setsOf(blocks).forEach((s, i) => expect(run.row(i, w.protocol)).toMatchObject({ reps: s.of.reps, sets: 1, fail_s: null, hold_no: s.of.hold_no, protocol: w.protocol }));
    }
  });
});

describe('a run', () => {
  // ready 0-10, hang -17, rest -20, hang -27 (set 1), set rest -87, hang -94, rest -97, hang -104 (set 2)
  it('knows where it is and what comes next', () => {
    const run = new HangRun([block()], T0);
    expect(run.now).toEqual({ what: 'ready', set: 0, rep: 1 });
    go(run, 0, 18);
    expect(run.now).toEqual({ what: 'rest', set: 0, rep: 1 });
    expect(run.next).toEqual({ what: 'hang', set: 0, rep: 2 });
    expect(go(run, 18.5, 40)).toEqual([[27, 0]]);
    expect(run.now!.what).toBe('set rest');
    expect(run.next).toEqual({ what: 'hang', set: 1, rep: 1 });
  });

  it('coming off early records the seconds and goes to the rest', () => {
    const run = new HangRun([block()], T0);
    go(run, 0, 24);
    expect(run.cameOff(T0 + 24_400)).toEqual([0]); // the second hang began at 20
    expect(run.now!.what).toBe('set rest');
    expect(run.lastHang).toEqual({ seconds: 4, target: 7 });
    expect(run.row(0, 'repeaters')).toMatchObject({ reps: 1, fail_s: 4, hang_s: 7, set_rest_s: 60 });
    expect(run.correctLast(7)).toEqual([0]); // he did hold it
    expect(run.row(0, 'repeaters')).toMatchObject({ reps: 2, fail_s: null });
    expect(run.correctLast(99)).toEqual([0]);
    expect(run.row(0, 'repeaters').fail_s).toBeNull();
  });

  it('a correction in the middle of a set waits for the set to end', () => {
    const run = new HangRun([block()], T0);
    go(run, 0, 18);
    expect(run.correctLast(5)).toEqual([]);
    go(run, 18.5, 27);
    expect(run.row(0, 'repeaters')).toMatchObject({ reps: 1, fail_s: 5 });
  });

  it('a new load counts from the next set on, within its block', () => {
    const run = new HangRun([block({ sets: 3, added_load_kg: 5 }), block({ added_load_kg: 1 })], T0);
    go(run, 0, 30);
    run.setLoad(10);
    expect(run.sets.map((s) => s.of.added_load_kg)).toEqual([5, 10, 10, 1, 1]);
    expect(run.row(0, 'repeaters').added_load_kg).toBe(5);
  });

  it('skipping a set keeps the rest going, and the last one ends the workout', () => {
    const run = new HangRun([block({ sets: 3 })], T0);
    go(run, 0, 40);
    run.skipNextSet(T0 + 40_000);
    expect(run.next).toEqual({ what: 'hang', set: 2, rep: 1 });
    expect(run.countdown.view(T0 + 40_000).left).toBe(47); // still the same rest
    expect(go(run, 40.5, 120)).toEqual([[104, 2]]);
    expect([run.done, run.skipped]).toEqual([true, 1]);

    const short = new HangRun([block()], T0);
    go(short, 0, 40);
    short.skipNextSet(T0 + 40_000);
    expect([short.done, short.skipped]).toEqual([true, 1]);
  });

  it('ending early logs what was done, the set under way included', () => {
    const run = new HangRun([block()], T0);
    go(run, 0, 90);
    expect(run.end(T0 + 90_000)).toEqual([1]); // 3 seconds into the first hang of set 2
    expect(run.row(1, 'repeaters')).toMatchObject({ reps: 0, fail_s: 3 });
    expect([run.done, run.skipped]).toEqual([true, 0]);
    const resting = new HangRun([block()], T0);
    go(resting, 0, 50);
    expect(resting.end(T0 + 50_000)).toEqual([]); // set 1 was logged when it ended
    expect(resting.skipped).toBe(1);
    expect(new HangRun([block()], T0).end(T0 + 3000)).toEqual([]);
  });
});

describe('from the plan', () => {
  const item = (over: object) => ({ ...blankRow('PlanItems'), id: 'i', order: 1, item_type: 'hang' as const, ...over });
  const max = { protocol: 'max_hang' as const, items: SEED_HANG_ITEMS.filter((i) => i.workout_id === 'hw-max-hangs') as never[] };
  it('one row can prescribe a whole saved workout, with its own protocol', () => {
    const p = blocksFromPlan([item({ hang_workout_id: 'hw-max-hangs' })], (id) => (id === 'hw-max-hangs' ? max : null));
    expect(p).toMatchObject({ protocol: 'max_hang', assumed: [], blocks: [{ hold_no: 19, hang_s: 10, sets: 3, set_rest_s: 180 }] });
  });
  it('rows of numbers work too, and it says what it had to assume', () => {
    const p = blocksFromPlan([item({ sets: 3, reps: 6, duration_s: 7, rest_s: 3, edge_mm: 20, grip: 'half_crimp', load_kg: 2 })], () => null);
    expect(p.blocks).toMatchObject([{ hold_no: 19, edge_mm: 23, fingers: 'four', added_load_kg: 2, set_rest_s: null }]);
    expect(p.assumed).toEqual(['Hold 19 (23 mm edge), the closest to 20 mm', '3 minutes between sets']);
    expect(p.protocol).toBe('repeaters');
    expect(blocksFromPlan([item({ sets: 1, duration_s: 20, hold_no: 12 })], () => null)).toMatchObject({ assumed: [], blocks: [{ hold_no: 12, edge_mm: 12 }] });
  });
  it('a workout it does not know is named, not dropped in silence', () => {
    expect(blocksFromPlan([item({ hang_workout_id: 'hw-x' })], () => null)).toMatchObject({ blocks: [], assumed: [expect.stringContaining('hw-x')] });
  });
  it('blocks survive the trip to rows and back', () => {
    const b = block({ feet_on: true, added_load_kg: -5, effort: 'Easy' });
    expect(blockFrom(itemFrom(b, 2))).toEqual(b);
    expect(itemFrom(b, 2)).toMatchObject({ order: 2, workout_id: null });
    expect(nearestEdge(12).no).toBe(16);
  });
});

describe('leaving the app', () => {
  it('during a hang: stops there, and asks', () => {
    const run = new HangRun([block()], T0);
    go(run, 0, 13);
    run.hide(T0 + 13_000);
    run.show(T0 + 500_000);
    expect(run.asking).toBe(true);
    expect(run.advance(T0 + 500_000)).toEqual([]);
    run.answer(false, T0 + 501_000);
    expect(run.lastHang).toEqual({ seconds: 3, target: 7 });
    expect(run.countdown.view(T0 + 501_000)).toMatchObject({ left: 3 }); // the rest starts now
    const yes = new HangRun([block({ reps: 1 })], T0);
    go(yes, 0, 13);
    yes.hide(T0 + 13_000);
    expect(yes.answer(true, T0 + 90_000)).toEqual([0]);
    expect(yes.row(0, 'max_hang')).toMatchObject({ reps: 1, fail_s: null });
  });

  it('ending on a second "get ready" keeps the hangs already done in that set', () => {
    const run = new HangRun([block()], T0);
    go(run, 0, 18);
    run.hide(T0 + 18_000);
    run.show(T0 + 100_000);
    expect(run.now).toEqual({ what: 'ready', set: 0, rep: 2 });
    expect(run.end(T0 + 101_000)).toEqual([0]);
    expect(run.row(0, 'repeaters')).toMatchObject({ reps: 1, fail_s: null });
  });

  it('during a rest: the true time left, or a new "get ready" when it ran out', () => {
    const run = new HangRun([block()], T0);
    go(run, 0, 30);
    run.hide(T0 + 30_000);
    run.show(T0 + 50_000);
    expect(run.countdown.view(T0 + 50_000).left).toBe(37);
    run.hide(T0 + 51_000);
    run.show(T0 + 300_000);
    expect(run.now).toEqual({ what: 'ready', set: 1, rep: 1 });
    expect(run.countdown.view(T0 + 300_000).left).toBe(10);
    expect(go(run, 300, 340)).toEqual([[327, 1]]);
    expect(run.done).toBe(true);
  });
});

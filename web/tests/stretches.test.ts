import { describe, expect, it } from 'vitest';
import { MUSCLE_GROUPS } from '../../shared/schema';
import { SEED_EXERCISES, SEED_STRETCHES } from '../../shared/seed';
import type { PlanItem } from '../src/core/plan';
import { blankRow } from '../src/core/rows';
import { describeSet, type Exercise, type StrengthSet } from '../src/core/sets';
import { CUED, cueFor, describeLine, exerciseFacts, GROUP_LABEL, isStretch, lineFor, lineSeconds, onlyStretches, StretchRun, stretchesLeft, type Line } from '../src/core/stretches';

const library = new Map(SEED_EXERCISES.map((e) => [e.id, { ...blankRow('Exercises'), ...e } as Exercise]));
const find = (id: string) => library.get(id);
const ex = (id: string) => find(`ex-${id}`)!;
const line = (id: string, over: Partial<Line> = {}): Line => ({ ...lineFor(ex(id)), ...over });
const run = (...lines: Line[]) => new StretchRun(lines, (id) => !!find(id)!.unilateral, 0);
const item = (id: string, over: Partial<PlanItem> = {}): PlanItem => ({ ...blankRow('PlanItems'), id, order: 1, item_type: 'exercise', exercise_id: `ex-${id}`, ...over });
const set = (id: string, over: Partial<StrengthSet> = {}): StrengthSet => ({ ...blankRow('StrengthSets'), exercise_id: `ex-${id}`, set_type: 'work', duration_s: 30, ...over });
const S = 1000;

describe('the library', () => {
  it('has a held or moving stretch for every muscle group, each with a cue', () => {
    expect([...new Set(SEED_STRETCHES.map((s) => s.muscle_group))].sort()).toEqual([...MUSCLE_GROUPS].sort());
    expect(Object.keys(GROUP_LABEL)).toEqual([...MUSCLE_GROUPS]);
    expect(CUED.map((c) => `ex-${c}`).sort()).toEqual(SEED_STRETCHES.map((s) => s.id).sort());
    for (const t of ['static', 'dynamic']) expect(SEED_STRETCHES.filter((s) => s.stretch_type === t).length).toBeGreaterThan(9);
  });
  it('words facts, and puts the coach before his own notes before ours', () => {
    expect(exerciseFacts(ex('pigeon'))).toBe('Glutes, held stretch');
    expect(exerciseFacts(ex('back-squat'))).toBe('lower body, barbell');
    expect([isStretch(ex('pigeon')), isStretch(ex('plank')), isStretch(undefined)]).toEqual([true, false, false]);
    expect(cueFor(ex('pigeon'))).toMatch(/^Hips level/);
    expect(cueFor({ ...ex('pigeon'), notes: 'Mine' })).toBe('Mine');
    expect(cueFor({ ...ex('pigeon'), notes: 'Mine' }, 'Coach')).toBe('Coach');
    expect(cueFor({ ...ex('pigeon'), id: '01OWN' })).toBeNull();
  });
});

describe('lines', () => {
  it('take seconds or reps from the plan, and sensible numbers without one', () => {
    expect(line('pigeon')).toEqual({ exerciseId: 'ex-pigeon', sets: 1, seconds: 30, reps: null, text: null });
    expect(line('cat-cow')).toMatchObject({ seconds: null, reps: 10 });
    expect(lineFor(ex('cat-cow'), item('cat-cow', { duration_s: 40, sets: 2 }))).toMatchObject({ sets: 2, seconds: 40, reps: null });
    expect(lineFor(ex('leg-swings'), item('leg-swings', { reps: 12, text: 'Loose' }))).toMatchObject({ seconds: null, reps: 12, text: 'Loose' });
  });
  it('describe themselves and add up both sides', () => {
    expect(describeLine(line('pigeon', { sets: 2 }), ex('pigeon'))).toBe('2 x 30 s each side');
    expect(describeLine(line('cat-cow'), ex('cat-cow'))).toBe('10 reps');
    expect(lineSeconds(line('pigeon', { sets: 2 }), ex('pigeon'))).toBe(4 * 40);
  });
});

describe('what the plan still asks for', () => {
  const items = [item('leg-swings', { part: 'warmup' }), item('back-squat', { sets: 3 }), item('pigeon', { sets: 2 }), item('leg-swings', { part: 'cooldown' })];
  const left = (sets: StrengthSet[]) => stretchesLeft(items, sets, find).map((l) => [l.part, l.line.exerciseId, l.line.sets]);
  it('goes by part, ticks off the first ones first, and leaves the lifts out', () => {
    expect(left([])).toEqual([['warmup', 'ex-leg-swings', 1], ['main', 'ex-pigeon', 2], ['cooldown', 'ex-leg-swings', 1]]);
    expect(left([set('leg-swings', { side: 'both' }), set('pigeon', { side: 'both' })])).toEqual([['main', 'ex-pigeon', 1], ['cooldown', 'ex-leg-swings', 1]]);
  });
  it('counts left and right as one round, and one side alone as none', () => {
    expect(left([set('pigeon', { side: 'left' })])[1]).toEqual(['main', 'ex-pigeon', 2]);
    expect(left([set('pigeon', { side: 'left' }), set('pigeon', { side: 'right', duration_s: 20 })])[1]).toEqual(['main', 'ex-pigeon', 1]);
  });
  it('ignores items without a known exercise', () => {
    expect(stretchesLeft([item('nope'), { ...item('pigeon'), exercise_id: null }], [], find)).toEqual([]);
  });
  it('knows a session that has only been warmed up for', () => {
    expect([onlyStretches([], find), onlyStretches([set('pigeon')], find), onlyStretches([set('pigeon'), set('back-squat', { exercise_order: 2 })], find)]).toEqual([false, true, false]);
  });
});

describe('a routine while it runs', () => {
  it('leads through sides, rounds and stretches without a tap', () => {
    const r = run(line('pigeon', { sets: 2 }), line('cobra', { seconds: 20 }));
    expect(r.steps.map((s) => [s.line, s.set, s.side])).toEqual([[0, 0, 'left'], [0, 0, 'right'], [0, 1, 'left'], [0, 1, 'right'], [1, 0, null]]);
    expect([r.stretching, r.advance(9 * S), r.stretching, r.advance(10 * S), r.stretching]).toEqual([false, false, false, false, true]);
    expect(r.advance(40 * S)).toBe(true);
    expect(r.rounds()).toMatchObject([{ key: '0/0', side: 'left', seconds: 30 }]);
    r.advance(80 * S);
    expect(r.rounds()).toMatchObject([{ key: '0/0', side: 'both', seconds: 30 }]); // the same row, now for both sides
    r.advance(4 * 40 * S + 30 * S);
    expect(r.done).toBe(true);
    expect(r.rounds().map((x) => [x.line, x.side, x.seconds])).toEqual([[0, 'both', 30], [0, 'both', 30], [1, null, 20]]);
  });

  it('stopping early keeps the real time, and a slip of the finger counts as nothing', () => {
    const r = run(line('pigeon'), line('cobra'));
    r.next(4 * S); // start now, without the countdown
    expect(r.stretching).toBe(true);
    r.next(16 * S);
    r.advance(26 * S);
    r.next(28 * S);
    expect(r.rounds()).toMatchObject([{ key: '0/0', side: 'left', seconds: 12 }]);
    expect(r.line!.exerciseId).toBe('ex-cobra');
  });

  it('two sides held differently are two rows', () => {
    const r = run(line('pigeon'));
    r.advance(50 * S);
    r.next(70 * S);
    expect(r.done).toBe(true);
    expect(r.rounds().map((x) => [x.key, x.side, x.seconds])).toEqual([['0/0', 'left', 30], ['0/0/right', 'right', 20]]);
  });

  it('waits for a tap where reps are counted', () => {
    const r = run(line('cat-cow'), line('cobra'));
    r.advance(200 * S);
    expect([r.stretching, r.line!.reps]).toEqual([true, 10]);
    r.next(200 * S);
    expect(r.rounds()).toEqual([{ key: '0/0', line: 0, side: null, seconds: null, reps: 10 }]);
    expect(r.countdown.view(201 * S)).toMatchObject({ left: 9, phase: { kind: 'ready' } });
  });

  it('skips all that is left of a stretch, and ends with what was held so far', () => {
    const r = run(line('pigeon', { sets: 3 }), line('cobra'), line('puppy-pose'));
    r.skipLine(3 * S);
    expect(r.line!.exerciseId).toBe('ex-cobra');
    r.advance(13 * S);
    r.end(25 * S);
    expect([r.done, r.step, r.line]).toEqual([true, null, null]);
    expect(r.rounds().map((x) => [x.line, x.seconds])).toEqual([[1, 12]]);
    const reps = run(line('cat-cow'));
    reps.advance(12 * S);
    reps.end(20 * S);
    expect(reps.rounds()).toEqual([]); // nobody knows how many he did
  });

  it('stands still while paused', () => {
    const r = run(line('cobra'));
    r.advance(15 * S);
    r.countdown.pause(15 * S);
    expect(r.advance(500 * S)).toBe(false);
    r.countdown.resume(500 * S);
    r.advance(524 * S);
    expect(r.done).toBe(false);
    r.advance(525 * S);
    expect(r.rounds()).toMatchObject([{ seconds: 30 }]);
  });
});

it('a set shows what was counted, even if the exercise usually counts something else', () => {
  expect(describeSet(set('cat-cow', { duration_s: 40 }), ex('cat-cow'), 'kg')).toBe('40 s');
  expect(describeSet(set('leg-swings', { duration_s: null, reps: 12, side: 'both' }), ex('leg-swings'), 'kg')).toBe('12 reps');
});

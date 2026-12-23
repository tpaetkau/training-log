import { describe, expect, it } from 'vitest';
import type { Children } from '../../shared/api';
import { withGrade } from '../src/core/climbs';
import { climbKinds, gradeTicks, climbProgress, exerciseProgress, exercisesDone, gradeNear, hangProgress, lastWeeks, ticksFor, weekTotals, type Past } from '../src/core/progress';
import { blankRow } from '../src/core/rows';

const WEEKS = lastWeeks('2026-12-23', 4); // Nov 30, Dec 7, Dec 14, Dec 21
let n = 0;
const past = (date: string, children: Children = {}, row: object = {}): Past => ({ session: { ...blankRow('Sessions'), id: `s${++n}`, date, session_type: 'strength', ...row }, children });
const set = (row: object) => ({ ...blankRow('StrengthSets'), id: `x${++n}`, exercise_id: 'e', set_type: 'work' as const, ...row });
const climb = (discipline: string, grade: string, result: string, row: object = {}) =>
  ({ ...blankRow('ClimbEntries'), id: `c${++n}`, discipline, ...withGrade(grade, discipline === 'boulder' ? 'v' : 'yds'), result, attempts: 1, laps: 1, ...row }) as never;
const hang = (row: object) => ({ ...blankRow('HangSets'), id: `h${++n}`, protocol: 'max_hang' as const, edge_mm: 23, grip: 'half_crimp' as const, hang_s: 10, reps: 1, sets: 3, ...row });
const exercise = (row: object = {}) => ({ ...blankRow('Exercises'), id: 'e', name: 'Test lift', measure: 'reps' as const, unilateral: false, bodyweight: false, ...row });
const values = (marks: Array<{ value: number }>) => marks.map((m) => m.value);

describe('weeks', () => {
  it('ends with this week, and starts on Mondays', () => {
    expect(WEEKS).toEqual(['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21']);
  });

  it('adds up hours and sessions per type, and owns up to missing durations', () => {
    const rows = [
      past('2026-12-21', {}, { duration_min: 60 }),
      past('2026-12-20', {}, { duration_min: 90, session_type: 'run' }), // a Sunday, so last week
      past('2026-12-14', {}, { duration_min: 45 }),
      past('2026-12-15', {}, { duration_min: null }),
      past('2026-11-29', {}, { duration_min: 600 }), // before the range
      past('2026-12-28', {}, { duration_min: 600 }), // after it
    ].map((p) => p.session);
    const t = weekTotals(rows, WEEKS, 'hours');
    expect(values(t.total)).toEqual([0, 0, 2.25, 1]);
    expect(t.byType.map((b) => [b.type, values(b.marks)])).toEqual([['run', [0, 0, 1.5, 0]], ['strength', [0, 0, 0.75, 1]]]);
    expect(t.untimed).toBe(1);
    expect(t.total[2]!.text).toBe('2.3 h');
    expect(weekTotals(rows, WEEKS, 'sessions').total.map((m) => m.text)).toEqual(['0 sessions', '0 sessions', '3 sessions', '1 session']);
  });
});

describe('an exercise', () => {
  const history = [
    past('2026-12-21', { StrengthSets: [set({ reps: 3, load_kg: 100 }), set({ reps: 5, load_kg: 100 }), set({ reps: 8, load_kg: 80 }), set({ reps: 5, load_kg: 140, set_type: 'warmup' })] }),
    past('2026-12-08', { StrengthSets: [set({ reps: 5, load_kg: 90 }), set({ reps: null, load_kg: 200 }), set({ exercise_id: 'other', reps: 5, load_kg: 300 })] }),
  ];
  it('takes the heaviest set, then the most reps, without warm-ups or unfinished sets', () => {
    const p = exerciseProgress(history, exercise(), WEEKS, 'kg');
    expect(p.top).toEqual([{ date: '2026-12-08', value: 90, text: '5 @ 90 kg' }, { date: '2026-12-21', value: 100, text: '5 @ 100 kg' }]);
    expect(values(p.volume)).toEqual([0, 450, 0, 300 + 500 + 640]);
    expect(p.volume[3]!.text).toBe('1,440 kg');
    expect(exerciseProgress(history, exercise(), WEEKS, 'lb')).toMatchObject({ topUnit: 'lb', volumeUnit: 'lb' });
    expect(values(exerciseProgress(history, exercise(), WEEKS, 'lb').volume)[1]).toBe(992);
    expect(exercisesDone(history, WEEKS[0]!)).toEqual(['e', 'other']);
  });
  it('counts reps for bodyweight moves, and shows added load or help', () => {
    const h = [past('2026-12-21', { StrengthSets: [set({ reps: 5, load_kg: -10 }), set({ reps: 8, load_kg: -20 })] })];
    const p = exerciseProgress(h, exercise({ bodyweight: true }), WEEKS, 'kg');
    expect(p).toMatchObject({ topUnit: 'kg', top: [{ value: -10 }], volumeUnit: 'reps', repsOnly: true });
    expect(values(p.volume)).toEqual([0, 0, 0, 13]);
    const plain = exerciseProgress([past('2026-12-21', { StrengthSets: [set({ reps: 5 }), set({ reps: 9 })] })], exercise({ bodyweight: true }), WEEKS, 'kg');
    expect(plain).toMatchObject({ topUnit: 'reps', top: [{ value: 9 }] });
  });
  it('counts both sides, however they were logged', () => {
    const one = [past('2026-12-21', { StrengthSets: [set({ reps: 5, load_kg: 20, side: 'both' })] })];
    const two = [past('2026-12-21', { StrengthSets: [set({ reps: 5, load_kg: 20, side: 'left' }), set({ reps: 5, load_kg: 20, side: 'right' })] })];
    for (const h of [one, two]) expect(values(exerciseProgress(h, exercise({ unilateral: true }), WEEKS, 'kg').volume)[3]).toBe(200);
    expect(values(exerciseProgress(one, exercise(), WEEKS, 'kg').volume)[3]).toBe(100);
  });
  it('measures holds in seconds', () => {
    const p = exerciseProgress([past('2026-12-21', { StrengthSets: [set({ duration_s: 40 }), set({ duration_s: 60 })] })], exercise({ measure: 'time' }), WEEKS, 'kg');
    expect(p).toMatchObject({ topUnit: 's', top: [{ value: 60 }], volumeUnit: 's', repsOnly: false });
    expect(values(p.volume)[3]).toBe(100);
  });
});

describe('climbing', () => {
  const project = climb('lead', '5.11a', 'fall', { laps: 0 }) as { id: string };
  const history = [
    past('2026-12-08', { ClimbEntries: [climb('lead', '5.10a', 'flash', { laps: 3 }), project as never] }),
    past('2026-12-15', { ClimbEntries: [climb('lead', '5.11a', 'send', { first_entry_id: project.id }), climb('auto_belay', '5.12a', 'send', { laps: 4 }), climb('boulder', 'V3', 'send')] }),
    past('2026-12-21', { ClimbEntries: [climb('lead', '5.11a', 'repeat', { first_entry_id: project.id }), climb('lead', '5.10a', 'send')] }),
  ];
  it('keeps kinds apart, and tries apart from sends', () => {
    expect(climbKinds(history, WEEKS[0]!)).toEqual(['lead', 'top_rope', 'boulder']);
    const p = climbProgress(history, 'lead', WEEKS);
    expect(values(p.laps)).toEqual([0, 3, 1, 2]);
    expect(values(p.sends)).toEqual([0, 1, 1, 2]);
    expect(p.hardest).toEqual([
      { date: '2026-12-07', value: 11, text: '5.11a tried', open: true },
      { date: '2026-12-07', value: 10, text: '5.10a sent' },
      { date: '2026-12-14', value: 11, text: '5.11a sent' },
      { date: '2026-12-21', value: 11, text: '5.11a sent' },
    ]);
  });
  it('counts a climb once in the pyramid, however often it was sent', () => {
    expect(climbProgress(history, 'lead', WEEKS).pyramid).toEqual([{ grade: '5.11a', count: 1 }, { grade: '5.10a', count: 2 }]);
  });
  it('adds up all climbing without mixing grades', () => {
    const p = climbProgress(history, 'all', WEEKS);
    expect(values(p.laps)).toEqual([0, 3, 6, 2]);
    expect(p).toMatchObject({ hardest: [], pyramid: [] });
  });
  it('labels the axis in the grades he uses', () => {
    expect([gradeNear(9, 'yds'), gradeNear(11, 'yds'), gradeNear(11, 'french'), gradeNear(4, 'v'), gradeNear(-1, 'v')]).toEqual(['5.9', '5.11a', '6c', 'V4', 'VB']);
  });
});

describe('hangs', () => {
  it('one line per edge, grip and protocol, with the heaviest load held', () => {
    const history = [
      past('2026-12-08', { HangSets: [hang({ added_load_kg: 5 }), hang({ added_load_kg: 10, reps: 0, fail_s: 4 }), hang({ protocol: 'low_load', feet_on: true })] }),
      past('2026-12-15', { HangSets: [hang({ added_load_kg: 7.5 }), hang({ added_load_kg: null }), hang({ protocol: 'repeaters', hang_s: 7, reps: 6, fingers: 'front_three' })] }),
      past('2026-12-21', { HangSets: [hang({ added_load_kg: 7.5, fingers: 'four', hands: 'both' })] }),
    ];
    const lines = hangProgress(history, WEEKS[0]!, 'kg');
    expect(lines.map((l) => [l.title, l.detail, values(l.marks)])).toEqual([
      ['23 mm, half crimp', 'Max hangs, 10 s', [5, 7.5, 7.5]],
      ['23 mm, half crimp, front three', 'Repeaters, 7 s', [0]],
    ]);
    expect(lines.flatMap((l) => l.marks.map((m) => m.text))).toEqual(['+5 kg, 3 x 10 s', '+7.5 kg, 3 x 10 s', '+7.5 kg, 3 x 10 s', 'Body weight, 3 x 6 x 7 s']);
    expect(hangProgress([past('2026-12-21', { HangSets: [hang({ edge_mm: null, hold_no: 1, grip: 'pinch' })] })], WEEKS[0]!, 'kg')[0]!.title).toBe('Variable pinches, pinch');
  });
});

describe('the axis', () => {
  it('uses round numbers that cover everything', () => {
    expect(ticksFor([0, 3.2, 7.9], { zero: true })).toEqual([0, 2, 4, 6, 8]);
    expect(ticksFor([185, 205])).toEqual([185, 190, 195, 200, 205]);
    expect(ticksFor([100])).toEqual([99, 99.5, 100, 100.5, 101]);
    expect(ticksFor([10, 11], { whole: true })).toEqual([10, 11]);
    expect(ticksFor([8, 8], { whole: true })).toEqual([7, 8, 9]);
    expect(ticksFor([], { zero: true })).toEqual([0, 0.5, 1]);
    expect(ticksFor([0, 0], { zero: true, whole: true })).toEqual([0, 1]);
    expect(gradeTicks([-1, 7])).toEqual([-1, 1, 3, 5, 7]);
    expect(gradeTicks([10.25, 10.25])).toEqual([10, 11]);
    for (const top of [1, 7, 13, 99, 1234, 98765]) {
      const t = ticksFor([0, top], { zero: true });
      expect(t[0]).toBe(0);
      expect(t.at(-1)!).toBeGreaterThanOrEqual(top);
      expect(t.length).toBeLessThanOrEqual(5);
    }
  });
});

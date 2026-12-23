import { describe, expect, it } from 'vitest';
import { gradeIndex, gradesOf } from '../../shared/grades';
import { withGrade, type Climb } from '../src/core/climbs';
import { addLap, addTry, endingsFor, fromProject, gradeWindow, newClimb, projectsAt, resultsFor, setResult, summarizeGym, YDS_NUMBERS } from '../src/core/gym';

let n = 0;
const climb = (grade: string, over: Partial<Climb> = {}): Climb => ({ ...newClimb('lead', grade, 'yds', 14, 1), id: `c${++n}`, ...over });
const v = (grade: string, over: Partial<Climb> = {}) => ({ ...climb('5.9'), discipline: 'boulder' as const, ...withGrade(grade, 'v'), height_m: null, ...over });

describe('what a tap does', () => {
  it('a send counts as one lap, a fall as none, and laps change nothing else', () => {
    const c = climb('5.10b');
    expect(c).toMatchObject({ attempts: 1, laps: 0, result: null, grade_index: 10.25 });
    const sent = setResult(c, 'flash');
    expect(sent).toMatchObject({ result: 'flash', attempts: 1, laps: 1 });
    expect(addLap(addLap(sent))).toEqual({ ...sent, laps: 3 });
    expect(setResult(c, 'fall').laps).toBe(0);
    expect(setResult(sent, 'fall').laps).toBe(0); // a slip of the finger, corrected
    expect(setResult(addLap(sent), 'send').laps).toBe(2);
  });
  it('a second try rules out onsight and flash', () => {
    const c = climb('5.10b');
    expect(resultsFor(c).map((r) => r.result)).toEqual(['onsight', 'flash', 'send', 'fall', 'hang', 'working']);
    expect(resultsFor(addTry(c)).map((r) => r.result)).toEqual(['send', 'fall', 'hang', 'working']);
    expect(addTry(setResult(c, 'onsight'))).toMatchObject({ attempts: 2, result: 'send' });
    expect(addTry(setResult(c, 'fall'))).toMatchObject({ attempts: 2, result: 'fall', laps: 0 });
  });
});

describe('grade buttons', () => {
  it('plus and minus grades sort in between their letters, and hex among V grades', () => {
    const order = (list: string[], system: 'yds') => [...list].sort((a, b) => gradeIndex(a, system)! - gradeIndex(b, system)!);
    expect(order(['5.10d', '5.10+', '5.10', '5.9+', '5.10-', '5.11a', '5.10a', '5.9', '5.10b', '5.10c'], 'yds')).toEqual(['5.9', '5.9+', '5.10a', '5.10-', '5.10b', '5.10', '5.10c', '5.10+', '5.10d', '5.11a']);
    expect(gradesOf('hex')).toEqual(['1 hex', '2 hex', '3 hex', '4 hex', '5 hex', '6 hex', '7 hex']);
    expect(gradeIndex('3 hex', 'hex')).toBe(gradeIndex('V3', 'v'));
    expect(gradeIndex('1 hex', 'hex')!).toBeGreaterThan(gradeIndex('VB', 'v')!);
  });
  it('offers letters from 5.10 up, and the endings used here first', () => {
    expect(YDS_NUMBERS[0]).toBe('5.5');
    expect(YDS_NUMBERS.at(-1)).toBe('5.15');
    expect(endingsFor('5.9', [])).toEqual(['', '-', '+']);
    expect(endingsFor('5.11', [climb('5.10a'), climb('5.10+'), climb('5.9')])).toEqual(['', '+', 'a', '-', 'b', 'c', 'd']);
    for (const number of YDS_NUMBERS) for (const e of endingsFor(number, [])) expect(gradeIndex(number + e, 'yds'), number + e).not.toBeNull();
  });
  it('opens near the grades he logs most, and can move both ways to the end', () => {
    const w = gradeWindow('v', [v('V4'), v('V5'), v('V5')], 8);
    expect(w).toEqual({ grades: ['V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7'].map((_, i) => `V${i + 1}`), easier: true, harder: true });
    expect(gradeWindow('v', [], 8, -9)).toMatchObject({ grades: expect.arrayContaining(['VB']), easier: false });
    expect(gradeWindow('v', [], 8, 9)).toMatchObject({ grades: expect.arrayContaining(['V17']), harder: false });
    expect(gradeWindow('hex', [], 8)).toMatchObject({ easier: false, harder: false });
  });
});

describe('projects', () => {
  const first = climb('5.12a', { id: 'p1', result: 'fall', attempts: 2, hold_color: 'red', wall: 'Cave' });
  const again = climb('5.12a', { id: 'p2', result: 'hang', attempts: 3, first_entry_id: 'p1' });
  const past = [{ date: '2026-12-01', climbs: [first, climb('5.10a', { result: 'send' })] }, { date: '2026-12-10', climbs: [again] }];

  it('list what was not sent, with all tries and sessions, and link back to the first row', () => {
    const list = projectsAt(past, '2026-12-20', [], []);
    expect(list).toMatchObject([{ root: 'p1', tries: 5, sessions: 2, lastTried: '2026-12-10' }]);
    expect(fromProject(list[0]!, 14, 3)).toMatchObject({ id: null, first_entry_id: 'p1', grade: '5.12a', attempts: 1, laps: 0, result: null, order: 3 });
  });
  it('drop out once sent, dismissed, on today’s list, or untouched for 8 weeks', () => {
    const sent = climb('5.12a', { result: 'send', first_entry_id: 'p1' });
    expect(projectsAt([...past, { date: '2026-12-15', climbs: [sent] }], '2026-12-20', [], [])).toEqual([]);
    expect(projectsAt(past, '2026-12-20', ['p1'], [])).toEqual([]);
    expect(projectsAt(past, '2026-12-20', [], [climb('5.12a', { first_entry_id: 'p1' })])).toEqual([]);
    expect(projectsAt(past, '2027-02-04', [], [])).toHaveLength(1); // 56 days
    expect(projectsAt(past, '2027-02-05', [], [])).toEqual([]);
  });
});

describe('summary', () => {
  it('tells led from attempted, and counts climbs, laps and tries apart', () => {
    const s = summarizeGym([
      climb('5.11a', { result: 'send', attempts: 2, laps: 1 }),
      climb('5.12a', { result: 'fall', attempts: 3 }),
      climb('5.10a', { result: 'flash', laps: 3 }),
      climb('5.11d', { discipline: 'top_rope', result: 'send', laps: 1 }),
      climb('5.12c', { discipline: 'auto_belay', result: 'hang' }),
      v('V4', { result: 'send', laps: 1 }),
      v('V6', { result: 'working' }),
    ]);
    expect(s).toEqual({ hardestLed: '5.11a', hardestAttempted: '5.12a', hardestTopRope: '5.11d', hardestBoulder: 'V4', climbs: 7, laps: 6, tries: 10, vert: 70, needsHeight: false });
  });
  it('a clean top rope is no lead, and no height means no guess', () => {
    expect(summarizeGym([climb('5.11a', { result: 'top_rope_clean' })]).hardestLed).toBeNull();
    expect(summarizeGym([climb('5.9', { result: 'send', laps: 2, height_m: null })])).toMatchObject({ vert: null, needsHeight: true });
    expect(summarizeGym([v('V2', { result: 'send' })])).toMatchObject({ vert: null, needsHeight: false });
  });
});

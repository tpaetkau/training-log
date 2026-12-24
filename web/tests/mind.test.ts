import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { blankRow } from '../src/core/rows';
import { amountDone, COURSE, cueAt, dayFor, describeMind, GROUPS, HABITS, habitView, lengthNear, lengthsOf, nextInCourse, programOf, PROGRAMS, type Cue, type MindRow } from '../src/core/mind';

const [morning, meditation, evening] = HABITS as [(typeof HABITS)[0], (typeof HABITS)[0], (typeof HABITS)[0]];
const row = (date: string, program: string | null, over: Partial<MindRow> = {}): MindRow => ({
  ...blankRow('Mindfulness'), id: `${date}/${program}`, date, program, kind: program?.startsWith('scan') ? 'body_scan' : 'meditation', title: programOf(program)?.title ?? 'Meditation', completed: true, ...over,
});

describe('habits', () => {
  const rows = [row('2026-12-10', 'course-1'), row('2026-12-12', 'course-2'), row('2026-12-13', 'silent'), row('2026-12-14', 'course-3', { completed: false }), row('2026-12-13', 'scan-evening')];
  it('count days in a row, and today only breaks them once it is over', () => {
    expect(habitView(rows, meditation, '2026-12-14')).toMatchObject({ today: false, streak: 2, week: 3 });
    expect(habitView([...rows, row('2026-12-14', 'silent')], meditation, '2026-12-14')).toMatchObject({ today: true, streak: 3, week: 4 });
    expect(habitView(rows, meditation, '2026-12-15')).toMatchObject({ today: false, streak: 0 });
  });
  it('show four weeks, today last', () => {
    const { days } = habitView(rows, meditation, '2026-12-14');
    expect([days.length, days[0]!.date, days[27]!.date, days.filter((d) => d.done).length]).toEqual([28, '2026-11-17', '2026-12-14', 3]);
  });
  it('tell the scans apart, with or without the app', () => {
    const own = (title: string) => row('2026-12-14', null, { kind: 'body_scan', title });
    expect([own('Evening body scan'), own('Morning body scan'), row('2026-12-14', 'scan-morning')].map((r) => [morning.counts(r), meditation.counts(r), evening.counts(r)])).toEqual([
      [false, false, true], [true, false, false], [true, false, false],
    ]);
  });
  it('an evening after midnight belongs to the day before, a morning never does', () => {
    const late = new Date(2026, 11, 15, 0, 40);
    expect([dayFor('scan-evening', late), dayFor(null, late), dayFor('scan-morning', late)]).toEqual(['2026-12-14', '2026-12-14', '2026-12-15']);
    expect(dayFor('scan-evening', new Date(2026, 11, 15, 4, 0))).toBe('2026-12-15');
  });
  it('done means four fifths of it', () => {
    expect(amountDone(480, 600)).toEqual({ done_min: 8, completed: true });
    expect(amountDone(479, 600)).toEqual({ done_min: 8, completed: false });
    expect(amountDone(700, 600)).toEqual({ done_min: 10, completed: true });
  });
  it('the course goes on after the last session he finished', () => {
    expect(nextInCourse([])!.id).toBe('course-1');
    expect(nextInCourse([row('2026-12-01', 'course-1'), row('2026-12-02', 'course-2', { completed: false })])!.id).toBe('course-2');
    expect(nextInCourse(COURSE.map((p) => row('2026-12-01', p.id)))).toBeNull();
  });
  it('words an entry', () => {
    expect(describeMind(row('2026-12-14', 'silent', { planned_min: 10, done_min: 10, calm_before: 2, calm_after: 4 }))).toBe('10 min, calm 2 to 4');
    expect(describeMind(row('2026-12-14', 'silent', { planned_min: 10, done_min: 3.2, completed: false }))).toBe('3 min, stopped early, of 10');
    expect(describeMind(row('2026-12-14', null, { done_min: 20, calm_after: 5 }))).toBe('20 min, calm 5');
  });
});

it('finds the words and the picture of a moment', () => {
  const cues: Cue[] = [[6, 'Hello.', 'breath'], [12, 'Turn your head.', 'mob-head-turn'], [20, 'And back.']];
  expect([cueAt(cues, 0), cueAt(cues, 6), cueAt(cues, 19.9), cueAt(cues, 300)]).toEqual([
    { text: null, look: 'breath' }, { text: 'Hello.', look: 'breath' }, { text: 'Turn your head.', look: 'mob-head-turn' }, { text: 'And back.', look: 'mob-head-turn' },
  ]);
});

describe('the recordings', () => {
  const folder = join(import.meta.dirname, '../public/voice');
  const all = PROGRAMS.flatMap((p) => lengthsOf(p).map((minutes) => ({ p, minutes, name: `${p.id}-${minutes}` })));
  /** The length in the file's own header. */
  const secondsOf = (file: Buffer) => {
    const at = file.indexOf('mvhd') + 4;
    return file[at] === 1 ? Number(file.readBigUInt64BE(at + 24)) / file.readUInt32BE(at + 20) : file.readUInt32BE(at + 16) / file.readUInt32BE(at + 12);
  };
  it('cover both scans, the course, every group and several lengths', () => {
    expect(PROGRAMS.filter((p) => p.group === 'scan').map((p) => lengthsOf(p))).toEqual([[5, 10, 15, 20], [5, 10, 15, 20]]);
    expect(COURSE.map((p) => p.id)).toEqual(Array.from({ length: 10 }, (_, i) => `course-${i + 1}`));
    for (const { group } of GROUPS) expect(PROGRAMS.some((p) => p.group === group), group).toBe(true);
    expect(new Set(PROGRAMS.map((p) => p.title)).size).toBe(PROGRAMS.length);
    expect([lengthNear(programOf('breathing-space')!, 20), lengthNear(programOf('drift-off')!, 5)]).toEqual([10, 10]);
  });
  it('are exactly as long as they say, and nothing extra is shipped', () => {
    expect(readdirSync(folder).sort()).toEqual(all.flatMap((a) => [`${a.name}.json`, `${a.name}.m4a`]).sort());
    let bytes = 0;
    for (const { p, minutes, name } of all) {
      const file = readFileSync(join(folder, `${name}.m4a`));
      bytes += file.length;
      expect(file.length, name).toBe(p.files[minutes]!.bytes);
      expect(Math.abs(secondsOf(file) - minutes * 60), name).toBeLessThan(0.5);
    }
    expect(bytes).toBeLessThan(80e6);
  });
  it('have their words in order, inside the recording, and a picture for every movement', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, length: 0 });
    vi.stubGlobal('document', { addEventListener: () => {} });
    vi.stubGlobal('location', { hash: '' });
    vi.stubGlobal('addEventListener', () => {});
    const { framesOf } = await import('../src/screens/mind');
    for (const { minutes, name } of all) {
      const cues = JSON.parse(readFileSync(join(folder, `${name}.json`), 'utf8')) as Cue[];
      cues.forEach(([at, text, look], i) => {
        expect(at, name).toBeGreaterThan(i ? cues[i - 1]![0] + 1 : 0);
        expect(at, name).toBeLessThan(minutes * 60 - 1);
        expect(text, name).not.toMatch(/[—~|@]/);
        if (look && look !== 'breath') {
          const files = framesOf(look);
          expect(files.length, look).toBeGreaterThan(1);
          for (const f of files) expect(existsSync(join(folder, '..', f)), f).toBe(true);
        }
      });
    }
    vi.unstubAllGlobals();
  });
  it('the movements are small drawings without scripts', () => {
    const moves = join(folder, '../moves');
    for (const f of readdirSync(moves)) {
      expect(statSync(join(moves, f)).size, f).toBeLessThan(6000);
      expect(readFileSync(join(moves, f), 'utf8'), f).not.toMatch(/<script|href|url\(|on\w+=/i);
    }
  });
});

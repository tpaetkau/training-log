import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { missingSteps, stepsFrom } from '../apps-script/src/migrations';
import { runSetup } from '../apps-script/src/setup';
import { cellsToRow } from '../shared/cells';
import { headersOf, SCHEMA_VERSION, TABS, type TabDef } from '../shared/schema';
import { SEED_EXERCISES, SEED_STRETCHES } from '../shared/seed';
import { FakeSpreadsheet, stubGoogle } from './fake-spreadsheet';
import { V1_COLUMNS } from './schema-v1';

const NOW = '2027-01-01T08:00:00.000-07:00';
const run = (ss: FakeSpreadsheet) => runSetup(ss as never);

/** A version 1 Sheet in use: every tab full of values that are easy to recognize. */
function version1(): FakeSpreadsheet {
  const ss = new FakeSpreadsheet();
  for (const [name, columns] of Object.entries(V1_COLUMNS)) {
    ss.insertSheet(name);
    const t = ss.tab(name);
    t.maxColumns = columns.length;
    t.cells = [[...columns], ...[1, 2, 3].map((n) => columns.map((c) => (c === 'deleted' ? n === 2 : c === 'order' ? n : `${name}.${c}.${n}`)))];
  }
  ss.tab('Meta').cells = [[...V1_COLUMNS.Meta!], ['schema_version', '1', 'then', 'then'], ['timezone', 'America/Vancouver', 'then', 'then']];
  return ss;
}

beforeEach(() => stubGoogle(NOW));
afterEach(() => void vi.unstubAllGlobals());

describe('from version 1 to the newest', () => {
  it('keeps every old value, in the same place', () => {
    const ss = version1();
    const before = structuredClone(Object.fromEntries(ss.tabs.map((t) => [t.name, t.cells])));
    run(ss);
    for (const [name, cells] of Object.entries(before)) {
      if (name === 'README') continue; // rewritten on purpose
      cells.forEach((row, i) => {
        if (name === 'Meta' && i === 1) return;
        expect(ss.tab(name).cells[i]!.slice(0, row.length), `${name} row ${i + 1}`).toEqual(row);
      });
      // Setup may add rows below: missing settings, and the stretches.
      if (name !== 'Settings' && name !== 'Exercises') expect(ss.tab(name).cells, name).toHaveLength(cells.length);
    }
  });

  it('adds the new columns at the right, the new tabs with their workouts, and the version last', () => {
    const ss = version1();
    const { log } = run(ss);
    expect(ss.tabs.map((t) => t.name)).toEqual(TABS.map((t) => t.name));
    for (const t of TABS as readonly TabDef[]) expect(ss.tab(t.name).cells[0], t.name).toEqual(headersOf(t.name));
    expect(ss.tab('HangSets').cells[1]!.slice(17)).toEqual([]); // blank, not guessed
    expect(ss.tab('HangWorkouts').cells).toHaveLength(6);
    expect(ss.tab('HangWorkoutItems').cells).toHaveLength(1 + 18);
    expect(ss.tab('Meta').cells[1]).toEqual(['schema_version', String(SCHEMA_VERSION), 'then', NOW]);
    expect(log.join('\n')).toMatch(/Updated the Sheet from version 1 to 4/);
  });

  it('changes nothing the second time', () => {
    const ss = version1();
    run(ss);
    const after = structuredClone(ss.tabs.map((t) => t.cells));
    expect(run(ss).log).toEqual([]);
    expect(ss.tabs.map((t) => t.cells)).toEqual(after);
  });

  it('stops before touching anything when a column was moved', () => {
    const ss = version1();
    ss.tab('Sessions').cells[0]!.reverse();
    const before = structuredClone(ss.tabs.map((t) => t.cells));
    expect(() => run(ss)).toThrow(/without changing anything[\s\S]*Sessions/);
    expect(ss.tabs.map((t) => t.cells)).toEqual(before);
  });

  it('runs again after stopping halfway, because the version is written last', () => {
    const ss = version1();
    const works = ss.setActiveSheet; // called after the tabs are filled, before the version is written
    ss.setActiveSheet = () => {
      throw new Error('Service Spreadsheets failed');
    };
    expect(() => run(ss)).toThrow('Service');
    expect(ss.tab('Meta').cells[1]![1]).toBe('1');
    ss.setActiveSheet = works;
    run(ss);
    expect(ss.tab('Meta').cells[1]![1]).toBe(String(SCHEMA_VERSION));
    expect(ss.tab('Exercises').cells).toHaveLength(4 + SEED_STRETCHES.length); // once, not twice
    expect(ss.tab('HangWorkouts').cells).toHaveLength(6);
  });
});

describe('from version 2 to 4, as on the real Sheet', () => {
  /** The library of a Sheet in use: seeded before there were new stretches, then changed by hand. */
  function version2(): FakeSpreadsheet {
    const ss = new FakeSpreadsheet();
    run(ss);
    const t = ss.tab('Exercises');
    const old = new Set(['ex-back-squat', 'ex-pigeon', 'ex-calf-stretch', 'ex-cat-cow']);
    const width = headersOf('Exercises').indexOf('stretch_type');
    t.cells = [t.cells[0]!, ...t.cells.slice(1).filter((r) => old.has(String(r[0])))].map((r) => r.slice(0, width));
    const at = headersOf('Exercises').indexOf('name');
    t.cells.find((r) => r[0] === 'ex-pigeon')![at] = 'My pigeon';
    t.cells.push(['01OWN', 'Own stretch', 'mobility', '', 'time', true, false, '=not a formula', 'tyler', false, 'then', 'then', false]);
    ss.tab('PlanItems').cells[0]!.splice(headersOf('PlanItems').indexOf('part'));
    ss.tabs = ss.tabs.filter((x) => x.name !== 'Mindfulness');
    ss.tab('Settings').cells = ss.tab('Settings').cells.filter((r) => !String(r[0]).startsWith('habit_'));
    ss.tab('Meta').cells[1]![1] = '2';
    return ss;
  }
  const library = (ss: FakeSpreadsheet) => new Map(ss.tab('Exercises').cells.slice(1).map((c) => [c[0], cellsToRow('Exercises', c)]));

  it('adds the stretches the Sheet lacks, and marks the ones it has', () => {
    const ss = version2();
    const before = structuredClone(ss.tab('Exercises').cells);
    expect(run(ss).log.join('\n')).toMatch(/from version 2 to 4: added stretches[\s\S]*mindfulness log/);
    const rows = library(ss);
    for (const s of SEED_STRETCHES) expect(rows.get(s.id), s.id).toMatchObject({ stretch_type: s.stretch_type, muscle_group: s.muscle_group, deleted: false });
    expect(rows.get('ex-pigeon')).toMatchObject({ name: 'My pigeon', created_at: NOW });
    expect(rows.get('ex-back-squat')).toMatchObject({ stretch_type: null, muscle_group: 'quads', pattern: 'squat' });
    expect(rows.get('01OWN')).toMatchObject({ name: 'Own stretch', notes: '=not a formula', stretch_type: null });
    // Every old cell is as it was, and no id appears twice.
    before.forEach((r, i) => expect(ss.tab('Exercises').cells[i]!.slice(0, r.length)).toEqual(r));
    expect(rows.size).toBe(ss.tab('Exercises').cells.length - 1);
    expect(ss.tab('PlanItems').cells[0]).toEqual(headersOf('PlanItems'));
    expect(ss.tab('Mindfulness').cells).toEqual([headersOf('Mindfulness')]);
    expect(ss.tab('Settings').cells.map((r) => r[0])).toContain('habit_meditation');
  });

  it('leaves a type alone that is filled in already', () => {
    const ss = version2();
    const t = ss.tab('Exercises');
    t.cells[0] = headersOf('Exercises');
    const at = headersOf('Exercises').indexOf('stretch_type');
    t.cells.find((r) => r[0] === 'ex-calf-stretch')![at - 1] = '';
    t.cells.find((r) => r[0] === 'ex-calf-stretch')![at] = 'dynamic';
    run(ss);
    expect(library(ss).get('ex-calf-stretch')).toMatchObject({ stretch_type: 'dynamic', muscle_group: 'calves' });
  });
});

describe('a new Sheet', () => {
  it('gets everything at the newest version', () => {
    const ss = new FakeSpreadsheet();
    ss.insertSheet('Sheet1');
    run(ss);
    expect(ss.tabs.map((t) => t.name)).toEqual(TABS.map((t) => t.name));
    expect(ss.tab('Meta').cells[1]![1]).toBe(String(SCHEMA_VERSION));
    expect(ss.tab('Exercises').cells).toHaveLength(1 + SEED_EXERCISES.length);
  });
});

describe('versions', () => {
  it('knows the way from every older version, and refuses newer or odd ones', () => {
    for (let v = 1; v <= SCHEMA_VERSION; v++) expect(missingSteps(String(v))).toBeNull();
    expect(stepsFrom(String(SCHEMA_VERSION))).toEqual([]);
    expect(missingSteps(String(SCHEMA_VERSION + 1))).toMatch(/older/);
    expect(missingSteps('one')).toMatch(/unreadable/);
  });
});

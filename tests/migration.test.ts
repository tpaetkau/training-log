import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { missingSteps, stepsFrom } from '../apps-script/src/migrations';
import { runSetup } from '../apps-script/src/setup';
import { headersOf, SCHEMA_VERSION, TABS, type TabDef } from '../shared/schema';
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

describe('from version 1 to 2', () => {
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
      if (name !== 'Settings') expect(ss.tab(name).cells, name).toHaveLength(cells.length);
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
    expect(log.join('\n')).toMatch(/Updated the Sheet from version 1 to 2/);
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
    expect(ss.tab('Meta').cells[1]![1]).toBe('2');
    expect(ss.tab('HangWorkouts').cells).toHaveLength(6);
  });
});

describe('a new Sheet', () => {
  it('gets everything at the newest version', () => {
    const ss = new FakeSpreadsheet();
    ss.insertSheet('Sheet1');
    run(ss);
    expect(ss.tabs.map((t) => t.name)).toEqual(TABS.map((t) => t.name));
    expect(ss.tab('Meta').cells[1]![1]).toBe(String(SCHEMA_VERSION));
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

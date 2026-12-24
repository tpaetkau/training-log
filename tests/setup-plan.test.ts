import { describe, expect, it } from 'vitest';
import README_ROWS from '../apps-script/src/generated/readme-rows.json';
import { buildSetupPlan, colLetter, compareHeaders, TABLE_SPARE_ROWS } from '../apps-script/src/setup-plan';
import { cellsToRow } from '../shared/cells';
import { headersOf, SCHEMA_VERSION } from '../shared/schema';
import { SEED_EXERCISES } from '../shared/seed';
import { validateRow } from '../shared/validate';

const NOW = '2026-12-14T07:30:00.123-07:00';
const plan = buildSetupPlan(NOW, README_ROWS as string[][]);
const byName = Object.fromEntries(plan.map((t) => [t.name, t]));

describe('setup plan', () => {
  it('covers every tab with schema headers', () => {
    for (const tab of plan) expect(tab.headers).toEqual(headersOf(tab.name));
  });

  it('formats text-like columns as plain text and leaves numbers and booleans alone', () => {
    const cols = Object.fromEntries(byName.Sessions!.columns.map((c) => [c.name, c]));
    for (const name of ['id', 'date', 'start_time', 'session_type', 'plan_session_id', 'notes', 'created_at']) {
      expect(cols[name]!.plainText, name).toBe(true);
    }
    for (const name of ['duration_min', 'rpe', 'no_watch', 'deleted']) expect(cols[name]!.plainText, name).toBe(false);
    const grade = byName.ClimbEntries!.columns.find((c) => c.name === 'grade')!;
    expect(grade.plainText).toBe(true);
  });

  it('adds dropdowns for enums, checks for booleans and ranges for bounded numbers', () => {
    const cols = Object.fromEntries(byName.Checkins!.columns.map((c) => [c.name, c]));
    expect(cols.energy!.validation).toEqual({ kind: 'number', min: 1, max: 5 });
    expect(cols.pain_score!.validation).toEqual({ kind: 'number', min: 0, max: 10 });
    expect(cols.illness!.validation).toEqual({ kind: 'bool' });
    expect(cols.notes!.validation).toBeNull();
    const status = byName.PlanSessions!.columns.find((c) => c.name === 'status')!;
    expect(status.validation).toEqual({
      kind: 'list',
      values: ['planned', 'done', 'partial', 'skipped', 'not_chosen', 'moved'],
    });
  });

  it('keeps spare formatted rows on data tabs', () => {
    expect(byName.StrengthSets!.spareRows).toBe(TABLE_SPARE_ROWS);
  });

  it('warns on hand edits to app and setup tabs only', () => {
    expect(byName.Sessions!.warnOnEdit).toBe(true);
    expect(byName.README!.warnOnEdit).toBe(true);
    expect(byName.PlanSessions!.warnOnEdit).toBe(false);
    expect(byName.Exercises!.warnOnEdit).toBe(false);
  });

  it('seeds meta, settings and exercises with rows that pass validation', () => {
    for (const name of ['Meta', 'Settings', 'Exercises']) {
      const tab = byName[name]!;
      expect(tab.seedRows.length, name).toBeGreaterThan(0);
      for (const cells of tab.seedRows) {
        expect(cells.length).toBe(tab.headers.length);
        if (name === 'Exercises') expect(validateRow(name, cellsToRow(name, cells))).toEqual([]);
      }
    }
    expect(byName.Meta!.seedRows.map((r) => r.slice(0, 2))).toEqual([
      ['schema_version', String(SCHEMA_VERSION)],
      ['timezone', 'America/Vancouver'],
    ]);
  });

  it('seeds a library of unique, readable exercise ids across all four groups', () => {
    const ids = SEED_EXERCISES.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^ex-[a-z0-9-]+$/);
    const categories = new Set(SEED_EXERCISES.map((e) => e.category));
    for (const c of ['lower_body', 'upper_pull', 'upper_push', 'core', 'grip', 'mobility']) expect(categories).toContain(c);
  });

  it('gives every exercise a main muscle, and every one but stretches a movement pattern', () => {
    for (const e of SEED_EXERCISES) expect([!!e.muscle_group, !!e.pattern !== !!e.stretch_type], e.id).toEqual([true, true]);
  });

  it('seeds nothing into log or plan tabs', () => {
    for (const name of ['Sessions', 'StrengthSets', 'PlanSessions', 'PlanItems', 'Checkins', 'Locations']) {
      expect(byName[name]!.seedRows, name).toEqual([]);
    }
  });

  it('fills the README tab with one row per guide line, tab and column', () => {
    const readme = byName.README!;
    expect(readme.seedRows.every((r) => r.length === readme.headers.length)).toBe(true);
    const columnRows = readme.seedRows.filter((r) => r[0] === 'column');
    const expected = plan.filter((t) => t.kind !== 'readme').reduce((n, t) => n + t.headers.length, 0);
    expect(columnRows.length).toBe(expected);
  });
});

describe('compareHeaders', () => {
  const expected = ['id', 'name', 'notes'];
  it('accepts an empty or matching header row', () => {
    expect(compareHeaders([], expected)).toEqual({ ok: true, missing: ['id', 'name', 'notes'] });
    expect(compareHeaders(['id', 'name', 'notes', '', ''], expected)).toEqual({ ok: true, missing: [] });
  });
  it('allows missing columns at the right', () => {
    expect(compareHeaders(['id', 'name'], expected)).toEqual({ ok: true, missing: ['notes'] });
  });
  it('refuses renamed, reordered or extra columns', () => {
    expect(compareHeaders(['id', 'title'], expected).ok).toBe(false);
    expect(compareHeaders(['name', 'id'], expected).ok).toBe(false);
    expect(compareHeaders(['id', 'name', 'notes', 'extra'], expected).ok).toBe(false);
  });
});

describe('colLetter', () => {
  it('converts column numbers to letters', () => {
    expect([1, 2, 26, 27, 52, 53].map(colLetter)).toEqual(['A', 'B', 'Z', 'AA', 'AZ', 'BA']);
  });
});

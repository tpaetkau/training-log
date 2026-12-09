import { describe, expect, it } from 'vitest';
import { isDate, isTime, isTimestamp, validateRow } from '../shared/validate';

const NOW = '2026-12-14T07:30:00.123-08:00';

describe('formats', () => {
  it('accepts real dates only', () => {
    expect(isDate('2026-12-14')).toBe(true);
    expect(isDate('2028-02-29')).toBe(true);
    expect(isDate('2026-02-29')).toBe(false);
    expect(isDate('2026-13-01')).toBe(false);
    expect(isDate('2026-1-01')).toBe(false);
    expect(isDate('14/12/2026')).toBe(false);
  });

  it('accepts 24-hour HH:MM', () => {
    expect(isTime('00:00')).toBe(true);
    expect(isTime('23:59')).toBe(true);
    expect(isTime('24:00')).toBe(false);
    expect(isTime('7:30')).toBe(false);
  });

  it('requires a numeric offset on timestamps', () => {
    expect(isTimestamp(NOW)).toBe(true);
    expect(isTimestamp('2026-07-14T07:30:00-07:00')).toBe(true);
    expect(isTimestamp('2026-12-14T07:30:00Z')).toBe(false);
    expect(isTimestamp('2026-12-14T07:30:00')).toBe(false);
    expect(isTimestamp('2026-02-30T07:30:00-08:00')).toBe(false);
  });
});

describe('validateRow', () => {
  const session = {
    id: '01JF0000000000000000000000',
    date: '2026-12-14',
    session_type: 'strength',
    source: 'app',
    created_at: NOW,
    updated_at: NOW,
    deleted: false,
  };

  it('passes a minimal valid session', () => {
    expect(validateRow('Sessions', session)).toEqual([]);
  });

  it('reports missing required fields', () => {
    const { date: _d, ...noDate } = session;
    expect(validateRow('Sessions', noDate)).toEqual(['Sessions.date is required']);
  });

  it('reports bad enums, ranges, types and unknown columns in plain words', () => {
    const errors = validateRow('Sessions', {
      ...session,
      session_type: 'yoga',
      rpe: 11,
      feel: 2.5,
      no_watch: 'yes',
      start_time: '7:30',
      bogus: 1,
    });
    expect(errors).toEqual([
      'Sessions has no column "bogus"',
      'Sessions.start_time must be a time as HH:MM (got "7:30")',
      expect.stringContaining('Sessions.session_type must be one of run, trail_run'),
      'Sessions.rpe must be at most 10',
      'Sessions.feel must be a whole number',
      'Sessions.no_watch must be TRUE or FALSE',
    ]);
  });

  it('allows negative load for assistance', () => {
    const set = {
      id: 'a',
      session_id: 'b',
      exercise_id: 'ex-pull-up',
      exercise_order: 1,
      set_no: 1,
      load_kg: -20,
      created_at: NOW,
      updated_at: NOW,
      deleted: false,
    };
    expect(validateRow('StrengthSets', set)).toEqual([]);
  });

  it('accepts readable coach ids', () => {
    const plan = {
      id: 'plan-20261214-1',
      week_start: '2026-12-14',
      date: '2026-12-19',
      order: 1,
      session_type: 'trail_run',
      title: 'Long trail run',
      status: 'planned',
      created_at: NOW,
      updated_at: NOW,
      deleted: false,
    };
    expect(validateRow('PlanSessions', plan)).toEqual([]);
    expect(validateRow('PlanSessions', { ...plan, id: 'plan 1' })).toEqual(['PlanSessions.id must not contain spaces']);
  });
});

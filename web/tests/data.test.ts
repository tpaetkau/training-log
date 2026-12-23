import { describe, expect, it } from 'vitest';
import { today, timeNow, showDate } from '../src/core/clock';
import { checkUrl } from '../src/core/connection';
import { mergeRows, newestFirst } from '../src/core/rows';
import { ulid } from '../src/core/ulid';

describe('checkUrl', () => {
  const good = 'https://script.google.com/macros/s/AKfy_x-1/exec';
  it('accepts the web app address, trimmed and without extras', () => {
    expect(checkUrl(` ${good}?x=1 `, 'tpaetkau.github.io')).toEqual({ url: good });
  });
  it('never sends the token anywhere else', () => {
    for (const bad of [
      'nonsense',
      'http://script.google.com/macros/s/a/exec',
      'https://script.google.com.evil.com/macros/s/a/exec',
      'https://evil.com/macros/s/a/exec',
      'https://script.google.com/macros/s/a/dev',
      'https://script.google.com/home',
      'http://localhost:5173/fake-api',
    ]) {
      expect(checkUrl(bad, 'tpaetkau.github.io'), bad).toHaveProperty('error');
    }
    expect(checkUrl('http://localhost:5173/fake-api', 'localhost')).toHaveProperty('url');
  });
});

describe('rows', () => {
  const at = (time: string) => `2026-12-23T${time}.000-07:00`;
  const row = (id: string, time: string) => ({ id, updated_at: at(time) });
  const ids = (rows: Array<{ id: string; updated_at: string }>) => rows.map((r) => [r.id, r.updated_at.slice(11, 19)]);

  it('a slow read does not undo a save that finished meanwhile', () => {
    const known = [row('a', '10:00:05'), row('new', '09:59:58'), row('gone', '08:00:00'), row('b', '08:00:00')];
    const merged = mergeRows(known, [row('a', '08:00:00'), row('b', '09:00:00')], at('10:00:00'));
    expect(ids(merged)).toEqual([['a', '10:00:05'], ['b', '09:00:00'], ['new', '09:59:58']]);
  });
  it('follows a Sheet that was restored to an older version', () => {
    const known = [row('a', '09:30:00'), row('added since', '09:40:00')];
    expect(ids(mergeRows(known, [row('a', '08:00:00')], at('10:00:00')))).toEqual([['a', '08:00:00']]);
  });
  it('sorts newest first, with unsaved rows on top of their time', () => {
    const rows = [
      { id: '1', date: '2026-12-13', start_time: '18:00', created_at: 'x' },
      { id: '2', date: '2026-12-14', start_time: null, created_at: 'x' },
      { id: '3', date: '2026-12-14', start_time: '07:00', created_at: 'x' },
    ];
    expect(rows.sort(newestFirst).map((r) => r.id)).toEqual(['3', '2', '1']);
  });
});

describe('ids and dates', () => {
  it('makes unique ids that sort by time', () => {
    expect(ulid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(ulid(1000) < ulid(2000)).toBe(true);
    expect(new Set(Array.from({ length: 1000 }, () => ulid(5))).size).toBe(1000);
  });
  it("uses the phone's own date, even late at night", () => {
    const night = new Date(2026, 11, 31, 23, 59);
    expect([today(night), timeNow(night)]).toEqual(['2026-12-31', '23:59']);
    expect(showDate('2026-12-31', { weekday: 'short', day: 'numeric' })).toMatch(/Thu.*31|31.*Thu/);
  });
});

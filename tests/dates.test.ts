import { describe, expect, it } from 'vitest';
import { escapeCell } from '../shared/cells';
import { addDays, mondayOf } from '../shared/dates';

describe('dates', () => {
  it('finds the Monday of a week, across month and year ends', () => {
    expect(mondayOf('2026-12-14')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });

  it('adds days across the old clock-change dates', () => {
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09');
    expect(addDays('2026-11-01', 1)).toBe('2026-11-02');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('escapeCell', () => {
  it('protects text Sheets would run or trim, and nothing else', () => {
    expect(escapeCell('=>felt good')).toBe("'=>felt good");
    expect(escapeCell("'90s mix")).toBe("''90s mix");
    for (const v of ['+5', '-3', '2026-12-14', '', 5, true]) expect(escapeCell(v)).toBe(v);
  });
});

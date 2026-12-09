import { createHash, randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cellsToRow, rowToCells } from '../shared/cells';
import { generateToken, tokensMatch } from '../apps-script/src/token';

describe('cells', () => {
  it('round-trips a row, with blanks as empty cells', () => {
    const row = { id: 'w1', week_start: '2026-12-14', note: null, created_at: 'x', updated_at: 'y', deleted: false };
    const cells = rowToCells('WeekNotes', row);
    expect(cells).toEqual(['w1', '2026-12-14', '', 'x', 'y', false]);
    expect(cellsToRow('WeekNotes', cells)).toEqual(row);
  });

  it('tolerates text booleans, numbers typed as text, and Date objects', () => {
    const cells = ['c1', new Date('2026-12-14T08:00:00Z'), '4', 5, '', '', 4, 3, 'true', ' 2 ', 'FALSE', '', '', '', 'a', 'b', ''];
    const row = cellsToRow('Checkins', cells, (_d, kind) => (kind === 'date' ? '2026-12-14' : 'other'));
    expect(row.date).toBe('2026-12-14');
    expect(row.sleep_quality).toBe(4);
    expect(row.illness).toBe(true);
    expect(row.alcohol_drinks).toBe(2);
    expect(row.pain).toBe(false);
    expect(row.deleted).toBeNull();
  });

  it('keeps unparseable values so validation can report them', () => {
    const row = cellsToRow('WeekNotes', ['w1', '2026-12-14', 'n', 'x', 'y', 'maybe']);
    expect(row.deleted).toBe('maybe');
  });
});

describe('token', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('makes a 43-character base64url token from 32 bytes', () => {
    vi.stubGlobal('Utilities', {
      getUuid: () => randomUUID(),
      computeDigest: (_alg: unknown, s: string) => [...createHash('sha256').update(s).digest()].map((b) => (b > 127 ? b - 256 : b)),
      base64EncodeWebSafe: (bytes: number[]) => Buffer.from(bytes.map((b) => b & 255)).toString('base64url') + '=',
      DigestAlgorithm: { SHA_256: 'SHA_256' },
      Charset: { UTF_8: 'UTF_8' },
    });
    const a = generateToken();
    const b = generateToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
  });

  it('compares tokens of any length safely', () => {
    expect(tokensMatch('abc', 'abc')).toBe(true);
    expect(tokensMatch('abc', 'abd')).toBe(false);
    expect(tokensMatch('abc', 'abcd')).toBe(false);
    expect(tokensMatch('', 'a')).toBe(false);
  });
});

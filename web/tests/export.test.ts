import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { csvZip, jsonFile, toCsv, type Export } from '../src/core/export';

const table = {
  columns: ['id', 'notes', 'load_kg', 'pain', 'deleted'],
  rows: [
    ['a1', 'Felt good, "easy"', 82.5, null, false],
    ['a2', 'Two\nlines', -5, true, true],
    ['a3', ' 5.10a – déjà vu ', 0, null, false],
  ],
};
const data = { schema_version: 2, exported_at: '2026-12-23T14:05:08.123-07:00', tabs: { Sessions: table, WeekNotes: { columns: ['id'], rows: [] } } } as unknown as Export;

describe('export', () => {
  it('quotes only what needs it, and keeps blanks blank', () => {
    expect(toCsv(table)).toBe('\ufeffid,notes,load_kg,pain,deleted\r\na1,"Felt good, ""easy""",82.5,,FALSE\r\na2,"Two\nlines",-5,TRUE,TRUE\r\na3," 5.10a – déjà vu ",0,,FALSE\r\n');
  });

  it('JSON comes back as it went in', async () => {
    const f = jsonFile(data);
    expect(f.name).toBe('training-log-2026-12-23.json');
    expect(JSON.parse(await f.text())).toEqual(data);
  });

  it('makes a zip that a real unzip accepts', async () => {
    const f = csvZip(data);
    expect(f.name).toBe('training-log-2026-12-23-csv.zip');
    const dir = mkdtempSync(join(tmpdir(), 'zip-'));
    try {
      writeFileSync(join(dir, 'a.zip'), new Uint8Array(await f.arrayBuffer()));
      expect(execFileSync('unzip', ['-t', 'a.zip'], { cwd: dir, encoding: 'utf8' })).toContain('No errors detected');
      execFileSync('unzip', ['-q', 'a.zip', '-d', 'out'], { cwd: dir });
      expect(readdirSync(join(dir, 'out')).sort()).toEqual(['Sessions.csv', 'WeekNotes.csv']);
      expect(readFileSync(join(dir, 'out/Sessions.csv'), 'utf8')).toBe(toCsv(table));
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});

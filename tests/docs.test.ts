import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildCoachMd, buildReadmeRows, renderGuide, wordCount } from '../shared/docs';

const root = join(import.meta.dirname, '..');
const guide = readFileSync(join(root, 'shared/coach-guide.md'), 'utf8');

describe('generated docs', () => {
  it('COACH.md is up to date (run `npm run docs` if this fails)', () => {
    expect(readFileSync(join(root, 'COACH.md'), 'utf8')).toBe(buildCoachMd(guide));
  });

  it('README tab rows are up to date (run `npm run docs` if this fails)', () => {
    const onDisk = JSON.parse(readFileSync(join(root, 'apps-script/src/generated/readme-rows.json'), 'utf8'));
    expect(onDisk).toEqual(buildReadmeRows(guide));
  });

  it('COACH.md stays under 1,500 words (SPEC.md 6)', () => {
    expect(wordCount(buildCoachMd(guide))).toBeLessThan(1500);
  });

  it('covers what SPEC.md 6 requires', () => {
    const md = renderGuide(guide);
    for (const needle of [
      'deleted',
      'session_id',
      'plan_session_id',
      'exercise_id',
      'location_id',
      'StrengthSets',
      'no_watch',
      'start_time',
      'plan-YYYYMMDD-N',
      'garmin_profile',
      'vo2max_rec',
      'hr_ceiling_bpm',
      'purpose',
      'PlanItems',
      'option_group',
      'option_label',
      'source` `coach',
      'plain text',
      'read back',
      'never edit or delete',
    ]) {
      expect(md, needle).toContain(needle);
    }
  });

  it('rejects unknown placeholders', () => {
    expect(() => renderGuide('{{nope}}')).toThrow(/Unknown placeholder/);
  });
});

// Regenerates COACH.md and the README tab rows from shared/schema.ts and shared/coach-guide.md.
// Run: npm run docs (build:gas runs it too).
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCoachMd, buildReadmeRows, wordCount } from '../shared/docs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const guide = readFileSync(join(root, 'shared/coach-guide.md'), 'utf8');

const coachMd = buildCoachMd(guide);
writeFileSync(join(root, 'COACH.md'), coachMd);

const rowsPath = join(root, 'apps-script/src/generated/readme-rows.json');
mkdirSync(dirname(rowsPath), { recursive: true });
writeFileSync(rowsPath, JSON.stringify(buildReadmeRows(guide), null, 1) + '\n');

const words = wordCount(coachMd);
console.log(`Wrote COACH.md (${words} words) and apps-script/src/generated/readme-rows.json`);
if (words > 1500) {
  console.error('COACH.md is over the 1,500-word limit in SPEC.md section 6.');
  process.exitCode = 1;
}

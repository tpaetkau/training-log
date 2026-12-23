// Creates a Google Sheet with a bound Apps Script project, for the test or prod environment.
//   npm run gas:create -- test   -> training-log-db-TEST
//   npm run gas:create -- prod   -> training-log-db
// Writes apps-script/.clasp.<env>.json (git-ignored) and records the URLs in
// apps-script/.sheets.local.json (git-ignored). Needs `npx clasp login` first.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const TITLES = { test: 'training-log-db-TEST', prod: 'training-log-db' };

const env = process.argv[2];
if (!TITLES[env]) {
  console.error('Usage: npm run gas:create -- test|prod');
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appsScript = join(root, 'apps-script');
const projectFile = join(appsScript, `.clasp.${env}.json`);
const infoFile = join(appsScript, '.sheets.local.json');
const clasp = join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'clasp.cmd' : 'clasp');

if (existsSync(projectFile)) {
  console.error(`${projectFile} already exists, so the ${env} Sheet was created before. Nothing to do.`);
  process.exit(1);
}

// clasp writes .clasp.json into the current folder and refuses if one exists,
// so create in a scratch folder and move the result into place.
const scratch = mkdtempSync(join(tmpdir(), 'tl-clasp-'));
try {
  try {
    execFileSync(clasp, ['create-script', '--type', 'sheets', '--title', TITLES[env], '--rootDir', 'dist'], {
      cwd: scratch,
      stdio: 'inherit',
    });
  } catch {
    // clasp makes the Sheet first and the script second, so a failure here can leave a blank Sheet in Drive.
    console.error(`\nclasp could not finish. Check Google Drive for a blank "${TITLES[env]}" and delete it before you retry.`);
    rmSync(scratch, { recursive: true, force: true });
    process.exit(1);
  }
  const created = JSON.parse(readFileSync(join(scratch, '.clasp.json'), 'utf8'));
  const parent = Array.isArray(created.parentId) ? created.parentId[0] : created.parentId;
  const project = { scriptId: created.scriptId, rootDir: 'dist', ...(created.parentId ? { parentId: created.parentId } : {}) };
  writeFileSync(projectFile, JSON.stringify(project, null, 2) + '\n');

  const info = existsSync(infoFile) ? JSON.parse(readFileSync(infoFile, 'utf8')) : {};
  info[env] = {
    title: TITLES[env],
    scriptId: created.scriptId,
    sheetId: parent ?? null,
    sheetUrl: parent ? `https://docs.google.com/spreadsheets/d/${parent}/edit` : null,
    scriptUrl: `https://script.google.com/d/${created.scriptId}/edit`,
  };
  writeFileSync(infoFile, JSON.stringify(info, null, 2) + '\n');

  console.log(`\nCreated ${TITLES[env]}.`);
  if (info[env].sheetUrl) console.log(`Sheet:  ${info[env].sheetUrl}`);
  console.log(`Script: ${info[env].scriptUrl}`);
  console.log(`Next:   npm run gas:push:${env}`);
} finally {
  rmSync(scratch, { recursive: true, force: true });
}

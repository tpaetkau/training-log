// Pushes the backend and publishes it as the web app, for the test or prod environment.
//   npm run gas:deploy -- test|prod
// Then checks that the live API refuses requests without the right token.
// The first run creates the deployment. Later runs update it, so the API URL never changes.
// The URL is kept in apps-script/.sheets.local.json (git-ignored).
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const env = process.argv[2];
if (env !== 'test' && env !== 'prod') {
  console.error('Usage: npm run gas:deploy -- test|prod');
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appsScript = join(root, 'apps-script');
const infoFile = join(appsScript, '.sheets.local.json');
const clasp = join(root, 'node_modules', '.bin', 'clasp');
const info = existsSync(infoFile) ? JSON.parse(readFileSync(infoFile, 'utf8')) : {};
if (!info[env]) {
  console.error(`There is no ${env} Sheet yet. Run: npm run gas:create -- ${env}`);
  process.exit(1);
}

execFileSync('npm', ['run', '--silent', `gas:push:${env}`], { cwd: root, stdio: 'inherit' });

const known = info[env].deploymentId;
const args = known ? ['update-deployment', known] : ['create-deployment'];
const out = execFileSync(clasp, ['--project', `.clasp.${env}.json`, ...args, '--description', 'API'], { cwd: appsScript, encoding: 'utf8' });
const [, id, version] = /(AKfy[\w-]+) @(\d+)/.exec(out) ?? [];
if (!id) {
  console.error(`Could not read the deployment id from clasp:\n${out}`);
  process.exit(1);
}
info[env].deploymentId = id;
info[env].apiUrl = `https://script.google.com/macros/s/${id}/exec`;
writeFileSync(infoFile, JSON.stringify(info, null, 2) + '\n');
// The first deploy only now knows its address, and the Sheet's token dialog shows it. So push once more.
if (!known) execFileSync('npm', ['run', '--silent', `gas:push:${env}`], { cwd: root, stdio: 'inherit' });
console.log(`Deployed ${info[env].title} version ${version}.\nAPI URL: ${info[env].apiUrl}`);

// Nobody gets in without the token. These two requests are safe to send to the real script.
for (const [what, token] of [['no token', undefined], ['a wrong token', 'x'.repeat(43)]]) {
  const response = await fetch(info[env].apiUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token, action: 'export' }),
    signal: AbortSignal.timeout(30000),
  });
  const answer = await response.json();
  if (answer.ok !== false || answer.error?.code !== 'unauthorized' || 'data' in answer) {
    console.error(`DANGER: a request with ${what} was not refused. Take the deployment down now.`);
    process.exit(1);
  }
}
console.log('Refuses requests with no token and with a wrong one.');

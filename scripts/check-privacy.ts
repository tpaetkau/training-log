// Fails if a file that git publishes holds something private: an account email, a Sheet, script or
// deployment id, a token, or a source folder that .gitignore would silently leave out.
// Part of `npm run check`, here and in CI. Prints where, never what.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean);

export const RULES = [
  { what: 'an email address', re: /[\w.+-]+@(?!users\.noreply\.github\.com|example\.(?:com|org)|anthropic\.com)[\w-]+\.[a-z]{2,}(?:\.[a-z]{2,})?\b/gi },
  { what: 'a deployment id or API address', re: /AKfy[\w-]{30,}/g },
  { what: 'a Google file address', re: /(?:spreadsheets|document|file|folders)\/(?:u\/\d+\/)?(?:d\/)?[\w-]{30,}/g },
  { what: 'a Google id', re: /(?<![\w/+=-])1[\w-]{43}(?![\w/+=-])|(?<![\w/+=-])1[\w-]{56}(?![\w/+=-])/g },
  // 43 characters of base64url, with both cases and a digit, is what the API token looks like.
  { what: 'a token', re: /(?<![\w/+=.-])(?=[\w-]*[a-z])(?=[\w-]*[A-Z])(?=[\w-]*\d)[\w-]{43}(?![\w/+=.-])/g },
];

export function findings(text: string, literals: string[] = []): string[] {
  const hits = RULES.filter(({ re }) => text.match(re)).map((r) => r.what);
  if (literals.some((v) => text.includes(v))) hits.push('a value from this machine’s private config');
  return hits;
}

/** The real values, where this machine has them. CI relies on the patterns alone. */
function localSecrets(): string[] {
  const out: string[] = [];
  const collect = (v: unknown): void => {
    if (typeof v === 'string' && v.length >= 20 && !/^https?:|^training-log/.test(v)) out.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  const info = join(root, 'apps-script/.sheets.local.json');
  if (existsSync(info)) collect(JSON.parse(readFileSync(info, 'utf8')));
  const env = join(root, '.env.test.local');
  if (existsSync(env)) out.push(...readFileSync(env, 'utf8').split('\n').map((l) => l.split('=').slice(1).join('=').trim()).filter((v) => v.length >= 20));
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const literals = localSecrets();
  const problems: string[] = [];
  for (const file of git('ls-files', '-z', '--cached', '--others', '--exclude-standard')) {
    if (file === 'package-lock.json' || !existsSync(join(root, file))) continue; // hashes of public packages
    const bytes = readFileSync(join(root, file));
    if (/\.(png|webp|jpg)$/.test(file)) continue;
    for (const what of findings(bytes.toString('utf8'), literals)) problems.push(`${file} holds ${what}`);
  }
  for (const file of git('ls-files', '-z', '--others', '--ignored', '--exclude-standard', 'web/src', 'web/public', 'shared', 'apps-script/src', 'tests', 'tests-api', 'scripts')) {
    if (!/(^|\/)\.DS_Store$/.test(file)) problems.push(`${file} is a source file that git ignores`);
  }
  if (problems.length) {
    console.error(`Privacy check failed:\n- ${problems.join('\n- ')}`);
    process.exit(1);
  }
  console.log('Privacy check: nothing private in the files git publishes.');
}

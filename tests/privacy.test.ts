import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findings } from '../scripts/check-privacy';

const root = join(import.meta.dirname, '..');
// Built up here, so this file itself passes the check.
const fake = (length: number) => 'aB3-xY9_'.repeat(8).slice(0, length);

describe('the privacy check', () => {
  it('finds what must not be published', () => {
    expect(findings(`contact: someone${'@'}gmail.com`)).toEqual(['an email address']);
    expect(findings(`https://script.google.com/macros/s/${'AK' + 'fy'}${fake(60)}/exec`)).toContain('a deployment id or API address');
    expect(findings(`https://docs.google.com/spreadsheets/d/${'1' + fake(43)}/edit`)).toContain('a Google file address');
    expect(findings(`scriptId: "${'1' + fake(56)}"`)).toContain('a Google id');
    expect(findings(`TOKEN=${fake(43)}`.replace('=', ' '))).toContain('a token');
    expect(findings('nothing here, except hunter2-hunter2-hunter2', ['hunter2-hunter2-hunter2'])).toHaveLength(1);
  });
  it('leaves ordinary code alone', () => {
    expect(findings('actions/checkout@v7, @playwright/test, noreply@anthropic.com, https://script.google.com/macros/s/FAKE_deployment/exec')).toEqual([]);
  });
  it('the site stays closed: pushes only, no secrets, not indexed, no outside code', () => {
    const workflow = readFileSync(join(root, '.github/workflows/deploy.yml'), 'utf8');
    expect(workflow).not.toMatch(/pull_request|secrets\./);
    const page = readFileSync(join(root, 'web/index.html'), 'utf8');
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect(page).not.toMatch(/(?:src|href)="(?:https?:)?\/\//);
    const policy = readFileSync(join(root, 'web/vite.config.ts'), 'utf8');
    expect(policy).toContain("default-src 'none'");
    expect(policy.match(/https:\/\/[\w.]+/g)!.every((h) => /^https:\/\/script\.google(usercontent)?\.com$/.test(h))).toBe(true);
  });
});

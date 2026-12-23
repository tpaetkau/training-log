import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { TABS } from '../../shared/schema';
import { connect, expect, test } from './fixtures';
import { fill } from './sample-weeks';

const open = async (app: Page, topic?: string) => {
  await app.getByRole('button', { name: 'History', exact: true }).click();
  await app.getByRole('button', { name: 'Progress', exact: true }).click();
  if (topic) await app.getByRole('button', { name: topic, exact: true }).click();
};
const card = (app: Page, title: string) => app.locator('section.chart').filter({ has: app.getByRole('heading', { name: title }) });

test('charts follow the log, and give their numbers by tap, by key and as a table', async ({ app, api }) => {
  fill(api);
  await connect(app);
  await open(app);
  const total = card(app, 'All training');
  await expect(total.locator('.readout')).toContainText(`${Math.round((60 + 145 + 90) / 6) / 10} h`);
  await expect(app.getByText('1 session has no duration, so it is missing here.')).toBeVisible();
  await expect(app.locator('.strip-head')).toHaveText([/^Trail run/, /^Strength/, /^Climbing, indoor/, /^Hangboard–$/]);
  // Tapping one chart moves them all to that week.
  const strip = app.getByRole('slider', { name: 'Strength' });
  const box = (await strip.boundingBox())!;
  await strip.click({ position: { x: 3, y: 10 } });
  await expect(app.getByRole('slider', { name: 'All training' })).toHaveAttribute('aria-valuenow', '0');
  await strip.click({ position: { x: box.width - 3, y: 10 } });
  await expect(app.getByRole('slider', { name: 'All training' })).toHaveAttribute('aria-valuenow', '11');

  await app.getByRole('button', { name: 'Strength', exact: true }).click();
  await app.getByLabel('Exercise').selectOption('Back squat');
  await expect(card(app, 'Top set (lb)').locator('.readout')).toContainText('5 @ 237 lb');
  const top = app.getByRole('slider', { name: 'Top set (lb)' });
  await top.focus();
  await app.keyboard.press('ArrowLeft');
  await expect(card(app, 'Top set (lb)').locator('.readout')).toContainText('5 @ 231.5 lb');
  await card(app, 'Work per week (lb)').getByText('Show the numbers').click();
  const rows = card(app, 'Work per week (lb)').getByRole('row');
  await expect(rows.nth(1)).toContainText('3,555 lb');
  await expect(rows.nth(6)).toContainText('–'); // the week off
  await app.getByLabel('Exercise').selectOption('Pull-up');
  await expect(card(app, 'Work per week (reps)').locator('.readout')).toContainText('16 reps');
  await expect(app.getByText('Body weight isn’t recorded')).toBeVisible();
});

test('climbing keeps kinds apart, and hangs keep grips apart', async ({ app, api }) => {
  fill(api);
  await connect(app);
  await open(app, 'Climbing');
  await expect(card(app, 'Hardest led').locator('.readout')).toContainText('5.11a sent');
  await expect(app.getByText('Harder, tried but not sent')).toBeVisible();
  await expect(app.locator('.pyramid')).toHaveText('5.11a35.10d35.10a12');
  await app.getByLabel('Kind of climbing').selectOption('Boulder');
  await expect(app.locator('.pyramid')).toHaveText('V312');
  await app.getByLabel('Kind of climbing').selectOption('All, without grades');
  await expect(app.locator('.pyramid')).toBeHidden();
  await expect(card(app, 'Sends per week').locator('.readout')).toContainText('3 sends');

  await app.getByRole('button', { name: 'Hangs', exact: true }).click();
  await expect(card(app, '23 mm, half crimp').locator('.readout')).toContainText('+15.4 lb');
  await expect(card(app, '23 mm, open hand')).toContainText('Repeaters, 7 s');
});

test('nothing logged yet: words, not broken charts', async ({ app }) => {
  await connect(app);
  await open(app);
  for (const topic of ['Weeks', 'Strength', 'Climbing', 'Hangs']) {
    await app.getByRole('button', { name: topic, exact: true }).click();
    await expect(app.locator('.empty')).toHaveText(/^No .* in this time\.$/);
  }
});

test('every progress control is big enough, and nothing runs off the side', async ({ app, api }) => {
  fill(api);
  await connect(app);
  await open(app);
  for (const span of ['1 year', '12 weeks']) {
    await app.getByLabel('How far back').selectOption(span);
    for (const topic of ['Weeks', 'Strength', 'Climbing', 'Hangs']) {
      await app.getByRole('button', { name: topic, exact: true }).click();
      await app.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
      const report = await app.evaluate(() => ({
        small: [...document.querySelectorAll<HTMLElement>('button, select, summary, [role=slider]')].filter((e) => e.getBoundingClientRect().height < 44).map((e) => e.textContent || e.ariaLabel),
        sideways: document.documentElement.scrollWidth - innerWidth,
      }));
      expect(report, `${topic}, ${span}`).toEqual({ small: [], sideways: 0 });
    }
  }
});

test('export: JSON, and a zip of CSV files', async ({ app, api, line }) => {
  fill(api);
  await connect(app);
  // The test browser has no share sheet, so the files download.
  await app.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined }));
  await app.getByRole('button', { name: 'Settings', exact: true }).click();
  line.mode = 'down';
  await app.getByRole('button', { name: 'Export all data' }).click();
  await expect(app.getByRole('alert')).toHaveText("Can't reach the training log.");
  line.mode = 'ok';
  await app.getByRole('button', { name: 'Export all data' }).click();
  const [json] = await Promise.all([app.waitForEvent('download'), app.getByRole('button', { name: 'Save as JSON' }).click()]);
  expect(json.suggestedFilename()).toMatch(/^training-log-\d{4}-\d\d-\d\d\.json$/);
  const saved = JSON.parse(readFileSync((await json.path())!, 'utf8'));
  expect(saved.tabs.Sessions.rows).toHaveLength(api.sheet.rows('Sessions').length);
  expect(Object.keys(saved.tabs)).toEqual(TABS.map((t) => t.name).filter((name) => name !== 'README'));
  expect(JSON.stringify(saved)).not.toContain('token');
  const [zip] = await Promise.all([app.waitForEvent('download'), app.getByRole('button', { name: 'Save as CSV (zip)' }).click()]);
  expect(readFileSync((await zip.path())!).includes('StrengthSets.csv')).toBe(true);
});

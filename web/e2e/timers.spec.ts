import type { Page } from '@playwright/test';
import { connect, expect, startSession, test } from './fixtures';

const live = (rows: Array<Record<string, any>>) => rows.filter((r) => !r.deleted);
const timer = (app: Page) => app.getByRole('timer');

async function pick(app: Page, query: string, name: RegExp) {
  await startSession(app, 'Strength');
  await app.getByRole('button', { name: 'Add exercise' }).click();
  await app.getByLabel('Search').fill(query);
  await app.getByRole('dialog').getByRole('button', { name }).click();
}

test('a timed plank: get ready, hold, countdown, logged by itself, then rest', async ({ app, api }) => {
  await app.clock.install();
  await connect(app);
  await pick(app, 'plank', /^Plank/);
  await app.getByLabel('Seconds', { exact: true }).fill('20');
  await app.getByRole('button', { name: 'Start 20 s timer' }).click();
  await expect(app.getByText('Turn silent mode off to hear the beeps.')).toBeVisible();
  await expect(timer(app)).toHaveText('Get ready 0:10');
  await app.clock.runFor(10_100);
  await expect(timer(app)).toHaveText('Go 0:20');
  await app.clock.runFor(9_900);
  await expect(timer(app)).toHaveText('Hold 0:1010 seconds');
  await app.clock.runFor(8_000);
  await expect(timer(app)).toHaveText('Hold 2');
  await app.clock.runFor(2_100);
  await expect(app.getByRole('button', { name: 'Edit set 1: 20 s' })).toBeVisible();
  await expect(timer(app)).toHaveText(/^Rest (2:00|1:59)$/);

  await app.getByRole('button', { name: '+30 s' }).click();
  await expect(timer(app)).toHaveText(/^Rest 2:(30|29)$/);
  await app.clock.runFor(151_000);
  await expect(timer(app)).toHaveText(/^Go \+0:0\d$/);
  await app.getByRole('button', { name: 'Close' }).click();
  await expect(timer(app)).toBeHidden();
  await expect.poll(async () => { await app.clock.runFor(1000); return live(api.sheet.rows('StrengthSets')).map((s) => [s.exercise_id, s.duration_s]); }).toEqual([['ex-plank', 20]]);
});

test('one-sided holds: left, right, one rest; stopping early logs the real time', async ({ app, api }) => {
  await app.clock.install();
  await connect(app);
  await pick(app, 'side plank', /^Side plank/);
  await app.getByLabel('Seconds', { exact: true }).fill('30');
  await app.getByRole('button', { name: 'Start 30 s timer' }).click();
  await expect(timer(app)).toHaveText('Get ready, left side 0:10');
  await app.clock.runFor(40_100);
  await expect(timer(app)).toHaveText('Get ready, right side 0:10');
  await app.clock.runFor(40_000);
  await expect(app.getByRole('button', { name: 'Edit set 1: 30 s' })).toBeVisible();

  await app.getByRole('button', { name: 'Start 30 s timer' }).click();
  await app.clock.runFor(50_100 + 12_000);
  await app.getByRole('button', { name: 'Stop' }).click();
  await expect(app.getByRole('button', { name: 'Edit set 2: 30 s, left' })).toBeVisible();
  await expect(app.getByRole('button', { name: 'Edit set 3: 12 s, right' })).toBeVisible();
  await expect(timer(app)).toHaveText(/^Rest/);

  // Called off while getting ready: nothing is logged, and nothing blocks logging by hand.
  await app.getByRole('button', { name: /^Start \d+ s timer/ }).click();
  await app.getByRole('button', { name: 'Cancel' }).click();
  await expect(app.getByRole('button', { name: /^Edit set 4/ })).toBeHidden();
  await app.getByRole('button', { name: 'Log set 4' }).click();
  await app.getByRole('button', { name: 'Finish' }).click();
  await app.clock.runFor(3000);
  await expect.poll(() => live(api.sheet.rows('StrengthSets')).length).toBe(4);
});

test('RIR explains itself, and the timer stays in view while scrolling', async ({ app }) => {
  await connect(app);
  await pick(app, 'back squat', /^Back squat/);
  await app.getByRole('button', { name: 'What is RIR?' }).click();
  await expect(app.getByText(/how many more good reps you could have done/)).toBeVisible();
  await app.getByLabel('Reps', { exact: true }).fill('5');
  await app.getByRole('button', { name: 'Log set 1' }).click();
  await app.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect(app.getByRole('button', { name: 'Delete session' })).toBeInViewport();
  await expect(timer(app)).toBeInViewport();
  await app.getByRole('button', { name: 'Skip' }).click();
  await expect(timer(app)).toBeHidden();
});

test('disconnecting warns about unsaved entries, then leaves nothing behind', async ({ app, line }) => {
  await connect(app);
  line.mode = 'down';
  await startSession(app, 'Mobility');
  await app.getByLabel('Notes').fill('Secret');
  await app.getByRole('button', { name: 'Finish' }).click();
  await app.getByRole('button', { name: 'Settings' }).click();
  await app.getByRole('group', { name: 'Beep volume' }).getByRole('button', { name: 'Low' }).click();
  await app.getByRole('button', { name: 'Test beep' }).click();
  await app.getByRole('button', { name: 'Disconnect this phone' }).click();
  await expect(app.getByRole('alert')).toContainText('1 entry is not in the Sheet yet and would be lost.');
  await app.getByRole('button', { name: 'Cancel' }).click();
  await app.getByRole('button', { name: 'Disconnect this phone' }).click();
  await app.getByRole('button', { name: 'Lose them and disconnect' }).click();
  await expect(app.getByRole('heading', { name: 'Connect your training log' })).toBeVisible();
  await app.waitForTimeout(2000); // a late write would show up by now
  expect(await app.evaluate(() => Object.keys(localStorage))).toEqual(['tl:prefs']);
  await app.reload();
  await expect(app.getByRole('heading', { name: 'Connect your training log' })).toBeVisible();
});

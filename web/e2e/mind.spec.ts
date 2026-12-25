import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { addDays } from '../../shared/dates';
import { connect, expect, pass, phoneToday, test, type Line } from './fixtures';

const day = phoneToday();
const live = (rows: Array<Record<string, any>>) => rows.filter((r) => !r.deleted);
const tap = (app: Page, name: string | RegExp) => app.getByRole('button', { name, exact: typeof name === 'string' }).click();
const saved = (app: Page, line: Line, what: () => unknown) => expect.poll(async () => { await pass(app, line, 1000); return what(); });

/** Test machines may not play AAC, and real time is slow. This player keeps time by the page's clock. */
const fakePlayer = (page: Page) =>
  page.addInitScript(() => {
    class FakeAudio extends EventTarget {
      private at = 0;
      private from: number | null = null;
      ended = false;
      preload = '';
      constructor(public src: string) {
        super();
        setInterval(() => {
          if (this.from === null || this.currentTime < (window as any).seconds) return;
          this.at = this.currentTime;
          this.from = null;
          this.ended = true;
          this.dispatchEvent(new Event('ended'));
        }, 200);
      }
      get paused() { return this.from === null; }
      get currentTime() { return this.at + (this.from === null ? 0 : (Date.now() - this.from) / 1000); }
      set currentTime(t: number) { this.at = t; if (this.from !== null) this.from = Date.now(); }
      play() { this.from ??= Date.now(); this.dispatchEvent(new Event('play')); return Promise.resolve(); }
      pause() { this.at = this.currentTime; this.from = null; this.dispatchEvent(new Event('pause')); }
    }
    (window as any).Audio = FakeAudio;
  });
const lasts = (app: Page, minutes: number) => app.evaluate((s) => ((window as any).seconds = s), minutes * 60);

test.beforeEach(async ({ app }) => {
  await app.clock.install();
  await fakePlayer(app);
  await connect(app);
});

test('the morning scan: from Today to a filled circle, with words and the part of the body to let go of', async ({ app, api, line }) => {
  await tap(app, 'Morning body scan, not done yet today');
  await app.getByRole('group', { name: 'Length (min)' }).getByRole('button', { name: '5', exact: true }).click();
  await app.getByRole('group', { name: 'How calm are you right now?' }).getByRole('button', { name: '2' }).click();
  await lasts(app, 5);
  await tap(app, 'Start');
  await expect(app.getByText('5:00')).toBeVisible();
  await pass(app, line, 8000);
  await expect(app.getByText(/^Good morning\./)).toBeVisible();
  await expect(app.getByRole('img', { name: 'Your whole' })).toBeVisible();
  const small = await app.locator('.player button').evaluateAll((all) => all.filter((b) => b.getBoundingClientRect().height < 44).length);
  expect(small).toBe(0);

  const cues = JSON.parse(readFileSync(new URL('../public/voice/scan-morning-5.json', import.meta.url), 'utf8')) as Array<[number, string, string?]>;
  const jaw = cues.find((c) => c[2] === 'body-jaw')!;
  await pass(app, line, (jaw[0] - 8 + 1) * 1000); // 8 s have gone by
  await expect(app.getByText(jaw[1])).toBeVisible();
  await expect(app.getByRole('img', { name: 'Your jaw' })).toBeVisible();
  await expect(app.locator('.move img.on')).toHaveCount(1);
  await expect(app.locator('.player.dark')).toHaveCount(0); // he stands, so the pictures stay

  await pass(app, line, 300_000);
  await expect(app.getByRole('heading', { name: 'Morning body scan' })).toBeVisible();
  await app.getByRole('group', { name: 'How calm are you now?' }).getByRole('button', { name: '4' }).click();
  await expect(app.getByText('Before, it was 2. That helped.')).toBeVisible();
  await tap(app, 'Done');
  await expect(app.getByRole('button', { name: 'Morning body scan, done today' })).toBeVisible();
  await saved(app, line, () => live(api.sheet.rows('Mindfulness'))).toMatchObject([
    { date: day, kind: 'body_scan', title: 'Morning body scan', program: 'scan-morning', planned_min: 5, done_min: 5, completed: true, calm_before: 2, calm_after: 4 },
  ]);
  expect(api.sheet.rows('Sessions')).toEqual([]); // not a training session
});

test('meditation: the course moves on when a session is finished, and stopping early is honest', async ({ app, api, line }) => {
  await tap(app, 'Meditation, not done yet today');
  await expect(app.getByRole('heading', { name: 'Just arriving' })).toBeVisible();
  await tap(app, '10');
  await lasts(app, 10);
  await tap(app, 'Start');
  await expect(app.locator('.orb')).toBeVisible();
  await pass(app, line, 30_000);
  await expect(app.locator('.player.dark')).toBeVisible();
  await tap(app, 'Show the screen');
  await expect(app.locator('.player.dark')).toHaveCount(0);
  await tap(app, 'Pause');
  await pass(app, line, 60_000);
  await expect(app.getByRole('timer')).toHaveText('9:30');
  await tap(app, 'Forward 15 seconds'); // skipping is not doing
  await tap(app, 'Go on');
  await tap(app, 'End');
  await expect(app.getByText('Under a minute isn’t logged.')).toBeVisible();
  await tap(app, 'Go on');
  await pass(app, line, 90_000);
  await tap(app, 'Show the screen');
  await tap(app, 'End');
  await app.locator('.player-end').getByRole('button', { name: 'End' }).click();
  await expect(app.getByText('2 min, stopped early, of 10.')).toBeVisible();
  await tap(app, 'Done');
  await expect(app.getByRole('button', { name: 'Meditation, not done yet today' })).toContainText('Next: Just arriving');
  await saved(app, line, () => live(api.sheet.rows('Mindfulness')).map((r) => [r.program, r.done_min, r.completed])).toEqual([['course-1', 2, false]]);

  await tap(app, 'Meditation, not done yet today');
  await lasts(app, 10);
  await tap(app, 'Start');
  await pass(app, line, 602_000);
  await tap(app, 'Done');
  await tap(app, 'All sessions and progress');
  await expect(app.getByRole('button', { name: /^2\. Counting breaths/ }).first()).toBeVisible();
  await expect(app.getByRole('img', { name: 'Meditation: 1 of the last 28 days, today included' })).toBeVisible();
  await expect(app.getByText('All sessions, 1 of 10 done')).toBeVisible();
});

test('the app closes in the middle: what he heard is logged, once', async ({ app, api, line }) => {
  await app.goto('/#/mind/silent');
  await tap(app, '20');
  await lasts(app, 20);
  await tap(app, 'Start');
  await pass(app, line, 185_000);
  await app.reload();
  await saved(app, line, () => live(api.sheet.rows('Mindfulness')).map((r) => [r.title, r.planned_min, Math.round(r.done_min), r.completed])).toEqual([['Silent timer', 20, 3, false]]);
  await app.goto('/#/today');
  await app.reload();
  await expect(app.getByRole('button', { name: 'Meditation, not done yet today' })).toBeVisible();
  await pass(app, line, 5000);
  expect(live(api.sheet.rows('Mindfulness'))).toHaveLength(1);
});

test('a recording stays on the phone: it starts again without signal, and can be removed', async ({ app, line }) => {
  await app.goto('/#/mind/scan-evening');
  await expect(app.getByRole('button', { name: 'Start' })).toBeEnabled();
  await app.route('**/voice/**', (route) => route.abort());
  await tap(app, '15');
  await expect(app.getByRole('alert')).toContainText('not on your phone yet');
  await tap(app, '10');
  await expect(app.getByRole('button', { name: 'Start' })).toBeEnabled();
  await app.goto('/#/settings');
  await expect(app.getByText(/Recordings on this phone: \d+ MB/)).toBeVisible();
  await tap(app, 'Remove');
  await app.goto('/#/mind/scan-evening');
  await expect(app.getByRole('alert')).toBeVisible();
  await pass(app, line, 1000);
});

test('one done without the app counts, can be deleted, and a habit can be switched off', async ({ app, api, line }) => {
  await tap(app, 'All sessions and progress');
  await tap(app, 'I did one without the app');
  await app.getByRole('group', { name: 'What did you do?' }).getByRole('button', { name: 'Evening body scan' }).click();
  await app.getByLabel('Day', { exact: true }).fill(addDays(day, -1));
  await app.getByLabel('Minutes').fill('12');
  await tap(app, 'Log it');
  await expect(app.getByRole('img', { name: /^Evening body scan: 1 of the last 28 days/ })).toBeVisible();
  await saved(app, line, () => live(api.sheet.rows('Mindfulness'))).toMatchObject([{ kind: 'body_scan', title: 'Evening body scan', program: null, done_min: 12, completed: true, date: addDays(day, -1), start_time: null }]);
  await tap(app, /^Evening body scan .*12 min/);
  await tap(app, 'Delete this entry');
  await saved(app, line, () => live(api.sheet.rows('Mindfulness'))).toEqual([]);
  await expect(app.getByRole('img', { name: /^Evening body scan: 0 of the last 28 days/ })).toBeVisible();

  await app.goto('/#/settings');
  await app.getByRole('group', { name: 'Morning body scan' }).getByRole('button', { name: 'Off' }).click();
  await saved(app, line, () => api.sheet.row('Settings', 'habit_morning_scan').value).toBe('off');
  await app.goto('/#/today');
  await expect(app.getByRole('button', { name: /^Evening body scan/ })).toBeVisible();
  await expect(app.getByRole('button', { name: /^Morning body scan/ })).toHaveCount(0);
});

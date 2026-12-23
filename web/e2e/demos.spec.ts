import { connect, expect, startSession, test } from './fixtures';

test('demos appear, change and disappear with the open exercise, and can be turned off', async ({ app }) => {
  await connect(app);
  await startSession(app, 'Strength');
  for (const [query, name] of [['back squat', /^Back squat/], ['toes', /^Toes to bar/]] as const) {
    await app.getByRole('button', { name: 'Add exercise' }).click();
    await app.getByLabel('Search').fill(query);
    await app.getByRole('dialog').getByRole('button', { name }).click();
  }
  const demo = app.locator('.demo');
  await expect(demo).toHaveCount(1); // the second one replaced the first
  await expect(demo.locator('img').first()).toHaveAttribute('src', './demos/own/toes-to-bar-1.svg');
  await expect.poll(() => demo.locator('img').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  expect((await demo.locator('.demo-picture').boundingBox())!.height).toBe(150);

  // It moves by itself, and stops when tapped.
  const pose = () => demo.locator('img').evaluateAll((all) => all.findIndex((i) => i.classList.contains('on')));
  const seen = new Set<number>();
  await expect.poll(async () => seen.add(await pose()).size).toBeGreaterThan(1);
  await demo.getByRole('button', { name: 'Pause the demo' }).click();
  const at = await pose();
  await app.waitForTimeout(1500);
  expect(await pose()).toBe(at);

  const video = demo.getByRole('link', { name: 'Watch video' });
  await expect(video).toHaveAttribute('href', /^https:\/\/www\.youtube\.com\/watch\?v=[\w-]{11}$/);
  await expect(video).toHaveAttribute('rel', 'noreferrer');
  await demo.getByRole('button', { name: 'Larger' }).click();
  await expect(app.getByRole('dialog', { name: 'Toes to bar' })).toBeVisible();
  await app.getByRole('button', { name: 'Close' }).click();

  await app.getByRole('button', { name: /^Back squat/ }).click();
  await expect(demo.locator('img').first()).toHaveAttribute('src', './demos/repdb/back-squat-1.webp');
  await app.getByRole('button', { name: /^Back squat/ }).click();
  await expect(demo).toHaveCount(0);

  await app.getByRole('button', { name: 'Back', exact: true }).click();
  await app.getByRole('button', { name: 'Settings' }).click();
  await app.getByRole('group', { name: 'Show pictures of exercises' }).getByRole('button', { name: 'Off' }).click();
  await app.getByRole('button', { name: 'Library' }).click();
  await app.getByRole('group', { name: 'Show' }).getByRole('button', { name: 'Exercises' }).click();
  await app.getByRole('button', { name: /^Back squat/ }).click();
  await expect(app.getByRole('link', { name: 'Watch video' })).toBeVisible();
  await expect(demo).toHaveCount(0);
});

test('with Reduce Motion, the poses stand side by side and nothing moves', async ({ app }) => {
  await app.emulateMedia({ reducedMotion: 'reduce' });
  await connect(app);
  await app.goto('/#/exercise/ex-deadlift');
  await expect(app.locator('.poses.side img.on')).toHaveCount(2);
  await expect(app.getByRole('button', { name: 'Pause the demo' })).toHaveCount(0);
});

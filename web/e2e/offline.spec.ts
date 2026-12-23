import { expect, test } from '@playwright/test';

test('the app shell opens from the phone, and only allows Google as a destination', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const files = (await (await caches.open(names[0]!)).keys()).map((r) => new URL(r.url).pathname);
    return { versions: names.length, files };
  });
  expect(cached.versions).toBe(1);
  expect(cached.files).toContain('/index.html');
  expect(cached.files.some((f) => f.endsWith('.js'))).toBe(true);
  expect(cached.files).not.toContain('/sw.js');
  expect(cached.files.filter((f) => f.includes('/demos/'))).toEqual([]); // they have a cache of their own
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain("connect-src 'self' https://script.google.com https://script.googleusercontent.com");

  await page.reload(); // now the worker is in charge
  // The pictures come later, quietly, and then work offline too.
  await page.evaluate(() => navigator.serviceWorker.controller!.postMessage('fetch-demos'));
  const demos = () => page.evaluate(async () => {
    const name = (await caches.keys()).find((k) => k.startsWith('demos-'));
    return name ? (await (await caches.open(name)).keys()).length : 0;
  });
  await expect.poll(demos).toBeGreaterThan(130);
  await context.setOffline(true);
  expect(await page.evaluate(async () => (await fetch('./demos/repdb/plank-1.webp')).ok)).toBe(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Connect your training log' })).toBeVisible();
});

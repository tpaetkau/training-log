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
  const policy = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(policy).toContain("connect-src 'self' https://script.google.com https://script.googleusercontent.com");

  await page.reload(); // now the worker is in charge
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Connect your training log' })).toBeVisible();
});

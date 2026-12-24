/** The app against the real API code over an in-memory Sheet. Requests to Google never leave the page. */
import { test as base, expect, type Page } from '@playwright/test';
import { today } from '../src/core/clock';
import { makeApi, TOKEN } from '../../tests/fake-sheet';

export const API_URL = 'https://script.google.com/macros/s/FAKE_deployment/exec';

export interface Line {
  /** ok, no answer at all, or the work gets done but the answer is lost. */
  mode: 'ok' | 'down' | 'answer lost';
  /** Actions received, in order. */
  log: string[];
  /** Requests on their way. */
  open: number;
}

export const test = base.extend<{ api: ReturnType<typeof makeApi>; line: Line; app: Page }>({
  // Playwright can't intercept requests once a service worker is in charge. offline.spec.ts tests the worker.
  serviceWorkers: 'block',
  api: async ({}, use) => use(makeApi()),
  line: async ({}, use) => use({ mode: 'ok', log: [], open: 0 }),
  app: async ({ page, api, line }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('https://script.google.com/**', async (route) => {
      const body = route.request().postData()!;
      if (line.mode === 'down') return route.abort();
      line.log.push(JSON.parse(body).action);
      const answer = api.raw(body);
      if (line.mode === 'answer lost') return route.abort();
      line.open++;
      await route.fulfill({ json: answer, headers: { 'Access-Control-Allow-Origin': '*' } });
      line.open--;
    });
    await use(page);
    expect(errors).toEqual([]);
  },
});

/** The date on the test phone. It runs on this machine's clock. */
export const phoneToday = () => today();

/**
 * Move the test's clock on, in steps that let every request finish. One big jump would run into the app's own
 * 40 s limit while a save is on its way.
 */
export async function pass(page: Page, line: Line, ms: number): Promise<void> {
  for (let left = ms; left > 0; left -= 15000) {
    await page.clock.runFor(Math.min(left, 15000));
    await expect.poll(() => line.open).toBe(0);
  }
}

/** Its words depend on whether the day has a plan. */
const logButton = (page: Page) => page.getByRole('button', { name: /^Log (a session|something else)$/ });

export async function connect(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('API address').fill(API_URL);
  await page.getByLabel('Token').fill(TOKEN);
  await page.getByRole('button', { name: 'Connect' }).click();
  await expect(logButton(page)).toBeVisible();
}

export async function startSession(page: Page, type: string): Promise<void> {
  await logButton(page).click();
  await page.getByRole('button', { name: type, exact: true }).click();
  await expect(page.getByRole('heading', { name: type })).toBeVisible();
}

export { expect, TOKEN };

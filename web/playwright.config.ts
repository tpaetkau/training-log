import { defineConfig, devices } from '@playwright/test';

/** Smoke tests of the built app in WebKit, the engine iPhones use. */
export default defineConfig({
  testDir: './e2e',
  outputDir: '../test-results',
  fullyParallel: true,
  timeout: 20000,
  expect: { timeout: 5000 },
  forbidOnly: !!process.env.CI,
  use: { ...devices['iPhone 15'], baseURL: 'http://localhost:4173', trace: 'retain-on-failure' },
  webServer: { command: 'npm run build:web && npx vite preview web', cwd: '..', url: 'http://localhost:4173', reuseExistingServer: false },
});

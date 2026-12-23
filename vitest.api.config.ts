// Integration tests against the TEST Sheet. Separate from `npm test`: they need the network and a token.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests-api/**/*.test.ts'],
    testTimeout: 60000,
    hookTimeout: 60000,
    // Most of the time goes on waiting for Google, so overlap the tests. Keep it low: saves queue for one lock.
    sequence: { concurrent: true },
    maxConcurrency: 4,
    reporters: ['verbose'],
  },
});

import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts so running tests does not regenerate the prerendered HTML entries.
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20_000,
    hookTimeout: 120_000,
  },
});

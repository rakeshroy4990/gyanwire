import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['client/src/**/__tests__/**/*.spec.js', 'scripts/sweep-analysis/**/*.spec.js'],
  },
});

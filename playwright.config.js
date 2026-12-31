import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  // Run independent spec files concurrently. Tests within each file stay ordered.
  fullyParallel: false,
  workers: 5,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:5180',
  },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:5180',
    reuseExistingServer: true,
  },
});

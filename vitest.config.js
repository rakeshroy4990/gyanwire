import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  test: {
    environment: 'node',
    include: ['client/src/**/__tests__/**/*.spec.js', 'scripts/sweep-analysis/**/*.spec.js'],
  },
});

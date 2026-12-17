import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    silent: 'passed-only',
    include: ['test/**/*.test.ts'],
  },
});

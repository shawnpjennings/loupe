import { defineConfig } from 'vitest/config';

// Vitest 4+ replaced vitest.workspace.ts with test.projects (lo-j7n4).
export default defineConfig({
  test: {
    projects: ['./client/vitest.config.ts', './server/vitest.config.ts'],
  },
});

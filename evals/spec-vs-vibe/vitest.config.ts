import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { include: ['evals/spec-vs-vibe/*.test.ts'], setupFiles: ['./test-setup.ts'], testTimeout: 120_000 },
});

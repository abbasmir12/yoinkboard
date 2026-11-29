import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const src = (pkg: string) => fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    // Tests run against source, not dist, so no build step is needed before `vitest`.
    alias: {
      '@crossboard/protocol': src('protocol'),
      '@crossboard/hub-node': src('hub-node'),
      '@crossboard/ai': src('ai'),
      '@crossboard/hub': src('hub'),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'tools/*/test/**/*.test.ts', 'apps/desktop/test/**/*.test.ts'],
    environment: 'node',
    setupFiles: ['./test-setup.ts'],
    // Property tests scale with FC_RUNS (200 local, 2000 in CI).
    testTimeout: 60_000 * Math.max(1, Number(process.env.FC_RUNS ?? 200) / 200),
  },
});

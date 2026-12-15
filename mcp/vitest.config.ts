import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const core = fileURLToPath(new URL('../src/', import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@mailblocks\/core$/, replacement: core + 'index.ts' },
      { find: /^@mailblocks\/core\/(.*)$/, replacement: core + '$1' },
    ],
  },
  test: { globals: true, environment: 'node', include: ['test/**/*.test.ts'] },
});

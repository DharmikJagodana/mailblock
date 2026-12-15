import { defineConfig } from 'tsup';

export default defineConfig({
  entry: { index: 'src/index.ts', cli: 'src/cli.ts' },
  format: ['esm'],
  dts: { entry: { index: 'src/index.ts' } },
  sourcemap: true,
  clean: true,
  target: 'node18',
  platform: 'node',
  external: [/^@mailblocks\/core/, /^@modelcontextprotocol\/sdk/, 'mjml', 'zod'],
});

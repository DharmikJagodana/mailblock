import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'schema/index': 'src/schema/index.ts',
    'data/index': 'src/data/index.ts',
    'render/index': 'src/render/index.ts',
    'render/node': 'src/render/node.ts',
    'render/browser': 'src/render/browser.ts',
    'importers/index': 'src/importers/index.ts',
    'quality/index': 'src/quality/index.ts',
    'api/index': 'src/api/index.ts',
    'library/index': 'src/library/index.ts',
    'theme/index': 'src/theme/index.ts',
    'compat/index': 'src/compat/index.ts',
    'send/index': 'src/send/index.ts',
    'editor/index': 'src/editor/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'es2020',
  external: ['react', 'react-dom', 'react/jsx-runtime', 'mjml', 'mjml-browser', '@dnd-kit/core'],
  async onSuccess() {
    const { copyFile, mkdir } = await import('node:fs/promises');
    await mkdir('dist/editor', { recursive: true });
    await copyFile('src/editor/styles.css', 'dist/editor/styles.css');
  },
});

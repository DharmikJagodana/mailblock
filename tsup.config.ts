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
    'embed/index': 'src/embed/index.ts',
  },
  format: ['esm', 'cjs'],
  dts: true,
  sourcemap: true,
  clean: true,
  target: 'es2020',
  external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime', 'mjml', 'mjml-browser', '@dnd-kit/core'],
  async onSuccess() {
    const { copyFile, mkdir, readFile, writeFile } = await import('node:fs/promises');
    await mkdir('dist/editor', { recursive: true });
    await copyFile('src/editor/styles.css', 'dist/editor/styles.css');
    // The editor is a client component: mark its entry so React Server Component frameworks
    // (Next.js App Router and others) can import it without a wrapper. Only this entry: the
    // renderer, schema and API stay usable on the server. The source map moves down one line.
    for (const ext of ['js', 'cjs']) {
      const file = `dist/editor/index.${ext}`;
      const code = await readFile(file, 'utf8');
      if (code.startsWith('"use client"')) continue;
      await writeFile(file, `"use client";\n${code}`);
      const map = JSON.parse(await readFile(`${file}.map`, 'utf8'));
      map.mappings = `;${map.mappings}`;
      await writeFile(`${file}.map`, JSON.stringify(map));
    }
  },
});

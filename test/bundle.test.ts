import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';

/** What a bundler puts on the page for the editor before anything renders. */
async function firstLoad(entry: string) {
  const r = await build({
    entryPoints: [entry],
    bundle: true,
    minify: true,
    write: false,
    format: 'esm',
    splitting: true,
    outdir: 'out',
    metafile: true,
    external: ['react', 'react-dom', 'react-dom/client', 'react/jsx-runtime'],
    loader: { '.css': 'empty' },
    logLevel: 'silent',
  });
  const outs = r.metafile.outputs;
  const start = Object.keys(outs).find((f) => outs[f].entryPoint === entry)!;
  const seen = new Set<string>();
  const todo = [start];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    for (const i of outs[f].imports) if (i.kind === 'import-statement' && !i.external) todo.push(i.path);
  }
  const inputs = [...seen].flatMap((f) => Object.keys(outs[f].inputs));
  const bytes = [...seen].reduce((n, f) => n + outs[f].bytes, 0);
  return { bytes, inputs };
}

describe('editor bundle', () => {
  it('keeps the renderer, mjml-browser and zod locales out of the first load', async () => {
    const { bytes, inputs } = await firstLoad('src/editor/index.ts');
    expect(inputs.filter((i) => i.includes('mjml-browser'))).toEqual([]);
    // zod keeps English, its default; the other 60-odd languages stay out.
    expect(inputs.filter((i) => i.includes('zod/v4/locales') && !i.endsWith('/en.js'))).toEqual([]);
    expect(inputs).not.toContain('src/render/browser.ts');
    // 971 KB before zod was imported as a namespace; about 620 KB after. Fail on a big regression.
    expect(bytes / 1024).toBeLessThan(700);
  }, 60_000);
});

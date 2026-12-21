// The script-tag build in dist/browser, run after tsup:
//   mailblock.js         ES module: mount, httpCatalog, renderEmail… with React bundled in
//   chunks/              loaded on demand (the renderer, mjml-browser, UI translations)
//   mailblock.css        the editor's styles
//   mailblock.global.js  for a classic <script src>: defines window.Mailblock, loads the rest
import { build } from 'esbuild';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';

const out = 'dist/browser';
await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });

await build({
  entryPoints: { mailblock: 'src/embed/browser.ts' },
  bundle: true,
  format: 'esm',
  splitting: true,
  minify: true,
  sourcemap: true,
  target: 'es2020',
  outdir: out,
  chunkNames: 'chunks/[name]-[hash]',
  define: { 'process.env.NODE_ENV': '"production"' },
  loader: { '.css': 'empty' },
  legalComments: 'linked',
  logLevel: 'warning',
});
await copyFile('src/editor/styles.css', `${out}/mailblock.css`);

// A classic script can't import, so this one finds mailblock.js next to itself and
// loads it with import(). Mailblock.mount returns a promise of the editor.
await writeFile(
  `${out}/mailblock.global.js`,
  `/* mailblock: window.Mailblock for pages without modules. See docs/guide/embed.md. */
(function () {
  var script = document.currentScript;
  var base = script && script.src ? script.src.replace(/[^/]*$/, '') : '';
  if (!script || !script.hasAttribute('data-no-css')) {
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = base + 'mailblock.css';
    document.head.appendChild(link);
  }
  var loading;
  function load() {
    return loading || (loading = import(base + 'mailblock.js'));
  }
  window.Mailblock = {
    load: load,
    mount: function (target, options) {
      return load().then(function (m) { return m.mount(target, options); });
    },
  };
})();
`
);

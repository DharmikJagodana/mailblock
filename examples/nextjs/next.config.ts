import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// STATIC=1 builds plain files into out/ (for GitHub Pages or any static host).
// That build has no server, so the API route is left out and the app stores
// data in the browser, unless NEXT_PUBLIC_MAILBLOCK_API_URL points it at an API.
// BASE_PATH is the folder it is served from, e.g. /mailblock/nextjs.
const isStatic = process.env.STATIC === '1';

const config: NextConfig = {
  // app/api/[...path]/route.api.ts only counts as a route when there is a server.
  pageExtensions: isStatic ? ['tsx', 'ts'] : ['tsx', 'ts', 'api.ts'],
  ...(isStatic ? { output: 'export', trailingSlash: true, basePath: process.env.BASE_PATH || undefined } : {}),
  // Nothing mailblock-specific is needed: the editor, the browser renderer and
  // @mailblock/core/render/node (mjml) all bundle with the defaults.
  // turbopack.root is only here because this sample links mailblock from the
  // repository root (file:../..). An app that installs @mailblock/core from npm
  // doesn't need it.
  turbopack: { root: join(dirname(fileURLToPath(import.meta.url)), '../..') },
};

export default config;

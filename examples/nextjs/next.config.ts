import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// Nothing mailblock-specific is needed: the editor, the browser renderer and
// @mailblock/core/render/node (mjml) all bundle with the defaults.
// turbopack.root is only here because this sample links mailblock from the
// repository root (file:../..). An app that installs @mailblock/core from npm
// doesn't need it.
const config: NextConfig = {
  turbopack: { root: join(dirname(fileURLToPath(import.meta.url)), '../..') },
};

export default config;

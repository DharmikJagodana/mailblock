import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

/**
 * The live demo app. DEMO_BASE is the path it is served from: "/mailblock/demo/"
 * on the docs site, "/" when run on its own.
 */
export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  base: process.env.DEMO_BASE ?? '/',
  plugins: [react()],
  server: { port: 5174, host: true },
  build: { outDir: process.env.DEMO_OUT ?? 'dist', emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});

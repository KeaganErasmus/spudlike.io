import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';
import type { Plugin } from 'vite';

/** Content-Security-Policy for production builds only (the dev server needs inline scripts and websockets). */
const CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; " +
  "font-src 'self' data:; worker-src 'self' blob:; connect-src 'self' data: blob:";
const cspPlugin = (): Plugin => ({
  name: 'spudlike-csp',
  apply: 'build',
  transformIndexHtml: (html) => html.replace('<head>', `<head>
    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
});

export default defineConfig({
  // Relative base so the built site works from file:// inside Electron.
  base: './',
  plugins: [preact(), cspPlugin()],
  server: {
    port: 5173,
    strictPort: true,
    // The native file watcher missed edits on this drive, so the dev server served stale modules
    // (a blank brown page). Polling is slightly heavier but always sees changes.
    watch: { usePolling: true, interval: 200 },
  },
  build: { outDir: 'dist', target: 'es2022', chunkSizeWarningLimit: 1500 },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});

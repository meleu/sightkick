import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** Builds the browser version. The desktop app has electron.vite.config.ts. */
export default defineConfig({
  root: 'src/web',
  // Relative URLs, so the build works from any path it is served at.
  base: './',
  plugins: [tailwindcss(), react()],
  // Not inside `out`, which is packaged into the desktop app.
  build: { outDir: '../../dist-web', emptyOutDir: true },
});

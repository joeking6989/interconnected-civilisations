import { defineConfig } from 'vite';

export default defineConfig({
  root: import.meta.dirname,
  // Relative links, so the build runs from any folder and not only from a site's root.
  base: './',
  build: { outDir: '../../dist/client', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900 },
});

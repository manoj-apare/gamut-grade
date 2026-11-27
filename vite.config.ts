import { defineConfig } from 'vite';

export default defineConfig({
  // Production base must match the GitHub Pages repo name exactly (§15).
  base: '/gamut-grade/',

  server: {
    port: 5173,
  },

  build: {
    outDir: 'dist',
    sourcemap: false,
  },

  worker: {
    format: 'es',
  },
});

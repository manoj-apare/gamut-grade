import { defineConfig } from 'vite';

// GitHub Pages project page: served at https://manoj-apare.github.io/gamut-grade/
export default defineConfig(({ command }) => ({
  base: command === 'build' ? '/gamut-grade/' : '/',
}));

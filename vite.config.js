import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths work reliably on GitHub Pages project sites.
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets'
  }
});

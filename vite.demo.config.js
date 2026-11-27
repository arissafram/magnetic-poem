import { defineConfig } from 'vite';

// The demo page (index.html + demo/) as a static site for GitHub Pages, served from
// https://arissafram.github.io/magnetic-poem/. `npm run build:demo` → demo-dist/.
export default defineConfig({
  base: '/magnetic-poem/',
  build: { outDir: 'demo-dist' },
});

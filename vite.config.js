import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// One library build into dist/:
// - dist/index.js: the React component and word helpers (React stays external, an optional peer).
// - dist/server.js: the request handler, storage and Lambda adapter. Never imports React.
// - dist/magnetic-poem.css: the styles ('magnetic-poem/styles').
// Shared code (the word helpers) lands in a small chunk both entries import.
export default defineConfig({
  build: {
    lib: {
      entry: {
        index: resolve(import.meta.dirname, 'src/index.js'),
        server: resolve(import.meta.dirname, 'src/server.js'),
      },
      formats: ['es'],
      fileName: (_format, name) => `${name}.js`,
      cssFileName: 'magnetic-poem',
    },
    rollupOptions: {
      external: (id) => id === 'react' || id.startsWith('react/') || id.startsWith('node:'),
      output: { chunkFileNames: '[name].js' },
    },
    cssCodeSplit: false,
    minify: false,
  },
});

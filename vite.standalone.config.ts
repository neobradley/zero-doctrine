import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      {
        find: /^\.\/pwa(\.ts)?$/,
        replacement: resolve(__dirname, 'src/pwaStandalone.ts'),
      },
    ],
  },
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  build: {
    outDir: 'dist-standalone',
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    lib: {
      entry: resolve(__dirname, 'src/main.ts'),
      name: 'ZeroDoctrineApp',
      formats: ['iife'],
      fileName: () => 'zero-doctrine.iife.js',
    },
  },
});

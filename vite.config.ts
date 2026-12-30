import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const page = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

// Relative base: the build runs from any static host or sub-folder (GitHub Pages included).
// Two pages: the game (index.html) and the frozen 2D prototype (classic/index.html).
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1400,
    rollupOptions: { input: { main: page('./index.html'), classic: page('./classic/index.html') } },
  },
  // NO_HMR=1: no hot reload, so screenshot scripts and tests can load pages while files change.
  server: { port: 5173, strictPort: true, hmr: process.env.NO_HMR ? false : undefined },
  preview: { port: 4173, strictPort: true },
  test: {
    include: ['tests/unit/**/*.test.ts', 'classic/tests/unit/**/*.test.ts'],
    environment: 'node',
  },
});

import { defineConfig } from 'vitest/config';

const rootPath = decodeURIComponent(
  new URL('./', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
);

export default defineConfig({
  resolve: {
    alias: {
      '@': rootPath.replace(/\/$/, ''),
    },
  },
  test: {
    environment: 'happy-dom',
    globals: true,
    setupFiles: ['./tests/setup.ts'],
  },
});

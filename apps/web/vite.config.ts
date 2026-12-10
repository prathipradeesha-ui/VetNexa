/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { serviceWorkerFiles } from './src/pwa/swBuild.ts';

export default defineConfig({
  plugins: [react(), serviceWorkerFiles()],
  server: {
    port: 5173,
    // Forward API calls to the Express server so the browser sees one origin
    // and the HttpOnly session cookie works without cross-site settings.
    proxy: {
      '/api': { target: 'http://localhost:4100', changeOrigin: false },
      '/uploads': { target: 'http://localhost:4100', changeOrigin: false },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Each test file starts its own simulated browser (jsdom), and the form and accessibility
    // tests are CPU-heavy. With one worker per CPU thread they starve each other and time out
    // on machines with many threads, so cap the number of files running at once.
    maxWorkers: 4,
    // The first test in a file that opens a lazy page waits while that page's code is compiled,
    // which can take several seconds on a busy machine. Vitest's default 5 seconds is too short.
    testTimeout: 15_000,
  },
});

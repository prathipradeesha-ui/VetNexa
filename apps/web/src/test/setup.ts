import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Page tests load lazy pages and wait for several requests. When the whole suite runs in
// parallel the default one-second wait is too short and tests fail at random, so allow longer.
// Keep it equal to `testTimeout` in vite.config.ts, so a slow first page load is not cut short.
configure({ asyncUtilTimeout: 15_000 });

// jsdom does not implement scrolling; the router calls it on navigation.
window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

afterEach(() => {
  cleanup();
});

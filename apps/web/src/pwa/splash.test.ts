import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hideSplash, SPLASH_FADE_MS, SPLASH_MIN_MS, splashMinFor } from './splash';

describe('loading screen', () => {
  afterEach(() => vi.useRealTimers());

  const show = () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] });
    const splash = document.createElement('div');
    document.body.append(splash);
    return splash;
  };

  it('stays up for a moment, fades out gently after the first page is drawn, then is removed', () => {
    const splash = show();
    // The app was ready 200 ms after the page started loading.
    hideSplash(splash, { elapsedMs: 200 });
    vi.advanceTimersByTime(SPLASH_MIN_MS - 200 - 1);
    vi.advanceTimersToNextFrame();
    expect(splash.classList.contains('app-splash--done')).toBe(false);
    vi.advanceTimersByTime(1);
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(splash.classList.contains('app-splash--done')).toBe(true);
    expect(splash.isConnected).toBe(true);
    vi.advanceTimersByTime(SPLASH_FADE_MS);
    expect(splash.isConnected).toBe(false);
  });

  it('does not wait any longer when the app took longer than the minimum to open', () => {
    const splash = show();
    hideSplash(splash, { elapsedMs: SPLASH_MIN_MS + 500 });
    vi.advanceTimersByTime(0);
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(splash.classList.contains('app-splash--done')).toBe(true);
  });

  it('never holds back the emergency page', () => {
    expect(splashMinFor('/emergency')).toBe(0);
    expect(splashMinFor('/about')).toBe(SPLASH_MIN_MS);
  });

  it('does nothing when there is no loading screen', () => {
    expect(() => hideSplash(null)).not.toThrow();
  });
});

describe('loading screen in index.html', () => {
  const page = new DOMParser().parseFromString(
    readFileSync(resolve(__dirname, '../../index.html'), 'utf8'),
    'text/html',
  );

  it('is hidden when JavaScript is off, so the "needs JavaScript" message shows', () => {
    const fallback = [...page.head.querySelectorAll('noscript')].map((n) => n.textContent).join('');
    expect(fallback).toMatch(/\.app-splash\s*{\s*display:\s*none/);
  });

  it('offers a reload link if the app has not opened after a while', () => {
    const slow = page.querySelector('#app-splash .app-splash__slow');
    expect(slow?.textContent).toMatch(/taking longer than usual/);
    expect(slow?.querySelector('a')?.getAttribute('href')).toBe('');
    const css = page.body.querySelector('style')?.textContent ?? '';
    expect(css).toMatch(/\.app-splash__slow\s*{[^}]*visibility:\s*hidden[^}]*app-splash-show/);
  });
});

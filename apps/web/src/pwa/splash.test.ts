import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hideSplash } from './splash';

describe('loading screen', () => {
  afterEach(() => vi.useRealTimers());

  it('fades out after the first page is drawn, then is removed', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'setTimeout'] });
    const splash = document.createElement('div');
    document.body.append(splash);

    hideSplash(splash);
    expect(splash.classList.contains('app-splash--done')).toBe(false);
    vi.advanceTimersToNextFrame();
    vi.advanceTimersToNextFrame();
    expect(splash.classList.contains('app-splash--done')).toBe(true);
    expect(splash.isConnected).toBe(true);
    vi.advanceTimersByTime(300);
    expect(splash.isConnected).toBe(false);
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

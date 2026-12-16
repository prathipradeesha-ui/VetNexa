/** How long the loading screen stays up at least, counted from when the page started to load. */
export const SPLASH_MIN_MS = 1200;
/** How long the loading screen takes to fade out. */
export const SPLASH_FADE_MS = 600;

/**
 * The emergency page opens as soon as it is ready: someone with a hurt animal should not wait for
 * the logo. Every other page keeps the logo up for a moment, so it does not just flash past.
 */
export function splashMinFor(pathname: string) {
  return pathname.startsWith('/emergency') ? 0 : SPLASH_MIN_MS;
}

/**
 * Fades out and removes the loading screen in index.html. It stays up until at least
 * `minShowMs` after the page started loading, then waits two animation frames so the app's
 * first page is on screen before the logo goes, avoiding a blank flash in between.
 */
export function hideSplash(
  splash: HTMLElement | null,
  {
    minShowMs = SPLASH_MIN_MS,
    fadeMs = SPLASH_FADE_MS,
    elapsedMs = performance.now(),
  }: { minShowMs?: number; fadeMs?: number; elapsedMs?: number } = {},
) {
  if (!splash) return;
  window.setTimeout(
    () =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          splash.classList.add('app-splash--done');
          window.setTimeout(() => splash.remove(), fadeMs);
        }),
      ),
    Math.max(0, minShowMs - elapsedMs),
  );
}

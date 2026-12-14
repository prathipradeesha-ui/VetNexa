/**
 * Fades out and removes the loading screen in index.html. It waits two animation frames so the
 * app's first page is on screen before the logo goes, avoiding a blank flash in between.
 */
export function hideSplash(splash: HTMLElement | null, fadeMs = 300) {
  if (!splash) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      splash.classList.add('app-splash--done');
      window.setTimeout(() => splash.remove(), fadeMs);
    }),
  );
}

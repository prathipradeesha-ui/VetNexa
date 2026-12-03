import { useEffect, useState } from 'react';

/** After this long without loading, the map is called slow and Google Maps is offered instead. */
export const MAP_SLOW_AFTER_MS = 15_000;
/**
 * Google's frame reports "loaded" well before it draws the map (about 0.7 s against 3–4 s when
 * measured), and its tiles cannot be watched from VetNexa, so the message stays this much longer.
 */
export const MAP_SETTLE_MS = 3000;

/**
 * Tracks whether a Google map frame has loaded. The free embed shows a grey area (or a cable
 * picture) while it loads, which looks broken, so VetNexa covers it with a clear message.
 * The state follows the frame address: when the map re-centres or zooms, it starts again.
 */
export function useMapFrameLoading(src: string) {
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [slowSrc, setSlowSrc] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setSlowSrc(src), MAP_SLOW_AFTER_MS);
    return () => clearTimeout(timer);
  }, [src]);

  const loaded = loadedSrc === src;
  return {
    loaded,
    slow: !loaded && slowSrc === src,
    onLoad: () => setTimeout(() => setLoadedSrc(src), MAP_SETTLE_MS),
  };
}

/** The message shown over a Google map until it has loaded. */
export function MapLoadingMessage({
  slow,
  openUrl,
  insideLink = false,
}: {
  slow: boolean;
  /** Google Maps page to offer when the map is slow. */
  openUrl: string;
  /** The map is itself a link to Google Maps, so the message must not contain another link. */
  insideLink?: boolean;
}) {
  return (
    <span className="map-loading" role="status">
      {slow ? (
        <span>
          <strong>Google Maps is slow to load.</strong>{' '}
          {insideLink ? (
            'Tap here to open it in Google Maps.'
          ) : (
            <a href={openUrl} target="_blank" rel="noreferrer">
              Open in Google Maps
            </a>
          )}
        </span>
      ) : (
        <span>
          <span className="map-loading__spinner" aria-hidden="true" /> Loading Google map…
        </span>
      )}
    </span>
  );
}
